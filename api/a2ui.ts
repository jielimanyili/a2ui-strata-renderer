// Vercel Function (production) — the server-side A2UI v1.0 agent.
// Mirrors server.mjs. Uses @a2ui/agent + DeepSeek. Reads DEEPSEEK_API_KEY from
// a Secret environment variable (server-side only; never reaches the client).
//
// The catalog is imported as JSON (not read from disk) because a Vercel
// Function has no stable filesystem path for it.

import { A2uiGenerator, Catalog, CatalogConfig, readRendererCapabilities } from "@a2ui/agent";
import catalogDoc from "../catalog.json" with { type: "json" };

const componentCatalog = new CatalogConfig(Catalog.fromJson(catalogDoc));
const generator = new A2uiGenerator([componentCatalog]);

const CORS_HEADERS = { "Access-Control-Allow-Origin": "*" };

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
    const systemPrompt = `You compose declarative UI (A2UI v1.0) from a user request, using only the Strata catalog components.\n\n${processor.promptSnippet}`;
    const llmResponse = await callDeepSeek(apiKey, systemPrompt, intent);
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

async function callDeepSeek(apiKey: string, systemPrompt: string, userMessage: string) {
  const res = await fetch("https://api.deepseek.com/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: "deepseek-chat",
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userMessage },
      ],
      // Direct JSON wraps the payload in <a2ui-json> tags, so no json_object mode.
      temperature: 0.2,
    }),
  });
  if (!res.ok) throw new Error(`DeepSeek ${res.status}: ${await res.text()}`);
  const data = await res.json();
  return data.choices?.[0]?.message?.content ?? "";
}
