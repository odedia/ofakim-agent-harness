package dev.ofakim.harness.skills;

import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;

/**
 * The two tools that make skills work: progressive disclosure.
 * Level 1 (always): name + description in the system prompt.
 * Level 2 (on demand): load_skill returns SKILL.md.
 * Level 3 (only if needed): read_skill_file returns a supporting file.
 */
public class SkillTools {

	private final SkillRegistry registry;

	private final boolean local;

	private final boolean remote;

	public SkillTools(SkillRegistry registry, boolean local, boolean remote) {
		this.registry = registry;
		this.local = local;
		this.remote = remote;
	}

	@Tool(name = "load_skill", description = "Load the full instructions of a skill by name. Do this before doing a task that matches a skill's description, then follow the instructions.")
	public String loadSkill(@ToolParam(description = "Skill name from the skills list") String name) {
		return registry.find(name, local, remote).map(s -> {
			String files = s.files()
				.stream()
				.map(Skill.SkillFile::path)
				.filter(p -> !p.equals("SKILL.md"))
				.reduce((a, b) -> a + ", " + b)
				.orElse("none");
			return registry.body(s) + "\n\n[Supporting files you can read with read_skill_file: " + files + "]";
		}).orElse("Unknown skill: " + name);
	}

	@Tool(name = "read_skill_file", description = "Read a supporting file of a skill (examples, templates, references)")
	public String readSkillFile(@ToolParam(description = "Skill name") String name,
			@ToolParam(description = "File path inside the skill, e.g. examples/sample.md") String path) {
		return registry.find(name, local, remote).map(s -> registry.file(s, path)).orElse("Unknown skill: " + name);
	}

}
