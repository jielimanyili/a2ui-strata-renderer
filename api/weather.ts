// Vercel Function (production) — the deterministic weather composer.
// POST { location } (ZIP or "City, ST") → MCP get_weather (keyless open-meteo)
// → a spec-native A2UI v1.0 weather card. No LLM key required.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const CATALOG_ID = "https://jielimanyili.github.io/a2ui-strata-renderer/catalog.json";
const CORS_HEADERS = { "Access-Control-Allow-Origin": "*" };

const VALID_CONDITIONS = new Set([
  "Clear", "Mostly clear", "Partly cloudy", "Overcast", "Fog",
  "Drizzle", "Rain", "Snow", "Rain showers", "Thunderstorm",
]);

let mcpPromise: Promise<{ client: Client | null }> | null = null;
function getMcp(url: string) {
  if (!mcpPromise) {
    mcpPromise = (async () => {
      const client = new Client({ name: "a2ui-weather", version: "0.1.0" });
      await client.connect(new StreamableHTTPClientTransport(new URL(url)));
      return { client };
    })().catch((err) => {
      console.error("MCP connect failed:", err);
      return { client: null };
    });
  }
  return mcpPromise;
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    },
  });
}

function composeWeatherMessages(weather: any) {
  const surfaceId = `weather-${Date.now()}`;
  const round = (n: number) => Math.round(Number(n));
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

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const location = String(body.location ?? "").trim();
    if (!location) {
      return Response.json({ error: "location required" }, { status: 400, headers: CORS_HEADERS });
    }
    const mcpUrl = process.env.MCP_WEATHER_URL ?? new URL("/mcp", request.url).toString();
    const { client } = await getMcp(mcpUrl);
    if (!client) {
      return Response.json({ error: "weather tool unavailable (MCP server unreachable)" }, { status: 503, headers: CORS_HEADERS });
    }
    const result = await client.callTool({ name: "get_weather", arguments: { location } });
    const text = (result.content ?? [])
      .filter((b: any) => b.type === "text")
      .map((b: any) => b.text)
      .join("");
    if (result.isError) {
      return Response.json({ error: text || "Weather service error" }, { status: 502, headers: CORS_HEADERS });
    }
    let weather: any;
    try {
      weather = JSON.parse(text);
    } catch {
      return Response.json({ error: `Weather service error: ${text}` }, { status: 502, headers: CORS_HEADERS });
    }
    const messages = composeWeatherMessages(weather);
    return Response.json({ messages, weather }, { headers: CORS_HEADERS });
  } catch (err) {
    return Response.json(
      { error: `Weather lookup failed: ${err instanceof Error ? err.message : "unknown"}` },
      { status: 502, headers: CORS_HEADERS },
    );
  }
}