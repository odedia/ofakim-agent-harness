package dev.ofakim.harness.mcp;

import java.net.URI;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import dev.ofakim.harness.core.TrafficBus;
import io.modelcontextprotocol.client.McpClient;
import io.modelcontextprotocol.client.McpSyncClient;
import io.modelcontextprotocol.client.transport.HttpClientStreamableHttpTransport;
import io.modelcontextprotocol.spec.McpSchema;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import org.springframework.ai.mcp.SyncMcpToolCallbackProvider;
import org.springframework.ai.tool.ToolCallback;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * The harness as an MCP client ("host"). Connect = handshake + tools/list. After that, the
 * remote tools are ToolCallbacks like any local @Tool method: the agent loop cannot tell the difference.
 */
@Component
public class McpConnection {

	private final TrafficBus traffic;

	private final McpSkillsClient skillsClient;

	private final JsonMapper json;

	private final int port;

	private volatile McpSyncClient client;

	private volatile List<ToolCallback> tools = List.of();

	private volatile Map<String, Object> info = Map.of("connected", false);

	public McpConnection(TrafficBus traffic, McpSkillsClient skillsClient, JsonMapper json,
			@Value("${server.port:8090}") int port) {
		this.traffic = traffic;
		this.skillsClient = skillsClient;
		this.json = json;
		this.port = port;
	}

	/** Connects and returns the raw JSON-RPC exchanges of the handshake, for the slide. */
	public synchronized Map<String, Object> connect() throws Exception {
		disconnect();
		String base = "http://localhost:" + port;
		List<Map<String, Object>> wire = new ArrayList<>();
		JsonNode[] caps = new JsonNode[1];
		try (var sub = traffic.subscribe(ex -> {
			wire.add(ex);
			if ("initialize".equals(ex.get("method")) && ex.get("response") instanceof JsonNode r) {
				caps[0] = r.path("result").path("capabilities");
			}
		})) {
			var transport = HttpClientStreamableHttpTransport.builder(base).endpoint("/mcp").build();
			var c = McpClient.sync(transport)
				.clientInfo(new McpSchema.Implementation("ofakim-harness", "1.0.0"))
				.requestTimeout(Duration.ofSeconds(30))
				.build();
			c.initialize();
			client = c;
			tools = List.of(new SyncMcpToolCallbackProvider(c).getToolCallbacks());
			var serverInfo = c.getServerInfo();
			boolean hasSkills = skillsClient.discover(URI.create(base + "/mcp"), serverInfo.name(), caps[0]);
			var i = new LinkedHashMap<String, Object>();
			i.put("connected", true);
			i.put("server", serverInfo.name() + " " + serverInfo.version());
			i.put("url", base + "/mcp");
			i.put("instructions", c.getServerInstructions());
			i.put("tools", tools.stream().map(t -> t.getToolDefinition().name()).toList());
			i.put("skillsExtension", hasSkills);
			i.put("skills", skillsClient.skills().stream().map(s -> s.name()).toList());
			info = i;
		}
		var out = new LinkedHashMap<String, Object>(info);
		out.put("wire", wire);
		return out;
	}

	public synchronized void disconnect() {
		if (client != null) {
			try {
				client.closeGracefully();
			}
			catch (Exception ignored) {
			}
		}
		client = null;
		tools = List.of();
		skillsClient.forget();
		info = Map.of("connected", false);
	}

	public boolean connected() {
		return client != null;
	}

	public List<ToolCallback> tools() {
		return tools;
	}

	public Map<String, Object> info() {
		return info;
	}

}
