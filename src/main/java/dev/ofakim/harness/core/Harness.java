package dev.ofakim.harness.core;

import java.io.IOException;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import dev.ofakim.harness.mcp.McpConnection;
import dev.ofakim.harness.memory.LongTermMemory;
import dev.ofakim.harness.memory.SessionStore;
import dev.ofakim.harness.rag.KnowledgeBase;
import dev.ofakim.harness.skills.Skill;
import dev.ofakim.harness.skills.SkillRegistry;
import dev.ofakim.harness.skills.SkillTools;
import dev.ofakim.harness.tools.LocalTools;
import tools.jackson.databind.json.JsonMapper;

import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.messages.Message;
import org.springframework.ai.chat.messages.SystemMessage;
import org.springframework.ai.chat.messages.ToolResponseMessage;
import org.springframework.ai.chat.messages.UserMessage;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.chat.prompt.Prompt;
import org.springframework.ai.openai.OpenAiChatOptions;
import org.springframework.ai.tool.ToolCallback;
import org.springframework.ai.tool.method.MethodToolCallbackProvider;
import org.springframework.stereotype.Service;

/**
 * THE HARNESS. Everything around the model that turns it into an agent:
 * build the context (system prompt + memory + docs + skills + history), offer tools,
 * and loop: call the model, run the tools it asks for, send the results back, until it answers.
 */
@Service
public class Harness {

	private static final int MAX_STEPS = 12;

	private final ChatModel model;

	private final HarnessProperties props;

	private final SessionStore sessions;

	private final LongTermMemory memory;

	private final LocalTools localTools;

	private final KnowledgeBase knowledge;

	private final SkillRegistry skills;

	private final McpConnection mcp;

	private final Approvals approvals;

	private final TrafficBus traffic;

	private final JsonMapper json;

	@org.springframework.beans.factory.annotation.Value("${spring.ai.openai.chat.model}")
	private String chatModelName;

	public Harness(ChatModel model, HarnessProperties props, SessionStore sessions, LongTermMemory memory,
			LocalTools localTools, KnowledgeBase knowledge, SkillRegistry skills, McpConnection mcp,
			Approvals approvals, TrafficBus traffic, JsonMapper json) {
		this.model = model;
		this.props = props;
		this.sessions = sessions;
		this.memory = memory;
		this.localTools = localTools;
		this.knowledge = knowledge;
		this.skills = skills;
		this.mcp = mcp;
		this.approvals = approvals;
		this.traffic = traffic;
		this.json = json;
	}

	public record Section(String key, String label, String text) {
	}

	public void run(String sessionId, String userText, Features f, RunEvents events) {
		try (var sub = traffic.subscribe(ex -> events.emit("mcp_wire", ex))) {
			doRun(sessionId, userText, f, events);
		}
		catch (Exception e) {
			events.emit("error", Map.of("message", String.valueOf(e.getMessage())));
		}
		finally {
			events.complete();
		}
	}

