package dev.ofakim.harness.core;

import org.springframework.ai.tokenizer.JTokkitTokenCountEstimator;

/** Rough token counts for the "context window" bar. The model's own usage numbers are shown too. */
public final class Tokens {

	private static final JTokkitTokenCountEstimator ESTIMATOR = new JTokkitTokenCountEstimator();

	private Tokens() {
	}

	public static int count(String text) {
		return text == null || text.isEmpty() ? 0 : ESTIMATOR.estimate(text);
	}

}
