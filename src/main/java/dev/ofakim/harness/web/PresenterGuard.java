package dev.ofakim.harness.web;

import java.io.IOException;
import java.nio.file.Files;
import java.security.SecureRandom;
import java.util.HexFormat;

import dev.ofakim.harness.core.HarnessProperties;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * The app is public through cloudflared, and the model costs money. Requests that come
 * through the tunnel (they carry a Cf-Connecting-Ip header) need the presenter key for the
 * deck API and the MCP endpoint. The audience pages (/join, /p/..., /api/public/...) are open.
 */
@Component
public class PresenterGuard extends OncePerRequestFilter {

	private static final Logger log = LoggerFactory.getLogger(PresenterGuard.class);

	private final String key;

	private final dev.ofakim.harness.core.PublicUrl publicUrl;

	private final String username;

	private final String password;

	public PresenterGuard(HarnessProperties props, dev.ofakim.harness.core.PublicUrl publicUrl) throws IOException {
		this.publicUrl = publicUrl;
		String k = props.demoKey();
		if (k == null || k.isBlank()) {
			var file = props.ws("data", "demo-key.txt");
			if (Files.exists(file)) {
				k = Files.readString(file).strip();
			}
			else {
				byte[] b = new byte[9];
				new SecureRandom().nextBytes(b);
				k = HexFormat.of().formatHex(b);
				Files.createDirectories(file.getParent());
				Files.writeString(file, k);
			}
		}
		this.key = k;
		this.username = env("DEMO_USER", "presenter");
		var pwFile = props.ws("data", "demo-password.txt"); // not in git
		this.password = env("DEMO_PASSWORD", Files.exists(pwFile) ? Files.readString(pwFile).strip() : k);
		log.info("\n\n  Presenter deck: http://localhost:8090  ·  through the tunnel: user '{}', password from DEMO_PASSWORD, workspace/data/demo-password.txt, or the key {}\n", username, key);
	}

	@Override
	protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
			throws ServletException, IOException {
		String path = req.getRequestURI();
		boolean viaTunnel = req.getHeader("Cf-Connecting-Ip") != null || req.getHeader("Cf-Ray") != null;
		if (!viaTunnel) { // on this Mac: no login
			chain.doFilter(req, res);
			return;
		}
		if (req.getHeader("Host") != null) {
			publicUrl.learn("https://" + req.getHeader("Host"));
		}
		if (isPublic(path) || authorized(req, res)) {
			chain.doFilter(req, res);
			return;
		}
		if (path.startsWith("/api/") || path.startsWith("/mcp")) {
			res.sendError(401, "Presenter login required");
		}
		else { // the deck itself: the browser shows a username/password dialog
			res.setHeader("WWW-Authenticate", "Basic realm=\"Ofakim deck\", charset=\"UTF-8\"");
			res.sendError(401, "Presenter login required");
		}
	}

	/** What the audience needs: the join form, published pages, QR codes and their stylesheet. */
	static boolean isPublic(String path) {
		return path.equals("/join") || path.equals("/join.html") || path.startsWith("/p/")
				|| path.startsWith("/api/public/") || path.equals("/page.css") || path.equals("/favicon.ico");
	}

	private boolean authorized(HttpServletRequest req, HttpServletResponse res) {
		if (key.equals(presented(req))) {
			if (key.equals(req.getParameter("key"))) { // remember the ?key= link
				var c = new jakarta.servlet.http.Cookie("demo_key", key);
				c.setPath("/");
				c.setHttpOnly(true);
				c.setSecure(true);
				c.setMaxAge(30 * 24 * 3600);
				res.addCookie(c);
			}
			return true;
		}
		String auth = req.getHeader("Authorization");
		if (auth != null && auth.startsWith("Basic ")) {
			String decoded = new String(java.util.Base64.getDecoder().decode(auth.substring(6).strip()),
					java.nio.charset.StandardCharsets.UTF_8);
			int i = decoded.indexOf(':');
			return i > 0 && decoded.substring(0, i).equals(username) && decoded.substring(i + 1).equals(password);
		}
		return false;
	}

	private static String env(String name, String def) {
		String v = System.getenv(name);
		return v == null || v.isBlank() ? def : v;
	}

	private static String presented(HttpServletRequest req) {
		String h = req.getHeader("X-Demo-Key");
		if (h != null) {
			return h;
		}
		if (req.getCookies() != null) {
			for (var c : req.getCookies()) {
				if (c.getName().equals("demo_key")) {
					return c.getValue();
				}
			}
		}
		return req.getParameter("key");
	}

}
