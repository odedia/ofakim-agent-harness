package dev.ofakim.harness.tools;

import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import tools.jackson.databind.JsonNode;

import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

/**
 * Plain Java methods. @Tool turns each one into a tool the model can ask for: a name, a
 * description and a JSON schema of the parameters. The model never runs them, the harness does.
 */
@Component
public class LocalTools {

	private static final ZoneId ISRAEL = ZoneId.of("Asia/Jerusalem");

	private final RestClient http = RestClient.create();

	@Tool(name = "get_current_time", description = "Current date, time and day of week in Israel")
	public String currentTime() {
		var now = ZonedDateTime.now(ISRAEL);
		return now.format(DateTimeFormatter.ofPattern("EEEE, yyyy-MM-dd HH:mm", Locale.ENGLISH)) + " (Asia/Jerusalem)";
	}

	@Tool(name = "get_weather", description = "Weather forecast for a city for the next days (max 16): daily max/min temperature, rain chance")
	public Map<String, Object> weather(@ToolParam(description = "City name, Hebrew or English, e.g. אופקים") String city,
			@ToolParam(description = "How many days ahead, 1-16", required = false) Integer days) {
		int d = days == null ? 7 : Math.max(1, Math.min(16, days));
		JsonNode geo = http.get()
			.uri("https://geocoding-api.open-meteo.com/v1/search?count=1&language=he&name={c}", city)
			.retrieve()
			.body(JsonNode.class);
		if (geo == null || !geo.has("results") || geo.get("results").isEmpty()) {
			return Map.of("error", "Unknown city: " + city);
		}
		JsonNode place = geo.get("results").get(0);
		JsonNode f = http.get()
			.uri("https://api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}&timezone={tz}"
					+ "&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days={d}",
					place.get("latitude").asDouble(), place.get("longitude").asDouble(), "Asia/Jerusalem", d)
			.retrieve()
			.body(JsonNode.class);
		List<Map<String, Object>> daily = new ArrayList<>();
		JsonNode dd = f.get("daily");
		for (int i = 0; i < dd.get("time").size(); i++) {
			var day = new LinkedHashMap<String, Object>();
			day.put("date", dd.get("time").get(i).asString());
			day.put("max_c", dd.get("temperature_2m_max").get(i).asDouble());
			day.put("min_c", dd.get("temperature_2m_min").get(i).asDouble());
			day.put("rain_chance_pct", dd.get("precipitation_probability_max").get(i).asInt());
			daily.add(day);
		}
		return Map.of("city", place.get("name").asString(), "forecast", daily);
	}

	@Tool(name = "get_jewish_holidays", description = "Jewish and Israeli holidays, fasts and observances (Israel calendar) between two dates")
	public List<Map<String, String>> holidays(@ToolParam(description = "Start date yyyy-MM-dd") String from,
			@ToolParam(description = "End date yyyy-MM-dd (max one year after start)") String to) {
		LocalDate start = LocalDate.parse(from);
		LocalDate end = LocalDate.parse(to);
		if (end.isAfter(start.plusYears(1))) {
			end = start.plusYears(1);
		}
		JsonNode res = http.get()
			.uri("https://www.hebcal.com/hebcal?v=1&cfg=json&i=on&maj=on&min=on&mod=on&nx=on&ss=on&lg=he&start={s}&end={e}",
					start, end)
			.retrieve()
			.body(JsonNode.class);
		List<Map<String, String>> out = new ArrayList<>();
		for (JsonNode item : res.get("items")) {
			out.add(Map.of("date", item.get("date").asString().substring(0, 10), "name", item.get("title").asString(),
					"category", item.path("category").asString("")));
		}
		return out;
	}

}