	private void doRun(String sessionId, String userText, Features f, RunEvents events) throws Exception {
		// ---- 1. Tools: what the model is allowed to ask for
		Map<String, String> kindOf = new HashMap<>();
		List<ToolCallback> tools = new ArrayList<>();
		if (f.tools()) {
			add(tools, kindOf, "local", MethodToolCallbackProvider.builder().toolObjects(localTools).build());
		}
		if (f.memory()) {
			add(tools, kindOf, "memory", MethodToolCallbackProvider.builder().toolObjects(memory).build());
		}
		if (f.mcp() && mcp.connected()) {
			for (ToolCallback t : mcp.tools()) {
				tools.add(t);
				kindOf.put(t.getToolDefinition().name(), "mcp");
			}
		}
		if (f.approval()) { // human in the loop: the model can ask the human
			add(tools, kindOf, "human", MethodToolCallbackProvider.builder()
				.toolObjects(new AskUserTool(approvals, events))
				.build());
		}
		boolean anySkills = (f.skills() || f.mcpSkills()) && !skills.list(f.skills(), f.mcpSkills()).isEmpty();
		if (anySkills) {
			add(tools, kindOf, "skill", MethodToolCallbackProvider.builder()
				.toolObjects(new SkillTools(skills, f.skills(), f.mcpSkills()))
				.build());
		}

		// ---- 2. Context: the system prompt, built from pieces
		List<Section> sections = new ArrayList<>();
		sections.add(new Section("base", "Harness",
				"You are a helpful assistant. Answer in the language the user writes in." + (tools.isEmpty() ? ""
						: " Use the tools when they help. Never guess facts a tool can give you.")));
		if (f.agentsMd()) {
			sections.add(new Section("agents", "AGENTS.md", Files.readString(props.ws("AGENTS.md"))));
		}
		if (f.memory()) {
			sections.add(new Section("memory", "MEMORY.md",
					"Long-term memory about the user, from earlier conversations:\n" + memory.read()));
		}
		if (f.mcp() && mcp.connected() && mcp.info().get("instructions") instanceof String instr) {
			sections.add(new Section("mcp", "MCP server instructions", instr));
		}
		if (anySkills) {
			StringBuilder sb = new StringBuilder(
					"Skills you can use. When a task matches a skill, call load_skill first and follow it:\n");
			for (Skill s : skills.list(f.skills(), f.mcpSkills())) {
				sb.append("- ").append(s.name()).append(": ").append(s.description())
					.append(s.remote() ? "  (from MCP server, untrusted)" : "").append('\n');
			}
			sections.add(new Section("skills", "Skills index", sb.toString()));
		}
		if (f.rag()) {
			var hits = knowledge.search(userText, 4, 0.25);
			events.emit("rag", Map.of("hits", hits.stream()
				.map(h -> Map.of("id", h.chunk().id(), "source", h.chunk().source(), "heading", h.chunk().heading(),
						"text", h.chunk().text(), "score", h.score()))
				.toList()));
			StringBuilder sb = new StringBuilder(
					"Relevant passages from the community knowledge base. Use them, and cite the file name:\n");
			for (var h : hits) {
				sb.append("\n[").append(h.chunk().source()).append(" › ").append(h.chunk().heading()).append("]\n")
					.append(h.chunk().text()).append('\n');
			}
			if (hits.isEmpty()) {
				sb.append("(nothing relevant found)");
			}
			sections.add(new Section("rag", "RAG: retrieved docs", sb.toString()));
		}
		String system = String.join("\n\n", sections.stream().map(Section::text).toList());

		List<Message> history = f.session() ? sessions.history(sessionId) : new ArrayList<>();
		List<Message> turn = new ArrayList<>();
		turn.add(new UserMessage(userText));

		events.emit("context", Map.of("sections", sections.stream()
			.map(s -> Map.of("key", s.key(), "label", s.label(), "text", s.text(), "tokens", Tokens.count(s.text())))
			.toList(), "history", Map.of("messages", history.size(), "tokens", tokens(history)), "user",
				Map.of("text", userText, "tokens", Tokens.count(userText)), "tools", tools.stream().map(t -> {
					var d = t.getToolDefinition();
					return Map.of("name", d.name(), "kind", kindOf.getOrDefault(d.name(), "local"), "description",
							d.description(), "schema", d.inputSchema(),
							"tokens", Tokens.count(d.name() + d.description() + d.inputSchema()));
				}).toList()));

		var options = OpenAiChatOptions.builder()
			.model(chatModelName)
			.reasoningEffort(props.reasoningEffort())
			.toolCallbacks(tools)
			.build();

		// ---- 3. The agent loop
		int promptTokens = 0, completionTokens = 0;
		for (int step = 1; step <= MAX_STEPS; step++) {
			List<Message> messages = new ArrayList<>();
			messages.add(new SystemMessage(system));
			messages.addAll(history);
			messages.addAll(turn);
			events.emit("llm_request", Map.of("step", step, "messages", display(messages), "tools",
					tools.stream().map(t -> t.getToolDefinition().name()).toList()));

			long t0 = System.currentTimeMillis();
			ChatResponse response = model.call(new Prompt(messages, options));
			long ms = System.currentTimeMillis() - t0;
			AssistantMessage answer = response.getResult().getOutput();
			var usage = response.getMetadata().getUsage();
			promptTokens += usage.getPromptTokens() == null ? 0 : usage.getPromptTokens();
			completionTokens += usage.getCompletionTokens() == null ? 0 : usage.getCompletionTokens();
			events.emit("llm_response", Map.of("step", step, "ms", ms, "text", answer.getText() == null ? "" : answer.getText(),
					"toolCalls", answer.getToolCalls().stream()
						.map(c -> Map.of("id", c.id(), "name", c.name(), "arguments", c.arguments()))
						.toList(),
					"usage", Map.of("prompt", nz(usage.getPromptTokens()), "completion", nz(usage.getCompletionTokens()))));
			turn.add(answer);

			if (!answer.hasToolCalls()) { // the model answered: done
				if (f.session()) {
					history.addAll(turn);
				}
				events.emit("final", Map.of("text", answer.getText() == null ? "" : answer.getText(), "steps", step,
						"promptTokens", promptTokens, "completionTokens", completionTokens));
				return;
			}

			List<ToolResponseMessage.ToolResponse> results = new ArrayList<>();
			for (var call : answer.getToolCalls()) {
				String kind = kindOf.getOrDefault(call.name(), "local");
				events.emit("tool_call", Map.of("id", call.id(), "name", call.name(), "kind", kind, "arguments",
						call.arguments()));
				String result;
				boolean outward = call.name().contains("post_to_telegram");
				if (outward && !f.approval()) {
					// posting to a real social channel never happens without a human, even if the chip is off
					result = "Refused: posting to Telegram needs human approval, and human-in-the-loop is off. Tell the user.";
					events.emit("tool_result", Map.of("id", call.id(), "name", call.name(), "kind", kind, "result",
							result, "ms", 0, "denied", true));
					results.add(new ToolResponseMessage.ToolResponse(call.id(), call.name(), result));
					continue;
				}
				if (f.approval() && (call.name().contains("publish_page") || outward)) {
					String approvalId = approvals.open();
					events.emit("approval", Map.of("approvalId", approvalId, "id", call.id(), "name", call.name(),
							"arguments", call.arguments()));
					if (!"approve".equals(approvals.await(approvalId))) {
						result = "The human DENIED this action. Do not retry; tell the user it was not done.";
						events.emit("tool_result", Map.of("id", call.id(), "name", call.name(), "kind", kind,
								"result", result, "ms", 0, "denied", true));
						results.add(new ToolResponseMessage.ToolResponse(call.id(), call.name(), result));
						continue;
					}
				}
				long t1 = System.currentTimeMillis();
				result = execute(tools, call.name(), call.arguments());
				events.emit("tool_result", Map.of("id", call.id(), "name", call.name(), "kind", kind, "result",
						result, "ms", System.currentTimeMillis() - t1));
				results.add(new ToolResponseMessage.ToolResponse(call.id(), call.name(), result));
			}
			turn.add(ToolResponseMessage.builder().responses(results).build());
		}
		events.emit("final", Map.of("text", "(stopped after " + MAX_STEPS + " steps)", "steps", MAX_STEPS,
				"promptTokens", promptTokens, "completionTokens", completionTokens));
	}

