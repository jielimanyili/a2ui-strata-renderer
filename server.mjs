import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { A2uiGenerator, CatalogConfig, readRendererCapabilities } from "@a2ui/agent";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

// Minimal dependency-free server: serves the built app (dist/) and the A2UI
// agent endpoint (/api/a2ui). Run `npm run build && npm start`, then open :3001.
// `npm run dev` (Vite) proxies `/api` here so the agent works in dev too.

const DIST = fileURLToPath(new URL("./dist", import.meta.url));
const PORT = process.env.PORT || 3001;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json",
};

// The Strata catalog is the source of truth for the agent. The model composes
// from the allow-list and the SDK (A2uiGenerator + parseResponse) rejects
// anything outside it, so the gate now lives server-side and is spec-complete.
const CATALOG_PATH = fileURLToPath(new URL("./catalog.json", import.meta.url));
const componentCatalog = CatalogConfig.fromPath(CATALOG_PATH);
const generator = new A2uiGenerator([componentCatalog]);

// MCP foundation — connect to the Strata weather server (stdio subprocess) and
// expose its tools to the model. Swap the transport/URL later to point at any
// other MCP server (hosted weather, search, …) without changing the client code.
const WEATHER_SERVER = fileURLToPath(new URL("./mcp/weather-server.mjs", import.meta.url));
const mcpClient = new Client({ name: "a2ui-agent", version: "0.1.0" });
if (process.env.MCP_WEATHER_URL) {
  // Streamable HTTP — a hosted/remote MCP server (or the local `--http` mode).
  await mcpClient.connect(new StreamableHTTPClientTransport(new URL(process.env.MCP_WEATHER_URL)));
} else {
  // stdio — launch the weather server as a local subprocess (the default).
  await mcpClient.connect(new StdioClientTransport({ command: "node", args: [WEATHER_SERVER] }));
}
const mcpTools = (await mcpClient.listTools()).tools;

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

async function callDeepSeek(apiKey, messages, tools = []) {
  const res = await fetch("https://api.deepseek.com/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: "deepseek-chat",
      messages,
      ...(tools.length ? { tools } : {}),
      // Direct JSON wraps the payload in <a2ui-json> tags, so we must NOT force
      // json_object here — parseResponse reads the tagged block(s).
      temperature: 0.2,
    }),
  });
  if (!res.ok) throw new Error(`DeepSeek ${res.status}: ${await res.text()}`);
  return res.json();
}

// Map MCP tools (name/description/inputSchema) to DeepSeek's OpenAI-compatible
// function-calling format.
function toDeepSeekTools(mcpTools) {
  return mcpTools.map((t) => ({
    type: "function",
    function: { name: t.name, description: t.description ?? "", parameters: t.inputSchema ?? {} },
  }));
}

// Tool-use loop: let the model call MCP tools until it produces the final A2UI.
async function runAgent(apiKey, systemPrompt, userMessage) {
  const messages = [
    { role: "system", content: systemPrompt },
    { role: "user", content: userMessage },
  ];
  const tools = toDeepSeekTools(mcpTools);

  for (let step = 0; step < 6; step++) {
    const data = await callDeepSeek(apiKey, messages, tools);
    const msg = data.choices?.[0]?.message;
    if (!msg) throw new Error("empty DeepSeek response");

    if (msg.tool_calls?.length) {
      messages.push({ role: "assistant", content: msg.content ?? null, tool_calls: msg.tool_calls });
      for (const call of msg.tool_calls) {
        const args = JSON.parse(call.function.arguments || "{}");
        const result = await mcpClient.callTool({ name: call.function.name, arguments: args });
        const text = (result.content ?? [])
          .filter((b) => b.type === "text")
          .map((b) => b.text)
          .join("\n");
        messages.push({ role: "tool", tool_call_id: call.id, content: text });
      }
      continue;
    }
    return msg.content ?? "";
  }
  throw new Error("tool loop exceeded max iterations");
}

// Deterministic weather composer — maps live MCP weather data to a rich
// iPhone-Weather-style A2UI v1.0 card. Keyless (open-meteo), so the default
// location always renders real data with a pixel-perfect layout.
const CATALOG_ID = "https://jielimanyili.github.io/a2ui-strata-renderer/catalog.json";
const VALID_CONDITIONS = new Set([
  "Clear", "Mostly clear", "Partly cloudy", "Overcast", "Fog",
  "Drizzle", "Rain", "Snow", "Rain showers", "Thunderstorm",
]);

