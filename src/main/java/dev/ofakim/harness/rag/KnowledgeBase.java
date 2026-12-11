package dev.ofakim.harness.rag;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

import dev.ofakim.harness.core.HarnessProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

import org.springframework.ai.embedding.EmbeddingModel;
import org.springframework.stereotype.Component;
import org.springframework.util.DigestUtils;

/**
 * RAG, the whole idea in one class:
 * 1. split the documents into chunks, 2. turn every chunk into a vector (embedding),
 * 3. turn the question into a vector, 4. take the closest chunks and paste them into the prompt.
 * A vector database (pgvector, Milvus, ...) does step 4 at scale. Here it is a for-loop.
 */
@Component
public class KnowledgeBase {

	private static final Logger log = LoggerFactory.getLogger(KnowledgeBase.class);

	public record Chunk(int id, String source, String heading, String text, float[] vector, double[] xy) {
	}

	public record Hit(Chunk chunk, double score) {
	}

	private final EmbeddingModel embeddings;

	private final HarnessProperties props;

	private final JsonMapper json;

	@org.springframework.beans.factory.annotation.Value("${spring.ai.openai.embedding.model}")
	private String embeddingModel;

	private volatile List<Chunk> chunks;

	private double[] mean;

	private double[][] axes;

	public KnowledgeBase(EmbeddingModel embeddings, HarnessProperties props, JsonMapper json) {
		this.embeddings = embeddings;
		this.props = props;
		this.json = json;
	}

	public List<Chunk> chunks() {
		if (chunks == null) {
			synchronized (this) {
				if (chunks == null) {
					chunks = load();
				}
			}
		}
		return chunks;
	}

	public synchronized void reload() {
		chunks = null;
		chunks();
	}

	public List<Hit> search(String question, int k, double minScore) {
		float[] q = embeddings.embed(question);
		return chunks().stream()
			.map(c -> new Hit(c, cosine(q, c.vector())))
			.sorted(Comparator.comparingDouble(Hit::score).reversed())
			.filter(h -> h.score() >= minScore)
			.limit(k)
			.toList();
	}

	/** All scores, for the slide's "map of meaning". */
	public Map<String, Object> explain(String question) {
		float[] q = embeddings.embed(question);
		var scores = chunks().stream().map(c -> Map.of("id", c.id(), "score", cosine(q, c.vector()))).toList();
		double[] xy = project(q);
		return Map.of("query", question, "xy", xy, "scores", scores, "dims", q.length,
				"vectorPreview", java.util.Arrays.copyOf(q, 8));
	}

	// ---------------------------------------------------------------------------------

	private List<Chunk> load() {
		Path docs = props.ws("docs");
		List<String[]> raw = new ArrayList<>(); // source, heading, text
		try (Stream<Path> files = Files.list(docs)) {
			for (Path f : files.filter(p -> p.toString().endsWith(".md")).sorted().toList()) {
				raw.addAll(split(f.getFileName().toString(), Files.readString(f)));
			}
		}
		catch (IOException e) {
			throw new UncheckedIOException(e);
		}
		List<float[]> vectors = embedWithCache(raw.stream().map(r -> r[1] + "\n" + r[2]).toList());
		fitProjection(vectors);
		List<Chunk> out = new ArrayList<>();
		for (int i = 0; i < raw.size(); i++) {
			float[] v = vectors.get(i);
			out.add(new Chunk(i, raw.get(i)[0], raw.get(i)[1], raw.get(i)[2], v, project(v)));
		}
		log.info("Knowledge base: {} chunks from {}", out.size(), docs);
		return out;
	}

	/** Chunking: one chunk per "## section", long sections split by paragraphs (~700 chars). */
	static List<String[]> split(String source, String md) {
		List<String[]> out = new ArrayList<>();
		String title = source;
		String heading = "";
		StringBuilder buf = new StringBuilder();
		for (String line : md.split("\n")) {
			if (line.startsWith("# ")) {
				title = line.substring(2).strip();
				heading = title;
				continue;
			}
			if (line.startsWith("## ")) {
				flush(out, source, heading, buf);
				heading = title + " › " + line.substring(3).strip();
				continue;
			}
			if (line.isBlank() && buf.length() > 700) {
				flush(out, source, heading, buf);
				continue;
			}
			buf.append(line).append('\n');
		}
		flush(out, source, heading, buf);
		return out;
	}

