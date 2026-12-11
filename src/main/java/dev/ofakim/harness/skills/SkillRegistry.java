package dev.ofakim.harness.skills;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.stream.Stream;

import dev.ofakim.harness.core.HarnessProperties;
import dev.ofakim.harness.mcp.McpSkillsClient;

import org.springframework.stereotype.Component;

/**
 * One registry for skills from two places: the local skills folder, and every connected MCP
 * server that declares the io.modelcontextprotocol/skills extension (SEP-2640).
 */
@Component
public class SkillRegistry {

	private final Path localDir;

	private final McpSkillsClient mcpSkills;

	public SkillRegistry(HarnessProperties props, McpSkillsClient mcpSkills) {
		this.localDir = props.ws("skills");
		this.mcpSkills = mcpSkills;
	}

	public List<Skill> list(boolean local, boolean remote) {
		List<Skill> out = new ArrayList<>();
		if (local) {
			out.addAll(localSkills());
		}
		if (remote) {
			out.addAll(mcpSkills.skills());
		}
		return out;
	}

	public Optional<Skill> find(String name, boolean local, boolean remote) {
		return list(local, remote).stream().filter(s -> s.name().equals(name)).findFirst();
	}

	public String body(Skill skill) {
		if (skill.remote()) {
			return mcpSkills.read(skill, "SKILL.md");
		}
		return readLocal(skill, "SKILL.md");
	}

	public String file(Skill skill, String path) {
		if (skill.remote()) {
			return mcpSkills.read(skill, path);
		}
		return readLocal(skill, path);
	}

	private List<Skill> localSkills() {
		if (!Files.isDirectory(localDir)) {
			return List.of();
		}
		try (Stream<Path> dirs = Files.list(localDir)) {
			List<Skill> out = new ArrayList<>();
			for (Path dir : dirs.filter(Files::isDirectory).sorted().toList()) {
				Path md = dir.resolve("SKILL.md");
				if (!Files.exists(md)) {
					continue;
				}
				var fm = Skill.frontmatter(Files.readString(md));
				List<Skill.SkillFile> files;
				try (Stream<Path> walk = Files.walk(dir)) {
					files = walk.filter(Files::isRegularFile)
						.map(p -> new Skill.SkillFile(dir.relativize(p).toString(), null, null, p.toFile().length()))
						.toList();
				}
				out.add(new Skill(fm.getOrDefault("name", dir.getFileName().toString()),
						fm.getOrDefault("description", ""), "local", "skills/" + dir.getFileName() + "/SKILL.md",
						files));
			}
			return out;
		}
		catch (IOException e) {
			throw new UncheckedIOException(e);
		}
	}

	private String readLocal(Skill skill, String path) {
		Path dir = localDir.resolve(skill.location().substring("skills/".length())).getParent();
		Path f = dir.resolve(path).normalize();
		if (!f.startsWith(dir) || !Files.isRegularFile(f)) {
			return "No such file in skill " + skill.name() + ": " + path;
		}
		try {
			return Files.readString(f);
		}
		catch (IOException e) {
			throw new UncheckedIOException(e);
		}
	}

}