function composeWeatherMessages(weather) {
  const surfaceId = `weather-${Date.now()}`;
  const round = (n) => Math.round(Number(n));
  const temp = round(weather.temperatureF);
  const feels = round(weather.feelsLikeF);
  const hi = round(weather.highF);
  const lo = round(weather.lowF);
  const condition = VALID_CONDITIONS.has(weather.condition) ? weather.condition : "Partly cloudy";
  const city = weather.name
    ? `${weather.name}${weather.admin1 ? `, ${weather.admin1}` : ""}`
    : String(weather.location ?? "Unknown location");

  const dataModel = {
    location: city,
    temperature: `${temp}°`,
    hilo: `H:${hi}° L:${lo}°`,
    feelsLike: `${feels}°`,
    humidity: `${round(weather.humidityPct)}%`,
    wind: `${round(weather.windMph)} mph`,
    precipitation: `${Number(weather.precipitationIn).toFixed(1)} in`,
    ...(weather.landmarkImage ? { image: weather.landmarkImage } : {}),
  };

  const components = [
    { id: "root", component: "WeatherCard", condition, location: { "@path": "/location" }, temperature: { "@path": "/temperature" }, hilo: { "@path": "/hilo" }, child: "grid", action: { event: { name: "change_location" } }, ...(weather.landmarkImage ? { image: { "@path": "/image" } } : {}) },
    { id: "grid", component: "Column", children: ["row1", "row2"] },
    { id: "row1", component: "Row", children: ["feelsLike", "humidity"] },
    { id: "feelsLike", component: "Metric", icon: "feelsLike", label: "Feels like", value: { "@path": "/feelsLike" } },
    { id: "humidity", component: "Metric", icon: "humidity", label: "Humidity", value: { "@path": "/humidity" } },
    { id: "row2", component: "Row", children: ["wind", "precipitation"] },
    { id: "wind", component: "Metric", icon: "wind", label: "Wind", value: { "@path": "/wind" } },
    { id: "precipitation", component: "Metric", icon: "precipitation", label: "Precipitation", value: { "@path": "/precipitation" } },
  ];

  return [{ version: "1.0", createSurface: { surfaceId, catalogId: CATALOG_ID, components, dataModel } }];
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host}`);

  // Weather — POST a location (ZIP or "City, ST"), return a deterministic
  // spec-native A2UI v1.0 weather card composed from live MCP data (no LLM key).
  if (url.pathname === "/api/weather" && req.method === "POST") {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    try {
      const body = JSON.parse(await readBody(req));
      const location = String(body.location ?? "").trim();
      if (!location) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "location required" }));
        return;
      }
      const result = await mcpClient.callTool({ name: "get_weather", arguments: { location } });
      const text = (result.content ?? [])
        .filter((b) => b.type === "text")
        .map((b) => b.text)
        .join("");
      if (result.isError) {
        res.writeHead(502, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: text || "Weather service error" }));
        return;
      }
      let weather;
      try {
        weather = JSON.parse(text);
      } catch {
        res.writeHead(502, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: `Weather service error: ${text}` }));
        return;
      }
      const messages = composeWeatherMessages(weather);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ messages, weather }));
    } catch (err) {
      res.writeHead(502, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: `Weather lookup failed: ${err.message}` }));
    }
    return;
  }

  // LLM emit — POST a free-text intent, return validated A2UI v1.0 messages.
  if (url.pathname === "/api/a2ui" && req.method === "POST") {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    const apiKey = process.env.DEEPSEEK_API_KEY;
    if (!apiKey) {
      res.writeHead(503, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "DEEPSEEK_API_KEY not set" }));
      return;
    }
    try {
      const body = JSON.parse(await readBody(req));
      const intent = String(body.intent ?? "");
      const capabilities = readRendererCapabilities(body, "1.0");
      if (!capabilities) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "a2uiRendererCapabilities missing from request" }));
        return;
      }
      const processor = generator.createProcessor(capabilities);
      const systemPrompt = `You compose declarative UI (A2UI v1.0) from a user request, using only the Strata catalog components. When the user asks for real-time or external data (e.g. weather), call get_weather(location) first, then compose a rich WeatherCard from the tool's facts: condition from the tool's condition field, location as City, State, temperature rounded (e.g. 72°), hilo as H:hi° L:lo°, and a child Column of two Rows of two Metric tiles each (Feels like, Humidity, Wind, Precipitation) with the tool's real values. Never invent values.\n\n${processor.promptSnippet}`;
      const llmResponse = await runAgent(apiKey, systemPrompt, intent);
      const messages = [];
      for (const part of processor.parseResponse(llmResponse)) {
        if (part.type === "a2ui") messages.push(...part.a2ui);
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ messages }));
    } catch (err) {
      res.writeHead(502, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: `LLM emit failed: ${err.message}` }));
    }
    return;
  }

  // CORS preflight for the API endpoints.
  if (req.method === "OPTIONS" && (url.pathname === "/api/a2ui" || url.pathname === "/api/weather")) {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    });
    res.end();
    return;
  }

  // Static files (SPA fallback to index.html).
  const pathname = url.pathname === "/" ? "/index.html" : url.pathname;
  const filePath = normalize(join(DIST, pathname));
  if (!filePath.startsWith(DIST)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }
  try {
    const body = await readFile(filePath);
    res.writeHead(200, { "Content-Type": MIME[extname(filePath)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    try {
      const index = await readFile(join(DIST, "index.html"));
      res.writeHead(200, { "Content-Type": MIME[".html"] });
      res.end(index);
    } catch {
      res.writeHead(404);
      res.end("Not found");
    }
  }
});

server.listen(PORT, () => {
  console.log(`a2ui-strata-renderer: http://localhost:${PORT}`);
});
