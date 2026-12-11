package dev.ofakim.harness.core;

import java.util.List;
import java.util.Map;

import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;

/**
 * ask_user: the model stops and asks the human a multiple-choice question, like Claude Code's
 * AskUserQuestion or MCP elicitation. The loop really pauses until someone clicks.
 */
public class AskUserTool {

	private final Approvals approvals;

	private final RunEvents events;

	public AskUserTool(Approvals approvals, RunEvents events) {
		this.approvals = approvals;
		this.events = events;
	}

	@Tool(name = "ask_user", description = "Ask the user a short multiple-choice question when a decision is theirs to make (a preference, a choice between good options). Do not use it for facts you can find with tools.")
	public String askUser(@ToolParam(description = "The question, short") String question,
			@ToolParam(description = "2 to 4 answer options") List<String> options) {
		String id = approvals.open();
		events.emit("question", Map.of("approvalId", id, "question", question, "options", options));
		String answer = approvals.await(id);
		return answer == null ? "The user did not answer. Choose sensibly and say what you chose." : "The user chose: " + answer;
	}

}
