package dev.ofakim.harness.core;

import org.springframework.stereotype.Component;

/**
 * Where the audience reaches this app (for QR codes and published links).
 * PUBLIC_URL wins; otherwise it is learned from the first request that comes through cloudflared.
 */
@Component
public class PublicUrl {

	private final String configured;

	private volatile String learned;

	public PublicUrl(HarnessProperties props) {
		String p = props.publicUrl();
		this.configured = (p == null || p.isBlank() || p.contains("localhost")) ? null : p.replaceAll("/$", "");
		this.fallback = p == null || p.isBlank() ? "http://localhost:8090" : p.replaceAll("/$", "");
	}

	private final String fallback;

	public void learn(String baseUrl) {
		if (configured == null && learned == null) {
			learned = baseUrl;
		}
	}

	public String get() {
		return configured != null ? configured : learned != null ? learned : fallback;
	}

}
