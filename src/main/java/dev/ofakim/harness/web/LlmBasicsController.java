package dev.ofakim.harness.web;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import dev.ofakim.harness.core.HarnessProperties;
import tools.jackson.databind.JsonNode;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.RestClient;

/**
 * Slide "what is an LLM": no framework, no harness. One HTTP POST, text in, text out.
 * With logprobs we can see the model's actual guess for the next token.
 */
@RestController
@RequestMapping("/api/llm")
public class LlmBasicsController {

	private final RestClient http;

	private final HarnessProperties props;

	public LlmBasicsController(HarnessProperties props, @Value("${spring.ai.openai.api-key}") String apiKey,
			@Value("${spring.ai.openai.base-url}") String baseUrl) {
		this.props = props;
		this.http = RestClient.builder().baseUrl(baseUrl).defaultHeader("Authorization", "Bearer " + apiKey).build();
	}

	/** The autocomplete game: what are the top 5 candidates for the next token? */
	@PostMapping("/next")
	public Map<String, Object> next(@RequestBody Map<String, Object> body) {
		String text = (String) body.get("text");
		// The API is not fully deterministic: near-ties can flip between calls. Remember each
		// prefix's answer so temperature 0 really gives the same sentence every time.
		var cached = nextCache.get(text);
		if (cached != null) {
			return cached;
		}
		var fresh = predictNext(text);
		if (!((List<?>) fresh.get("top")).isEmpty()) { // never remember a failed prediction
			nextCache.put(text, fresh);
		}
		return fresh;
	}

	private final Map<String, Map<String, Object>> nextCache = java.util.Collections
		.synchronizedMap(new java.util.LinkedHashMap<>(256, 0.75f, true) {
			@Override
			protected boolean removeEldestEntry(Map.Entry<String, Map<String, Object>> e) {
				return size() > 2000;
			}
		});

	private Map<String, Object> predictNext(String text) {
		var c = continuation(text, 0.0, 1);
		var steps = c.steps();
		return Map.of("request", c.request(), "top", steps.isEmpty() ? List.of() : steps.get(0).get("top"));
	}

	/**
	 * "Complete 12 tokens" in ONE call: the model writes the continuation (sampling at the slider's
	 * temperature) and returns, for every token it wrote, the top candidates it chose from.
	 * The slide then plays the steps back one by one.
	 */
	@PostMapping("/run")
	public Map<String, Object> run(@RequestBody Map<String, Object> body) {
		String text = (String) body.get("text");
		double temperature = ((Number) body.getOrDefault("temperature", 0)).doubleValue();
		int steps = Math.min(30, ((Number) body.getOrDefault("steps", 12)).intValue());
		var c = continuation(text, temperature, steps);
		if (c.steps().isEmpty() && temperature > 1.0) { // a hot model may not repeat the text exactly
			c = continuation(text, 1.0, steps);
		}
		return Map.of("request", c.request(), "steps", c.steps());
	}

	record Continuation(Map<String, Object> request, List<Map<String, Object>> steps) {
	}

	/**
	 * Chat models start every answer fresh, so a plain "continue this" loses the space before a
	 * new word. Instead the model repeats the text and continues it, and we read the tokens AFTER
	 * the repeated text: true mid-sentence prediction, spaces included.
	 */
	private Continuation continuation(String text, double temperature, int steps) {
		var request = new LinkedHashMap<String, Object>();
		request.put("model", props.basicsModel());
		request.put("messages", List.of(Map.of("role", "system", "content",
				"Repeat the user's text exactly, character for character, then continue it naturally with a few more words. Output only the text."),
				Map.of("role", "user", "content", text)));
		request.put("max_tokens", text.length() + steps + 3); // the echo + the new tokens, no more
		request.put("temperature", temperature);
		if (temperature == 0) {
			request.put("seed", 42); // repeatable at 0; at higher temperatures variety is the point
		}
		request.put("logprobs", true);
		request.put("top_logprobs", 8);
		JsonNode res = http.post().uri("/chat/completions").body(request).retrieve().body(JsonNode.class);
		JsonNode content = res.path("choices").get(0).path("logprobs").path("content");
		byte[] prefix = text.getBytes(java.nio.charset.StandardCharsets.UTF_8);
		var seen = new java.io.ByteArrayOutputStream();
		List<Map<String, Object>> out = new ArrayList<>();
		for (JsonNode tok : content) {
			if (seen.size() == prefix.length) { // past the echo: a real next-token step
				String chosen = utf8(tok.path("bytes"));
				if (chosen == null || out.size() >= steps) {
					break; // half a Hebrew letter: stop at a clean boundary
				}
				List<Map<String, Object>> top = new ArrayList<>();
				for (JsonNode t : tok.path("top_logprobs")) {
					String s = utf8(t.path("bytes"));
					if (s != null && !s.isEmpty()) {
						top.add(Map.of("token", s, "p", Math.exp(t.get("logprob").asDouble())));
					}
				}
				out.add(Map.of("token", chosen, "top", top));
				continue;
			}
			for (JsonNode b : tok.path("bytes")) {
				seen.write(b.asInt());
			}
			if (seen.size() > prefix.length) {
				// the echo was not exact, or the boundary fell inside a token: no clean answer
				return new Continuation(request, List.of());
			}
		}
		return new Continuation(request, out);
	}

	/** Decodes a token's bytes; null when they are not complete UTF-8 (half a Hebrew letter). */
	private static String utf8(JsonNode bytes) {
		byte[] b = new byte[bytes.size()];
		for (int i = 0; i < b.length; i++) {
			b[i] = (byte) bytes.get(i).asInt();
		}
		try {
			return java.nio.charset.StandardCharsets.UTF_8.newDecoder()
				.decode(java.nio.ByteBuffer.wrap(b))
				.toString();
		}
		catch (java.nio.charset.CharacterCodingException e) {
			return null;
		}
	}

	/** One plain call, and the raw JSON that went over the wire (minus the API key). */
	@PostMapping("/ask")
	public Map<String, Object> ask(@RequestBody Map<String, Object> body) {
		var request = new LinkedHashMap<String, Object>();
		request.put("model", props.basicsModel());
		request.put("messages", List.of(Map.of("role", "user", "content", body.get("text"))));
		long t0 = System.currentTimeMillis();
		JsonNode res = http.post().uri("/chat/completions").body(request).retrieve().body(JsonNode.class);
		return Map.of("request", request, "response", res, "ms", System.currentTimeMillis() - t0, "text",
				res.path("choices").get(0).path("message").path("content").asString(""));
	}

}
