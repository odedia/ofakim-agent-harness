package dev.ofakim.harness.skills;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * An Agent Skill: a folder with SKILL.md (YAML frontmatter + instructions) and optional files.
 * Only name + description sit in the context. The rest is loaded when the model asks for it.
 */
public record Skill(String name, String description, String origin, String location, List<SkillFile> files) {

	public record SkillFile(String path, String uri, String digest, long size) {
	}

	public boolean remote() {
		return !"local".equals(origin);
	}

	/** Tiny YAML frontmatter reader: "key: value" lines between the --- markers. */
	public static Map<String, String> frontmatter(String skillMd) {
		Map<String, String> out = new LinkedHashMap<>();
		String s = skillMd.replace("\r", "");
		if (!s.startsWith("---\n")) {
			return out;
		}
		int end = s.indexOf("\n---", 4);
		for (String line : s.substring(4, end < 0 ? s.length() : end).split("\n")) {
			int i = line.indexOf(':');
			if (i > 0) {
				out.put(line.substring(0, i).strip(), line.substring(i + 1).strip().replaceAll("^\"|\"$", ""));
			}
		}
		return out;
	}

}
