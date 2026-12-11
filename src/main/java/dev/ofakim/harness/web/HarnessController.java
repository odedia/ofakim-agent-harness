package dev.ofakim.harness.web;

import java.nio.file.Files;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import dev.ofakim.harness.community.CommunityStore;
import dev.ofakim.harness.core.Approvals;
import dev.ofakim.harness.core.Features;
import dev.ofakim.harness.core.Harness;
import dev.ofakim.harness.core.HarnessProperties;
import dev.ofakim.harness.core.RunEvents;
import dev.ofakim.harness.mcp.McpConnection;
import dev.ofakim.harness.memory.LongTermMemory;
import dev.ofakim.harness.memory.SessionStore;
import dev.ofakim.harness.rag.KnowledgeBase;
import dev.ofakim.harness.skills.SkillRegistry;

import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/** The deck's live demos call these. */
@RestController
@RequestMapping("/api")
public class HarnessController {

	private final ExecutorService runner = Executors.newVirtualThreadPerTaskExecutor();

	private final Harness harness;

	private final Approvals approvals;

	private final SessionStore sessions;

	private final LongTermMemory memory;

	private final McpConnection mcp;

	private final SkillRegistry skills;

	private final KnowledgeBase knowledge;

	private final CommunityStore community;

	private final HarnessProperties props;

	@org.springframework.beans.factory.annotation.Autowired
	private dev.ofakim.harness.core.PublicUrl publicUrl;

	public HarnessController(Harness harness, Approvals approvals, SessionStore sessions, LongTermMemory memory,
			McpConnection mcp, SkillRegistry skills, KnowledgeBase knowledge, CommunityStore community,
			HarnessProperties props) {
		this.harness = harness;
		this.approvals = approvals;
		this.sessions = sessions;
		this.memory = memory;
		this.mcp = mcp;
		this.skills = skills;
		this.knowledge = knowledge;
		this.community = community;
		this.props = props;
	}

	public record RunRequest(String sessionId, String text, Features features) {
	}

	@PostMapping(path = "/run", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
	public SseEmitter run(@RequestBody RunRequest req) {
		var emitter = new SseEmitter(0L);
		var events = new RunEvents(emitter);
		Features f = req.features() == null ? Features.none() : req.features();
		runner.submit(() -> harness.run(req.sessionId(), req.text(), f, events));
		return emitter;
	}

	@PostMapping("/approve")
	public Map<String, Object> approve(@RequestBody Map<String, Object> body) {
		return Map.of("ok", approvals.answer((String) body.get("approvalId"), String.valueOf(body.get("answer"))));
	}

	@PostMapping("/session/reset")
	public Map<String, Object> resetSession(@RequestBody Map<String, String> body) {
		sessions.reset(body.get("sessionId"));
		return Map.of("ok", true);
	}

	@GetMapping("/agents-md")
	public Map<String, Object> agentsMd() throws Exception {
		return Map.of("text", Files.readString(props.ws("AGENTS.md")));
	}

	@PutMapping("/agents-md")
	public Map<String, Object> saveAgentsMd(@RequestBody Map<String, String> body) throws Exception {
		Files.writeString(props.ws("AGENTS.md"), body.get("text"));
		return Map.of("ok", true);
	}

	/** Undo live edits from the AGENTS.md slide. */
	@PostMapping("/agents-md/restore")
	public Map<String, Object> restoreAgentsMd() throws Exception {
		Files.copy(props.ws(".defaults", "AGENTS.md"), props.ws("AGENTS.md"),
				java.nio.file.StandardCopyOption.REPLACE_EXISTING);
		return agentsMd();
	}

	@GetMapping("/memory")
	public Map<String, Object> memory() {
		return Map.of("text", memory.read());
	}

	@DeleteMapping("/memory")
	public Map<String, Object> clearMemory() {
		memory.clear();
		return Map.of("ok", true);
	}

	@GetMapping("/skills")
	public List<Map<String, Object>> skills(@RequestParam(defaultValue = "true") boolean local,
			@RequestParam(defaultValue = "true") boolean remote) {
		return skills.list(local, remote)
			.stream()
			.map(s -> Map.<String, Object>of("name", s.name(), "description", s.description(), "origin", s.origin(),
					"location", s.location(), "files", s.files()))
			.toList();
	}

	@GetMapping("/mcp")
	public Map<String, Object> mcpInfo() {
		return mcp.info();
	}

	@PostMapping("/mcp/connect")
	public Map<String, Object> connect() throws Exception {
		return mcp.connect();
	}

	@PostMapping("/mcp/disconnect")
	public Map<String, Object> disconnect() {
		mcp.disconnect();
		return mcp.info();
	}

	@GetMapping("/rag/index")
	public Map<String, Object> ragIndex() {
		return Map.of("chunks", knowledge.chunks()
			.stream()
			.map(c -> Map.of("id", c.id(), "source", c.source(), "heading", c.heading(), "text", c.text(), "xy", c.xy()))
			.toList());
	}

	@PostMapping("/rag/explain")
	public Map<String, Object> ragExplain(@RequestBody Map<String, String> body) {
		return knowledge.explain(body.get("text"));
	}

	@PostMapping("/rag/reload")
	public Map<String, Object> ragReload() {
		knowledge.reload();
		return Map.of("chunks", knowledge.chunks().size());
	}

	@GetMapping("/config")
	public Map<String, Object> config() {
		return Map.of("publicUrl", publicUrl.get(), "joinUrl", publicUrl.get() + "/join");
	}

	/** Before the talk: wipe memory, sessions, published pages and (optionally) submissions. */
	@PostMapping("/admin/reset")
	public Map<String, Object> reset(@RequestParam(defaultValue = "false") boolean submissions) throws Exception {
		sessions.resetAll();
		memory.clear();
		restoreAgentsMd();
		community.clearPages();
		mcp.disconnect();
		if (submissions) {
			community.clearSubmissions();
		}
		return Map.of("ok", true);
	}

	/** For rehearsals: a few audience submissions, so the MCP and finale demos have something to read. */
	@PostMapping("/admin/sample-submissions")
	public Map<String, Object> sampleSubmissions() {
		String[][] samples = {
				{ "דנה", "איך מתחילים עם AI בעסק קטן", "כמה זה עולה להריץ סוכן?" },
				{ "יוסי", "סייבר ופרטיות ב-AI", "" },
				{ "", "AI לילדים ובני נוער", "באיזה גיל כדאי להתחיל ללמוד לתכנת?" },
				{ "מיכל", "אוטומציה לעסקים קטנים עם סוכנים", "" },
				{ "", "איך מתחילים עם AI בעסק קטן", "" },
				{ "אבי", "קריירה בהייטק בעידן ה-AI", "האם AI יחליף מתכנתים?" }, };
		for (String[] s : samples) {
			community.add(s[0], s[1], s[2]);
		}
		return Map.of("count", community.submissions().size());
	}

}
