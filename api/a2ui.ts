// Vercel Function (production) — the server-side DeepSeek emitter.
// Mirrors server.mjs's POST /a2ui/emit. Reads DEEPSEEK_API_KEY from a Secret
// environment variable (server-side only; never reaches the client).

const CATALOG_PROMPT = [
  "You compose declarative UI (A2UI) from a user request.",
  "You may ONLY use these components:",
  "- Card (container), Column (container), Row (container)",
  "- CardTitle, CardDescription, Heading, Text (leaf: text)",
  "- Button (leaf: text, variant: primary|secondary|ghost)",
  "- Badge (leaf: text, variant: primary|default|outline|destructive)",
  "",
  'Respond with ONLY a JSON object of the form: { "events": [ ... ] },',
  "where each element is an A2UI stream event:",
  '{ "type": "surface_open" | "surface_update", "surfaceId": "demo", "root": "card", "nodes": [ ... ] }',
  'A node is { "id", "component", "props"?, "children"?, "events"? }.',
  'Leaf nodes: "props": { "text": "..." }.',
  'Container nodes: "children": ["child-id", ...].',
  'Buttons may include "events": [{ "on": "click", "action": "view_role" | "dismiss" }].',
  "Compose one small card answering the request. Output only JSON.",
].join("\n");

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
    return Response.json(
      { error: "DEEPSEEK_API_KEY not set (deterministic fallback only)" },
      { status: 503, headers: CORS_HEADERS },
    );
  }
  try {
    const { intent, errors } = await request.json();
    const content = await callDeepSeek(apiKey, intent, errors ?? []);
    const { events } = JSON.parse(content);
    return Response.json({ events }, { headers: CORS_HEADERS });
  } catch (err) {
    return Response.json(
      { error: `LLM emit failed: ${err instanceof Error ? err.message : "unknown"}` },
      { status: 502, headers: CORS_HEADERS },
    );
  }
}

async function callDeepSeek(apiKey: string, intent: string, errors: string[] = []) {
  const userMessages = errors.length
    ? [
        { role: "user", content: intent },
        {
          role: "user",
          content: `Your previous output was rejected by the validation gate for these reasons:\n${errors.join("\n")}\n\nRegenerate a valid output.`,
        },
      ]
    : [{ role: "user", content: intent }];
  const res = await fetch("https://api.deepseek.com/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: "deepseek-chat",
      messages: [{ role: "system", content: CATALOG_PROMPT }, ...userMessages],
      response_format: { type: "json_object" },
      temperature: 0.2,
    }),
  });
  if (!res.ok) throw new Error(`DeepSeek ${res.status}: ${await res.text()}`);
  const data = await res.json();
  return data.choices?.[0]?.message?.content ?? "";
}
