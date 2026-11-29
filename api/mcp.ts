// Vercel Function — the Strata weather MCP server, served over Streamable HTTP.
// Reached at https://<site>/mcp. Stateless: a fresh server + transport per request
// (the SDK forbids reusing either across requests in stateless mode).
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";

const WMO: Record<number, string> = {
  0: "Clear", 1: "Mostly clear", 2: "Partly cloudy", 3: "Overcast",
  45: "Fog", 48: "Fog", 51: "Drizzle", 53: "Drizzle", 55: "Drizzle",
  61: "Rain", 63: "Rain", 65: "Rain", 71: "Snow", 73: "Snow", 75: "Snow",
  80: "Rain showers", 81: "Rain showers", 82: "Rain showers",
  95: "Thunderstorm", 96: "Thunderstorm", 99: "Thunderstorm",
};

// Retry transient 5xx/429 from open-meteo (the free API occasionally 503s).
async function fetchOk(url: string, attempts = 3): Promise<Response> {
  let last: Response | null = null;
  for (let i = 0; i < attempts; i++) {
    last = await fetch(url);
    if (last.ok) return last;
    if (last.status < 500 && last.status !== 429) return last; // non-retryable
    await new Promise((r) => setTimeout(r, 500 * (i + 1)));
  }
  return last!;
}

// Best-effort landmark image for the location, from Wikipedia's lead image
// (keyless; non-fatal — returns null if unavailable).
async function wikipediaImage(name: string, admin1: string): Promise<string | null> {
  const candidates = admin1 ? [`${name}, ${admin1}`, name] : [name];
  for (const title of candidates) {
    const api =
      `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(title)}` +
      `&prop=pageimages&piprop=thumbnail&pithumbsize=1000&format=json&redirects=1`;
    const res = await fetch(api, { headers: { "User-Agent": "a2ui-strata-renderer/0.1 (portfolio demo)" } });
    if (!res.ok) continue;
    const data = (await res.json()) as { query?: { pages?: Record<string, { thumbnail?: { source?: string } }> } };
    const first = Object.values(data?.query?.pages ?? {})[0];
    if (first?.thumbnail?.source) return first.thumbnail.source;
  }
  return null;
}

async function geocode(zip: string) {
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(zip)}&count=1&language=en&format=json`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`geocoding failed: ${res.status}`);
  const data = (await res.json()) as {
    results?: Array<{ latitude: number; longitude: number; name: string; admin1?: string }>;
  };
  const r = data.results?.[0];
  return r ? { lat: r.latitude, lon: r.longitude, name: r.name, admin1: r.admin1 ?? "" } : null;
}

function buildServer() {
  const server = new McpServer({ name: "strata-weather", version: "0.1.0" });
  server.registerTool(
    "get_weather",
    {
      description:
        "Get the current weather and today's high/low for a US location (ZIP code or 'City, State'). Returns real data from a live weather API (no fabrication).",
      inputSchema: { location: z.string().describe("US ZIP code (e.g. 45458) or 'City, ST' (e.g. 'Dayton, OH').") },
    },
    async ({ location }) => {
      try {
        const loc = await geocode(location);
        if (!loc) {
          return { isError: true, content: [{ type: "text", text: `No location found for "${location}".` }] };
        }
        const url =
          `https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}` +
          `&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m,precipitation` +
          `&daily=temperature_2m_max,temperature_2m_min&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=auto&forecast_days=1`;
        const res = await fetchOk(url);
        if (!res.ok) {
          return { isError: true, content: [{ type: "text", text: `Weather lookup failed: ${res.status}` }] };
        }
        const d = (await res.json()) as {
          current: Record<string, number>;
          daily: { temperature_2m_max: number[]; temperature_2m_min: number[] };
        };
        const c = d.current;
        let landmarkImage: string | null = null;
        try {
          landmarkImage = await wikipediaImage(loc.name, loc.admin1 ?? "");
        } catch {
          landmarkImage = null;
        }
        const summary = {
          query: location,
          landmarkImage,
          location: `${location} (${loc.name}, ${loc.admin1})`,
          name: loc.name,
          admin1: loc.admin1 ?? "",
          condition: WMO[c.weather_code] ?? `code ${c.weather_code}`,
          temperatureF: c.temperature_2m,
          feelsLikeF: c.apparent_temperature,
          humidityPct: c.relative_humidity_2m,
          windMph: c.wind_speed_10m,
          precipitationIn: c.precipitation,
          highF: d.daily.temperature_2m_max[0],
          lowF: d.daily.temperature_2m_min[0],
        };
        return { content: [{ type: "text", text: JSON.stringify(summary) }] };
      } catch (err) {
        return {
          isError: true,
          content: [{ type: "text", text: `Weather tool error: ${err instanceof Error ? err.message : "unknown"}` }],
        };
      }
    },
  );
  return server;
}

async function handle(request: Request): Promise<Response> {
  const server = buildServer();
  const transport = new WebStandardStreamableHTTPServerTransport();
  await server.connect(transport);
  return transport.handleRequest(request);
}

// Named method exports (Vercel Node runtime requires these — `export default`
// uses the (req, res) signature and ignores a returned Response).
export async function GET(request: Request) {
  return handle(request);
}
export async function POST(request: Request) {
  return handle(request);
}
export async function DELETE(request: Request) {
  return handle(request);
}
