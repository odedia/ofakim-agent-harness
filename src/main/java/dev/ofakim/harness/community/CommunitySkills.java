package dev.ofakim.harness.community;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

import dev.ofakim.harness.core.HarnessProperties;
import dev.ofakim.harness.skills.Skill;
import io.modelcontextprotocol.server.McpServer;
import io.modelcontextprotocol.server.McpStatelessServerFeatures.SyncResourceSpecification;
import io.modelcontextprotocol.spec.McpSchema;

import org.springframework.ai.mcp.customizer.McpServerCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Skills over MCP (SEP-2640, the io.modelcontextprotocol/skills extension).
 * Every file of every skill folder is an ordinary MCP resource: skill://name/path.
 * skills/list returns name + description + a manifest (sha256 digest, size) of the files.
 */
@Configuration
public class CommunitySkills {

	public static final String EXTENSION = "io.modelcontextprotocol/skills";

	private final Path dir;

	public CommunitySkills(HarnessProperties props) {
		this.dir = props.ws("community-skills");
	}

	/** One skills/list entry per folder, shaped like the spec. */
	public List<Map<String, Object>> list() {
		List<Map<String, Object>> out = new ArrayList<>();
		for (Path skillDir : skillDirs()) {
			out.add(entry(skillDir));
		}
		return out;
	}

	public Map<String, Object> get(String uri) {
		return list().stream().filter(s -> s.get("uri").equals(uri)).findFirst().orElse(null);
	}

	private Map<String, Object> entry(Path skillDir) {
		String name = skillDir.getFileName().toString();
		List<Map<String, Object>> resources = new ArrayList<>();
		for (Path f : files(skillDir)) {
			byte[] bytes = read(f);
			resources.add(Map.of("uri", uri(name, skillDir.relativize(f).toString()), "digest", sha256(bytes), "size",
					bytes.length));
		}
		var e = new LinkedHashMap<String, Object>();
		e.put("uri", uri(name, "SKILL.md"));
		e.put("frontmatter", Skill.frontmatter(new String(read(skillDir.resolve("SKILL.md")))));
		e.put("resources", resources);
		return e;
	}

	/** Registers every skill file as an MCP resource. */
	@Bean
	McpServerCustomizer<McpServer.StatelessSyncSpecification> skillResources() {
		return spec -> {
			List<SyncResourceSpecification> specs = new ArrayList<>();
			for (Path skillDir : skillDirs()) {
				String name = skillDir.getFileName().toString();
				for (Path f : files(skillDir)) {
					String uri = uri(name, skillDir.relativize(f).toString());
					var resource = McpSchema.Resource.builder()
						.uri(uri)
						.name(name + "/" + skillDir.relativize(f))
						.mimeType("text/markdown")
						.size((long) read(f).length)
						.build();
					specs.add(new SyncResourceSpecification(resource, (ctx, req) -> new McpSchema.ReadResourceResult(
							List.of(new McpSchema.TextResourceContents(uri, "text/markdown", new String(read(f)))))));
				}
			}
			spec.resources(specs);
		};
	}

	static String uri(String skill, String path) {
		return "skill://" + skill + "/" + path.replace('\\', '/');
	}

	private List<Path> skillDirs() {
		if (!Files.isDirectory(dir)) {
			return List.of();
		}
		try (Stream<Path> s = Files.list(dir)) {
			return s.filter(p -> Files.exists(p.resolve("SKILL.md"))).sorted().toList();
		}
		catch (IOException e) {
			throw new UncheckedIOException(e);
		}
	}

	private static List<Path> files(Path skillDir) {
		try (Stream<Path> s = Files.walk(skillDir)) {
			return s.filter(Files::isRegularFile).sorted().toList();
		}
		catch (IOException e) {
			throw new UncheckedIOException(e);
		}
	}

	private static byte[] read(Path f) {
		try {
			return Files.readAllBytes(f);
		}
		catch (IOException e) {
			throw new UncheckedIOException(e);
		}
	}

	public static String sha256(byte[] bytes) {
		try {
			return "sha256:" + HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
		}
		catch (Exception e) {
			throw new IllegalStateException(e);
		}
	}

}