	private static void flush(List<String[]> out, String source, String heading, StringBuilder buf) {
		String text = buf.toString().strip();
		if (text.length() > 20) {
			out.add(new String[] { source, heading, text });
		}
		buf.setLength(0);
	}

	private List<float[]> embedWithCache(List<String> texts) {
		Path cacheFile = props.ws("data", "embeddings-" + embeddingModel + ".json");
		Map<String, float[]> cache = new HashMap<>();
		try {
			if (Files.exists(cacheFile)) {
				cache.putAll(json.readValue(cacheFile.toFile(), new TypeReference<Map<String, float[]>>() {
				}));
			}
		}
		catch (Exception e) {
			log.warn("Ignoring embeddings cache: {}", e.getMessage());
		}
		List<String> missing = texts.stream().filter(t -> !cache.containsKey(hash(t))).distinct().toList();
		if (!missing.isEmpty()) {
			List<float[]> fresh = embeddings.embed(missing);
			for (int i = 0; i < missing.size(); i++) {
				cache.put(hash(missing.get(i)), fresh.get(i));
			}
			try {
				Files.createDirectories(cacheFile.getParent());
				json.writeValue(cacheFile.toFile(), cache);
			}
			catch (Exception e) {
				log.warn("Could not write embeddings cache: {}", e.getMessage());
			}
		}
		return texts.stream().map(t -> cache.get(hash(t))).toList();
	}

	private static String hash(String s) {
		return DigestUtils.md5DigestAsHex(s.getBytes(java.nio.charset.StandardCharsets.UTF_8));
	}

	static double cosine(float[] a, float[] b) {
		double dot = 0, na = 0, nb = 0;
		for (int i = 0; i < a.length; i++) {
			dot += a[i] * b[i];
			na += a[i] * a[i];
			nb += b[i] * b[i];
		}
		return dot / (Math.sqrt(na) * Math.sqrt(nb) + 1e-12);
	}

	// --- 2D "map of meaning": PCA with power iteration, only for the slide ---

	private void fitProjection(List<float[]> vs) {
		int n = vs.size(), d = vs.get(0).length;
		mean = new double[d];
		for (float[] v : vs) {
			for (int j = 0; j < d; j++) {
				mean[j] += v[j] / n;
			}
		}
		double[][] x = new double[n][d];
		for (int i = 0; i < n; i++) {
			for (int j = 0; j < d; j++) {
				x[i][j] = vs.get(i)[j] - mean[j];
			}
		}
		axes = new double[2][];
		for (int c = 0; c < 2; c++) {
			double[] v = new double[d];
			for (int j = 0; j < d; j++) {
				v[j] = Math.sin(j * 7.13 + c * 3.1) + 0.01;
			}
			for (int it = 0; it < 60; it++) {
				double[] xv = new double[n];
				for (int i = 0; i < n; i++) {
					xv[i] = dot(x[i], v);
				}
				double[] nv = new double[d];
				for (int i = 0; i < n; i++) {
					for (int j = 0; j < d; j++) {
						nv[j] += x[i][j] * xv[i];
					}
				}
				for (int p = 0; p < c; p++) { // keep orthogonal to the first axis
					double pr = dot(nv, axes[p]);
					for (int j = 0; j < d; j++) {
						nv[j] -= pr * axes[p][j];
					}
				}
				double norm = Math.sqrt(dot(nv, nv)) + 1e-12;
				for (int j = 0; j < d; j++) {
					nv[j] /= norm;
				}
				v = nv;
			}
			axes[c] = v;
		}
	}

	private double[] project(float[] v) {
		if (axes == null) {
			return new double[] { 0, 0 };
		}
		double[] r = new double[2];
		for (int c = 0; c < 2; c++) {
			double s = 0;
			for (int j = 0; j < v.length; j++) {
				s += (v[j] - mean[j]) * axes[c][j];
			}
			r[c] = s;
		}
		return r;
	}

	private static double dot(double[] a, double[] b) {
		double s = 0;
		for (int i = 0; i < a.length; i++) {
			s += a[i] * b[i];
		}
		return s;
	}

}