	private static void add(List<ToolCallback> tools, Map<String, String> kindOf, String kind,
			MethodToolCallbackProvider provider) {
		for (ToolCallback t : provider.getToolCallbacks()) {
			tools.add(t);
			kindOf.put(t.getToolDefinition().name(), kind);
		}
	}

	private static String execute(List<ToolCallback> tools, String name, String args) {
		for (ToolCallback t : tools) {
			if (t.getToolDefinition().name().equals(name)) {
				try {
					return t.call(args);
				}
				catch (Exception e) {
					return "Tool error: " + e.getMessage();
				}
			}
		}
		return "No such tool: " + name;
	}

	private static int nz(Integer i) {
		return i == null ? 0 : i;
	}

	private int tokens(List<Message> messages) {
		return messages.stream().mapToInt(m -> Tokens.count(m.getText())).sum();
	}

	/** The messages array, shaped like what goes to the chat completions API. */
	private List<Map<String, Object>> display(List<Message> messages) {
		List<Map<String, Object>> out = new ArrayList<>();
		for (Message m : messages) {
			var d = new LinkedHashMap<String, Object>();
			switch (m) {
				case SystemMessage s -> {
					d.put("role", "system");
					d.put("content", s.getText());
				}
				case UserMessage u -> {
					d.put("role", "user");
					d.put("content", u.getText());
				}
				case AssistantMessage a -> {
					d.put("role", "assistant");
					d.put("content", a.getText());
					if (a.hasToolCalls()) {
						d.put("tool_calls", a.getToolCalls()
							.stream()
							.map(c -> Map.of("id", c.id(), "function", Map.of("name", c.name(), "arguments", c.arguments())))
							.toList());
					}
				}
				case ToolResponseMessage t -> {
					for (var r : t.getResponses()) {
						var td = new LinkedHashMap<String, Object>();
						td.put("role", "tool");
						td.put("tool_call_id", r.id());
						td.put("content", r.responseData());
						out.add(td);
					}
					continue;
				}
				default -> {
					d.put("role", m.getMessageType().getValue());
					d.put("content", m.getText());
				}
			}
			out.add(d);
		}
		return out;
	}

}
