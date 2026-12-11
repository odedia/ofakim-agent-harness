package dev.ofakim.harness.core;

import java.nio.file.Path;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties("harness")
public record HarnessProperties(String workspace, String basicsModel, String reasoningEffort, String publicUrl,
		String demoKey) {

	public Path ws(String... parts) {
		return Path.of(workspace, parts).toAbsolutePath().normalize();
	}

}
