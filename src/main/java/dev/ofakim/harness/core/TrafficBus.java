package dev.ofakim.harness.core;

import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.function.Consumer;

import org.springframework.stereotype.Component;

/**
 * Raw MCP JSON-RPC traffic seen by the server, so the slide can show the real wire messages.
 */
@Component
public class TrafficBus {

	private final List<Consumer<Map<String, Object>>> listeners = new CopyOnWriteArrayList<>();

	public AutoCloseable subscribe(Consumer<Map<String, Object>> listener) {
		listeners.add(listener);
		return () -> listeners.remove(listener);
	}

	public void publish(Map<String, Object> exchange) {
		listeners.forEach(l -> l.accept(exchange));
	}

}
