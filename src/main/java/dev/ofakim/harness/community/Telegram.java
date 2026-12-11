package dev.ofakim.harness.community;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.Properties;
import java.util.regex.Pattern;

import dev.ofakim.harness.core.HarnessProperties;
import dev.ofakim.harness.core.PublicUrl;

import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

/**
 * Posts to the community's Telegram channel through a bot.
 *
 * Config, from the environment or workspace/data/telegram.properties:
 * TELEGRAM_BOT_TOKEN (token), TELEGRAM_CHAT (chat: @channelname or a numeric id), TELEGRAM_CHANNEL_URL (channelUrl,
 * e.g. https://t.me/channelname, for the QR code).
 *
 * Guard rails live here, in code, not in the prompt: rehearsal mode (nothing is sent), plain text only, a length
 * limit, no links except our own site, a fixed signature, and a short cool-down between posts.
 */
@Component
public class Telegram {

	private static final Pattern URL = Pattern.compile("https?://\\S+|www\\.\\S+|t\\.me/\\S+", Pattern.CASE_INSENSITIVE);

	private static final int MAX = 900;

	private static final String SIGNATURE = "\n\n🌵 נכתב ע״י הסוכן של מיטאפ אופקים, ופורסם באישור אדם";

	private final Path configFile;

	private final Path modeFile;

	private final PublicUrl publicUrl;

	private final RestClient http = RestClient.create("https://api.telegram.org");

	private volatile long lastPost;

	public Telegram(HarnessProperties props, PublicUrl publicUrl) {
		this.configFile = props.ws("data", "telegram.properties");
		this.modeFile = props.ws("data", "telegram-mode.txt");
		this.publicUrl = publicUrl;
	}

	private String setting(String env, String key) {
		String v = System.getenv(env);
		if (v != null && !v.isBlank()) {
			return v.trim();
		}
		if (Files.exists(configFile)) {
			try (var in = Files.newBufferedReader(configFile)) {
				var p = new Properties();
				p.load(in);
				v = p.getProperty(key);
				return v == null ? null : v.trim();
			}
			catch (IOException ignored) {
			}
		}
		return null;
	}

	public boolean configured() {
		return notBlank(setting("TELEGRAM_BOT_TOKEN", "token")) && notBlank(setting("TELEGRAM_CHAT", "chat"));
	}

	/** Rehearsal (the default) shows the message but never sends it. */
	public boolean live() {
		try {
			return Files.exists(modeFile) && "live".equals(Files.readString(modeFile).trim());
		}
		catch (IOException e) {
			return false;
		}
	}

	public void setLive(boolean live) throws IOException {
		Files.createDirectories(modeFile.getParent());
		Files.writeString(modeFile, live ? "live" : "rehearsal");
	}

	public String channelUrl() {
		String url = setting("TELEGRAM_CHANNEL_URL", "channelUrl");
		if (notBlank(url)) {
			return url;
		}
		String chat = setting("TELEGRAM_CHAT", "chat");
		return chat != null && chat.startsWith("@") ? "https://t.me/" + chat.substring(1) : null;
	}

	public Map<String, Object> status() {
		String url = channelUrl();
		return Map.of("configured", configured(), "live", live(), "channelUrl", url == null ? "" : url);
	}

	/** The exact text that would go out: links to other sites removed, trimmed, signed. */
	public String prepare(String text) {
		String own = publicUrl.get();
		String cleaned = URL.matcher(text == null ? "" : text.strip()).replaceAll((m) -> {
			String u = m.group();
			return u.startsWith(own) ? java.util.regex.Matcher.quoteReplacement(u) : "[קישור הוסר]";
		});
		if (cleaned.length() > MAX) {
			cleaned = cleaned.substring(0, MAX - 1) + "…";
		}
		return cleaned + SIGNATURE;
	}

	public synchronized Map<String, Object> post(String text) {
		if (text == null || text.isBlank()) {
			return Map.of("error", "Empty message");
		}
		String message = prepare(text);
		if (!live()) {
			return Map.of("posted", false, "rehearsal", true, "message", message, "note",
					"Rehearsal mode: nothing was sent. Tell the user the message is ready and would be posted in live mode.");
		}
		if (!configured()) {
			return Map.of("error", "Telegram is not configured on the server");
		}
		long now = System.currentTimeMillis();
		if (now - lastPost < 30_000) {
			return Map.of("error", "A message was posted less than 30 seconds ago. Do not retry.");
		}
		try {
			Map<?, ?> res = http.post()
				.uri("/bot{token}/sendMessage", setting("TELEGRAM_BOT_TOKEN", "token"))
				.contentType(MediaType.APPLICATION_JSON)
				.body(Map.of("chat_id", setting("TELEGRAM_CHAT", "chat"), "text", message))
				.retrieve()
				.body(Map.class);
			if (res == null || !Boolean.TRUE.equals(res.get("ok"))) {
				return Map.of("error", "Telegram refused the message");
			}
			lastPost = now;
			String url = channelUrl();
			return Map.of("posted", true, "channel", url == null ? "" : url);
		}
		catch (Exception e) {
			// never echo the exception: its message can contain the request URL, and the URL holds the bot token
			return Map.of("error", "Sending to Telegram failed");
		}
	}

	private static boolean notBlank(String s) {
		return s != null && !s.isBlank();
	}

}
