package dev.ofakim.harness.web;

import java.util.Map;

import dev.ofakim.harness.community.Telegram;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Presenter only: Telegram status and the rehearsal / live switch. */
@RestController
public class TelegramController {

	private final Telegram telegram;

	public TelegramController(Telegram telegram) {
		this.telegram = telegram;
	}

	@GetMapping("/api/telegram")
	public Map<String, Object> status() {
		return telegram.status();
	}

	@PostMapping("/api/telegram/mode")
	public Map<String, Object> mode(@RequestParam boolean live) throws Exception {
		telegram.setLive(live);
		return telegram.status();
	}

}
