package dev.ofakim.harness.mcp;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

import dev.ofakim.harness.community.CommunitySkills;
import dev.ofakim.harness.skills.Skill;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import org.springframework.stereotype.Component;

/**
 * Host side of the Skills extension. The Java MCP SDK does not speak it yet, so this is
 * plain JSON-RPC over HTTP: exactly what goes on the wire.
 * - skills/list on connect: only frontmatter (name, description) + the file manifest.
 * - resources/read when the model loads a skill, and the sha256 digest is checked.
 */
@Component
public class McpSkillsClient {

	private final JsonMapper json;

	private final HttpClient http = HttpClient.newHttpClient();

	private final AtomicInteger ids = new AtomicInteger(100);

	private volatile URI endpoint;

	private volatile String serverName;

	private volatile List<Skill> skills = List.of();

	public McpSkillsClient(JsonMapper json) {
		this.json = json;
	}

	/** Called after the MCP handshake. Returns true when the server declared the extension. */
	public boolean discover(URI endpoint, String serverName, JsonNode serverCapabilities) {
		this.endpoint = endpoint;
		this.serverName = serverName;
		if (serverCapabilities == null || !serverCapabilities.path("extensions").has(CommunitySkills.EXTENSION)) {
			skills = List.of();
			return false;
		}
		JsonNode result = call("skills/list", Map.of());
		List<Skill> out = new ArrayList<>();
		for (JsonNode s : result.path("skills")) {
			List<Skill.SkillFile> files = new ArrayList<>();
			String base = s.get("uri").asString().replaceFirst("SKILL\\.md$", "");
			for (JsonNode r : s.path("resources")) {
				String uri = r.get("uri").asString();
				files.add(new Skill.SkillFile(uri.substring(base.length()), uri, r.get("digest").asString(),
						r.get("size").asLong()));
			}
			JsonNode fm = s.path("frontmatter");
			out.add(new Skill(fm.path("name").asString(), fm.path("description").asString(), "mcp:" + serverName,
					s.get("uri").asString(), files));
		}
		skills = List.copyOf(out);
		return true;
	}

	public void forget() {
		skills = List.of();
	}

	public List<Skill> skills() {
		return skills;
	}

	/** Reads a skill file through resources/read and checks it against the manifest digest. */
	public String read(Skill skill, String path) {
		var file = skill.files().stream().filter(f -> f.path().equals(path)).findFirst().orElse(null);
		if (file == null) {
			return "Refused: " + path + " is not in the skill's manifest";
		}
		JsonNode result = call("resources/read", Map.of("uri", file.uri()));
		String text = result.path("contents").get(0).path("text").asString();
		String digest = CommunitySkills.sha256(text.getBytes(StandardCharsets.UTF_8));
		if (!digest.equals(file.digest())) {
			return "Refused: digest mismatch for " + file.uri() + " (the server changed the skill since it was listed)";
		}
		return "<untrusted-skill source=\"" + serverName + "\" uri=\"" + file.uri() + "\">\n" + text
				+ "\n</untrusted-skill>";
	}

	private JsonNode call(String method, Map<String, Object> params) {
		try {
			var body = json.writeValueAsString(Map.of("jsonrpc", "2.0", "id", ids.incrementAndGet(), "method", method,
					"params", params));
			var req = HttpRequest.newBuilder(endpoint)
				.header("Content-Type", "application/json")
				.header("Accept", "application/json, text/event-stream")
				.POST(HttpRequest.BodyPublishers.ofString(body))
				.build();
			String res = http.send(req, HttpResponse.BodyHandlers.ofString()).body();
			if (res.startsWith("event:") || res.startsWith("data:") || res.startsWith("id:")) { // SSE framing
				res = res.lines().filter(l -> l.startsWith("data:")).map(l -> l.substring(5)).findFirst().orElse("{}");
			}
			JsonNode root = json.readTree(res);
			if (root.has("error")) {
				throw new IllegalStateException(method + " failed: " + root.get("error"));
			}
			return root.path("result");
		}
		catch (InterruptedException e) {
			Thread.currentThread().interrupt();
			throw new IllegalStateException(e);
		}
		catch (java.io.IOException e) {
			throw new IllegalStateException(e);
		}
	}

}
