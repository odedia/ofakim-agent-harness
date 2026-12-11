package dev.ofakim.harness.memory;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.LocalDate;

import dev.ofakim.harness.core.HarnessProperties;

import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.stereotype.Component;

/**
 * Global (long-term) memory: a plain Markdown file. It is read into every new conversation,
 * and the model can add to it with the remember tool. That is the whole trick.
 */
@Component
public class LongTermMemory {

	static final String HEADER = "# MEMORY.md\nFacts the assistant learned about the user, across conversations.\n\n";

	private final Path file;

	public LongTermMemory(HarnessProperties props) {
		this.file = props.ws("memory", "MEMORY.md");
	}

	public synchronized String read() {
		try {
			if (!Files.exists(file)) {
				clear();
			}
			return Files.readString(file);
		}
		catch (IOException e) {
			throw new UncheckedIOException(e);
		}
	}

	public synchronized void clear() {
		try {
			Files.createDirectories(file.getParent());
			Files.writeString(file, HEADER);
		}
		catch (IOException e) {
			throw new UncheckedIOException(e);
		}
	}

	@Tool(name = "remember", description = "Save a lasting fact about the user (name, preferences, constraints) so you know it in future conversations. Use it whenever the user shares something worth remembering.")
	public synchronized String remember(@ToolParam(description = "The fact, one short sentence") String fact) {
		try {
			read();
			Files.writeString(file, "- " + fact.strip() + " _(" + LocalDate.now() + ")_\n", StandardOpenOption.APPEND);
			return "Saved to MEMORY.md";
		}
		catch (IOException e) {
			throw new UncheckedIOException(e);
		}
	}

}
