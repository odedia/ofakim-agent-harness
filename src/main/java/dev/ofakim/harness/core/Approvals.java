package dev.ofakim.harness.core;

import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;

/**
 * Human in the loop: the agent loop waits here until a human answers on the slide
 * (Approve / Deny for a risky tool, or a choice for ask_user).
 */
@org.springframework.stereotype.Component
public class Approvals {

	private final Map<String, CompletableFuture<String>> pending = new ConcurrentHashMap<>();

	public String open() {
		String id = UUID.randomUUID().toString();
		pending.put(id, new CompletableFuture<>());
		return id;
	}

	/** Blocks the agent loop. Returns null on timeout. */
	public String await(String id) {
		try {
			return pending.get(id).get(5, TimeUnit.MINUTES);
		}
		catch (Exception e) {
			return null;
		}
		finally {
			pending.remove(id);
		}
	}

	public boolean answer(String id, String answer) {
		var f = pending.get(id);
		return f != null && f.complete(answer);
	}

}
