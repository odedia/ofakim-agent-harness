package dev.ofakim.harness.web;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import com.google.zxing.BarcodeFormat;
import com.google.zxing.EncodeHintType;
import com.google.zxing.qrcode.QRCodeWriter;
import dev.ofakim.harness.community.CommunityStore;
import dev.ofakim.harness.core.HarnessProperties;
import jakarta.servlet.http.HttpServletRequest;
import org.commonmark.ext.gfm.tables.TablesExtension;
import org.commonmark.parser.Parser;
import org.commonmark.renderer.html.HtmlRenderer;

import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.util.HtmlUtils;

/** Public side: the audience joins from their phones, and opens what the agent published. */
@RestController
public class AudienceController {

	private final CommunityStore store;

	private final HarnessProperties props;

	private final Map<String, Long> lastByIp = new ConcurrentHashMap<>();

	private final Parser md = Parser.builder().extensions(java.util.List.of(TablesExtension.create())).build();

	private final HtmlRenderer html = HtmlRenderer.builder()
		.extensions(java.util.List.of(TablesExtension.create()))
		.escapeHtml(true)
		.sanitizeUrls(true)
		.build();

	public AudienceController(CommunityStore store, HarnessProperties props) {
		this.store = store;
		this.props = props;
	}

	@PostMapping("/api/public/submit")
	public ResponseEntity<Map<String, Object>> submit(@RequestBody Map<String, String> body, HttpServletRequest req) {
		String ip = req.getHeader("Cf-Connecting-Ip") != null ? req.getHeader("Cf-Connecting-Ip") : req.getRemoteAddr();
		long now = System.currentTimeMillis();
		Long last = lastByIp.get(ip);
		if (last != null && now - last < 5000) {
			return ResponseEntity.status(429).body(Map.of("error", "רגע, לאט לאט 🙂"));
		}
		if (store.submissions().size() >= 1000) {
			return ResponseEntity.status(429).body(Map.of("error", "full"));
		}
		String topic = clip(body.get("topic"), 200);
		String question = clip(body.get("question"), 300);
		if (topic.isBlank() && question.isBlank()) {
			return ResponseEntity.badRequest().body(Map.of("error", "empty"));
		}
		lastByIp.put(ip, now);
		var s = store.add(clip(body.get("name"), 40), topic, question);
		return ResponseEntity.ok(Map.of("ok", true, "id", s.id()));
	}

	@GetMapping("/api/audience")
	public Map<String, Object> audience() {
		return Map.of("count", store.submissions().size(), "submissions", store.submissions(), "pages",
				store.pages().stream().map(p -> Map.of("slug", p.slug(), "title", p.title())).toList());
	}

	/** Presenter only (not under /api/public): drop an off-topic or spam submission before the agent reads it. */
	@org.springframework.web.bind.annotation.DeleteMapping("/api/audience/{id}")
	public Map<String, Object> deleteSubmission(@org.springframework.web.bind.annotation.PathVariable int id) {
		return Map.of("removed", store.removeSubmission(id), "count", store.submissions().size());
	}

	@GetMapping(path = "/api/public/qr", produces = "image/svg+xml")
	public String qr(@RequestParam String text) throws Exception {
		var m = new QRCodeWriter().encode(text, BarcodeFormat.QR_CODE, 0, 0, Map.of(EncodeHintType.MARGIN, 1));
		StringBuilder sb = new StringBuilder("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 " + m.getWidth() + " "
				+ m.getHeight() + "' shape-rendering='crispEdges'><rect width='100%' height='100%' fill='#fff'/><path fill='#0b1020' d='");
		for (int y = 0; y < m.getHeight(); y++) {
			for (int x = 0; x < m.getWidth(); x++) {
				if (m.get(x, y)) {
					sb.append("M").append(x).append(' ').append(y).append("h1v1h-1z");
				}
			}
		}
		return sb.append("'/></svg>").toString();
	}

	@GetMapping(path = "/p/{slug}", produces = MediaType.TEXT_HTML_VALUE)
	public ResponseEntity<String> page(@PathVariable String slug) {
		var p = store.page(slug);
		if (p == null) {
			return ResponseEntity.status(404).body(shell("עוד לא פורסם", "<p>הסוכן עוד עובד על זה… 🤖</p>"));
		}
		return ResponseEntity.ok(shell(p.title(), html.render(md.parse(p.markdown()))));
	}

	private String shell(String title, String body) {
		return """
				<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8">
				<meta name="viewport" content="width=device-width,initial-scale=1"><title>%s</title>
				<link rel="stylesheet" href="/page.css"></head><body><main>
				<div class="badge">✨ נכתב ופורסם על ידי סוכן AI, בשידור חי</div>
				<h1 class="title">%s</h1>%s
				<footer>מיטאפ אופקים · נבנה עם Spring AI + MCP</footer></main></body></html>
				""".formatted(HtmlUtils.htmlEscape(title), HtmlUtils.htmlEscape(title), body);
	}

	private static String clip(String s, int max) {
		if (s == null) {
			return "";
		}
		s = s.strip();
		return s.length() > max ? s.substring(0, max) : s;
	}

}
