package dev.ofakim.harness.community;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;

import dev.ofakim.harness.core.TrafficBus;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.util.ContentCachingRequestWrapper;
import org.springframework.web.util.ContentCachingResponseWrapper;

/**
 * Sits in front of the MCP endpoint and does two things:
 * 1. Copies every JSON-RPC message to the slide ("this is what MCP looks like on the wire").
 * 2. Adds the brand-new Skills extension (skills/list, skills/get) that the Java SDK does not
 *    have yet: it declares the extension in the initialize result and answers the two methods.
 */
@org.springframework.stereotype.Component
public class McpGatewayFilter extends OncePerRequestFilter {

	private final JsonMapper json;

	private final CommunitySkills skills;

	private final TrafficBus traffic;

	public McpGatewayFilter(JsonMapper json, CommunitySkills skills, TrafficBus traffic) {
		this.json = json;
		this.skills = skills;
		this.traffic = traffic;
	}

	@Bean
	FilterRegistrationBean<McpGatewayFilter> mcpGateway() {
		var reg = new FilterRegistrationBean<>(this);
		reg.addUrlPatterns("/mcp", "/mcp/*");
		reg.setOrder(10);
		return reg;
	}

	@Override
	protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
			throws ServletException, IOException {
		if (!"POST".equals(request.getMethod())) {
			chain.doFilter(request, response);
			return;
		}
		byte[] body = request.getInputStream().readAllBytes();
		JsonNode msg = json.readTree(body);
		String method = msg.path("method").asString("");

		if (method.equals("skills/list") || method.equals("skills/get")) {
			Map<String, Object> result = new LinkedHashMap<>();
			if (method.equals("skills/list")) {
				result.put("resultType", "complete");
				result.put("skills", skills.list());
			}
			else {
				var skill = skills.get(msg.path("params").path("uri").asString(""));
				if (skill == null) {
					writeJson(response, Map.of("jsonrpc", "2.0", "id", msg.get("id"), "error",
							Map.of("code", -32602, "message", "Unknown skill")), msg, method);
					return;
				}
				result.put("resultType", "complete");
				result.put("skill", skill);
			}
			result.put("ttlMs", 60000);
			result.put("cacheScope", "shared");
			writeJson(response, Map.of("jsonrpc", "2.0", "id", msg.get("id"), "result", result), msg, method);
			return;
		}

		var req = new ContentCachingRequestWrapper(new ReplayRequest(request, body), body.length);
		var res = new ContentCachingResponseWrapper(response);
		chain.doFilter(req, res);
		byte[] out = res.getContentAsByteArray();
		if (method.equals("initialize") && out.length > 0) {
			JsonNode root = json.readTree(out);
			if (root.path("result").path("capabilities") instanceof ObjectNode caps) {
				caps.putObject("extensions").putObject(CommunitySkills.EXTENSION);
				out = json.writeValueAsBytes(root);
				res.resetBuffer();
				res.setContentLength(out.length);
				res.getOutputStream().write(out);
			}
		}
		publish(msg, out.length == 0 ? null : json.readTree(out), method);
		res.copyBodyToResponse();
	}

	private void writeJson(HttpServletResponse response, Object payload, JsonNode request, String method)
			throws IOException {
		byte[] out = json.writeValueAsBytes(payload);
		response.setContentType("application/json");
		response.setContentLength(out.length);
		response.getOutputStream().write(out);
		publish(request, json.readTree(out), method);
	}

	private void publish(JsonNode request, JsonNode response, String method) {
		var m = new LinkedHashMap<String, Object>();
		m.put("method", method);
		m.put("request", request);
		m.put("response", response);
		traffic.publish(m);
	}

	/** Lets the MCP transport read the body we already consumed. */
	static class ReplayRequest extends jakarta.servlet.http.HttpServletRequestWrapper {

		private final byte[] body;

		ReplayRequest(HttpServletRequest r, byte[] body) {
			super(r);
			this.body = body;
		}

		@Override
		public jakarta.servlet.ServletInputStream getInputStream() {
			var in = new java.io.ByteArrayInputStream(body);
			return new jakarta.servlet.ServletInputStream() {
				public int read() {
					return in.read();
				}

				public int read(byte[] b, int off, int len) {
					return in.read(b, off, len);
				}

				public boolean isFinished() {
					return in.available() == 0;
				}

				public boolean isReady() {
					return true;
				}

				public void setReadListener(jakarta.servlet.ReadListener l) {
				}
			};
		}

		@Override
		public java.io.BufferedReader getReader() {
			return new java.io.BufferedReader(new java.io.InputStreamReader(getInputStream(), StandardCharsets.UTF_8));
		}

		@Override
		public int getContentLength() {
			return body.length;
		}

	}

}
