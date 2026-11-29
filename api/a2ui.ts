// Vercel Function (production) — the server-side A2UI v1.0 agent.
// Uses @a2ui/agent + DeepSeek, with an MCP tool-use loop so the model can fetch
// real data (weather) from the /mcp endpoint before composing the UI.
// Reads DEEPSEEK_API_KEY (and optional MCP_WEATHER_URL) from environment.
//
// The catalog is imported as JSON (not read from disk) because a Vercel
// Function has no stable filesystem path for it.

import { A2uiGenerator, Catalog, CatalogConfig, readRendererCapabilities } from "@a2ui/agent";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import catalogDoc from "../catalog.json" with { type: "json" };

const componentCatalog = new CatalogConfig(Catalog.fromJson(catalogDoc));
const generator = new A2uiGenerator([componentCatalog]);

const CORS_HEADERS = { "Access-Control-Allow-Origin": "*" };

// Lazy, cached MCP client (connects to the /mcp endpoint on first use).
let mcpPromise: Promise<{ client: Client | null; tools: unknown[] }> | null = null;
function getMcp(url: string) {
  if (!mcpPromise) {
    mcpPromise = (async () => {
      const client = new Client({ name: "a2ui-agent", version: "0.1.0" });
      await client.connect(new StreamableHTTPClientTransport(new URL(url)));
      const tools = (await client.listTools()).tools;
      return { client, tools };
    })().catch((err) => {
      console.error("MCP connect failed:", err);
      return { client: null, tools: [] };
    });
  }
  return mcpPromise;
}

// Answer the browser's CORS preflight (OPTIONS) so the POST can proceed.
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

export async function POST(request: Request) {
  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) {
    return Response.json({ error: "DEEPSEEK_API_KEY not set" }, { status: 503, headers: CORS_HEADERS });
  }
  try {
    const body = await request.json();
    const intent = String(body.intent ?? "");
    const capabilities = readRendererCapabilities(body, "1.0");
    if (!capabilities) {
      return Response.json(
        { error: "a2uiRendererCapabilities missing from request" },
        { status: 400, headers: CORS_HEADERS },
      );
    }
    const processor = generator.createProcessor(capabilities);
    const systemPrompt = `You compose declarative UI (A2UI v1.0) from a user request, using only the Strata catalog components. When the user asks for real-time or external data (e.g. weather), call get_weather(location) first, then compose a rich WeatherCard from the tool's facts: condition from the tool's condition field, location as City, State, temperature rounded (e.g. 72°), hilo as H:hi° L:lo°, and a child Column of two Rows of two Metric tiles each (Feels like, Humidity, Wind, Precipitation) with the tool's real values. Never invent values.\n\n${processor.promptSnippet}`;
    // Self-derive the MCP URL from the request host (same deployment), with an
    // optional explicit override for a remote/hosted MCP server.
    const mcpUrl = process.env.MCP_WEATHER_URL ?? new URL("/mcp", request.url).toString();
    const llmResponse = await runAgent(apiKey, systemPrompt, intent, mcpUrl);
    const messages: unknown[] = [];
    for (const part of processor.parseResponse(llmResponse)) {
      if (part.type === "a2ui") messages.push(...part.a2ui);
    }
    return Response.json({ messages }, { headers: CORS_HEADERS });
  } catch (err) {
    return Response.json(
      { error: `LLM emit failed: ${err instanceof Error ? err.message : "unknown"}` },
      { status: 502, headers: CORS_HEADERS },
    );
  }
}

async function callDeepSeek(apiKey: string, messages: unknown[], tools: unknown[] = []) {
  const res = await fetch("https://api.deepseek.com/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: "deepseek-chat",
      messages,
      ...(tools.length ? { tools } : {}),
      // Direct JSON wraps the payload in <a2ui-json> tags, so no json_object mode.
      temperature: 0.2,
    }),
  });
  if (!res.ok) throw new Error(`DeepSeek ${res.status}: ${await res.text()}`);
  return res.json();
}

function toDeepSeekTools(mcpTools: any[]) {
  return mcpTools.map((t) => ({
    type: "function",
    function: { name: t.name, description: t.description ?? "", parameters: t.inputSchema ?? {} },
  }));
}

async function runAgent(apiKey: string, systemPrompt: string, userMessage: string, mcpUrl: string): Promise<string> {
  const messages: any[] = [
    { role: "system", content: systemPrompt },
    { role: "user", content: userMessage },
  ];
  const { client, tools } = await getMcp(mcpUrl);
  const deepseekTools = toDeepSeekTools(tools);

  for (let step = 0; step < 6; step++) {
    const data = await callDeepSeek(apiKey, messages, deepseekTools);
    const msg = data.choices?.[0]?.message;
    if (!msg) throw new Error("empty DeepSeek response");

    if (msg.tool_calls?.length && client) {
      messages.push({ role: "assistant", content: msg.content ?? null, tool_calls: msg.tool_calls });
      for (const call of msg.tool_calls) {
        const args = JSON.parse(call.function.arguments || "{}");
        const result = await client.callTool({ name: call.function.name, arguments: args });
        const text = (result.content ?? [])
          .filter((b: any) => b.type === "text")
          .map((b: any) => b.text)
          .join("\n");
        messages.push({ role: "tool", tool_call_id: call.id, content: text });
      }
      continue;
    }
    return msg.content ?? "";
  }
  throw new Error("tool loop exceeded max iterations");
}
