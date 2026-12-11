package dev.ofakim.harness.core;

import java.io.IOException;
import java.util.Map;

import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/**
 * Everything the harness does is streamed to the slide as it happens: the "under the hood" panel.
 */
public class RunEvents {

	private final SseEmitter emitter;

	public RunEvents(SseEmitter emitter) {
		this.emitter = emitter;
	}

	public synchronized void emit(String type, Map<String, ?> data) {
		try {
			emitter.send(SseEmitter.event().name(type).data(data));
		}
		catch (IOException | IllegalStateException e) {
			// the browser went away: keep running, nobody is watching
		}
	}

	public void complete() {
		try {
			emitter.complete();
		}
		catch (Exception ignored) {
		}
	}

}
