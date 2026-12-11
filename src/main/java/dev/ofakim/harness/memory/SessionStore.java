package dev.ofakim.harness.memory;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.ai.chat.messages.Message;
import org.springframework.stereotype.Component;

/**
 * Session memory: the model is stateless, so the harness keeps the conversation and sends
 * ALL of it again on every turn. In production: a database (Spring AI SessionRepository, JDBC, Redis).
 */
@Component
public class SessionStore {

	private final Map<String, List<Message>> sessions = new ConcurrentHashMap<>();

	public List<Message> history(String sessionId) {
		return sessions.computeIfAbsent(sessionId, k -> new ArrayList<>());
	}

	public void reset(String sessionId) {
		sessions.remove(sessionId);
	}

	public void resetAll() {
		sessions.clear();
	}

}
