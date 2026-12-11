package dev.ofakim.harness.core;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonProperty;

/**
 * Which building blocks are switched on for a run. Every slide turns on one more.
 */
public record Features(boolean session, boolean memory, boolean tools, boolean mcp, boolean rag, boolean agentsMd,
		boolean skills, boolean mcpSkills, boolean approval) {

	public static Features none() {
		return new Features(false, false, false, false, false, false, false, false, false);
	}

	/** Missing flags mean "off". */
	@JsonCreator
	public static Features of(@JsonProperty("session") Boolean session, @JsonProperty("memory") Boolean memory,
			@JsonProperty("tools") Boolean tools, @JsonProperty("mcp") Boolean mcp, @JsonProperty("rag") Boolean rag,
			@JsonProperty("agentsMd") Boolean agentsMd, @JsonProperty("skills") Boolean skills,
			@JsonProperty("mcpSkills") Boolean mcpSkills, @JsonProperty("approval") Boolean approval) {
		return new Features(on(session), on(memory), on(tools), on(mcp), on(rag), on(agentsMd), on(skills),
				on(mcpSkills), on(approval));
	}

	private static boolean on(Boolean b) {
		return Boolean.TRUE.equals(b);
	}

}
