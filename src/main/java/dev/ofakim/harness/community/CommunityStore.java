package dev.ofakim.harness.community;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import dev.ofakim.harness.core.HarnessProperties;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

import org.springframework.stereotype.Component;

/** The "community system" behind the MCP server: audience submissions and published pages. */
@Component
public class CommunityStore {

	public record Submission(int id, String name, String topic, String question, Instant at) {
	}

	public record Page(String slug, String title, String markdown, Instant at) {
	}

	private final Path subsFile;

	private final Path pagesFile;

	private final JsonMapper json;

	private final List<Submission> submissions = new ArrayList<>();

	private final Map<String, Page> pages = new LinkedHashMap<>();

	public CommunityStore(HarnessProperties props, JsonMapper json) {
		this.json = json;
		this.subsFile = props.ws("data", "submissions.json");
		this.pagesFile = props.ws("data", "pages.json");
		try {
			if (Files.exists(subsFile)) {
				submissions.addAll(json.readValue(subsFile.toFile(), new TypeReference<List<Submission>>() {
				}));
			}
			if (Files.exists(pagesFile)) {
				pages.putAll(json.readValue(pagesFile.toFile(), new TypeReference<Map<String, Page>>() {
				}));
			}
		}
		catch (Exception ignored) {
		}
	}

	public synchronized Submission add(String name, String topic, String question) {
		int id = submissions.stream().mapToInt(Submission::id).max().orElse(0) + 1;
		var s = new Submission(id, name, topic, question, Instant.now());
		submissions.add(s);
		save(subsFile, submissions);
		return s;
	}

	public synchronized List<Submission> submissions() {
		return List.copyOf(submissions);
	}

	public synchronized boolean removeSubmission(int id) {
		boolean removed = submissions.removeIf((s) -> s.id() == id);
		if (removed) {
			save(subsFile, submissions);
		}
		return removed;
	}

	public synchronized void clearSubmissions() {
		submissions.clear();
		save(subsFile, submissions);
	}

	public synchronized Page publish(String slug, String title, String markdown) {
		var p = new Page(slug, title, markdown, Instant.now());
		pages.put(slug, p);
		save(pagesFile, pages);
		return p;
	}

	public synchronized Page page(String slug) {
		return pages.get(slug);
	}

	public synchronized List<Page> pages() {
		return List.copyOf(pages.values());
	}

	public synchronized void clearPages() {
		pages.clear();
		save(pagesFile, pages);
	}

	private void save(Path file, Object value) {
		try {
			Files.createDirectories(file.getParent());
			json.writeValue(file.toFile(), value);
		}
		catch (IOException e) {
			throw new java.io.UncheckedIOException(e);
		}
	}

}
