import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

// Minimal dependency-free server: serves the built app (dist/) plus a live
// A2UI/SSE endpoint. Run `npm run build && npm start`, then open :3001.
// `npm run dev` (Vite) proxies `/a2ui/*` here so Live mode works in dev too.

const DIST = fileURLToPath(new URL("./dist", import.meta.url));
const EVENTS_PATH = fileURLToPath(new URL("./src/a2ui/events.json", import.meta.url));
const PORT = process.env.PORT || 3001;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json",
};

const now = () => new Date().toISOString();

// The catalog "is the prompt" — a compact description of the allow-list that
// grounds the LLM's output. The authoritative gate is validate.ts (client).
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

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

async function callDeepSeek(apiKey, intent, errors = []) {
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

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host}`);

  // Live A2UI stream — replays the shared event payload over SSE.
  if (url.pathname === "/a2ui/stream") {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "Access-Control-Allow-Origin": "*",
    });
    res.write(": connected\n\n");

    const events = JSON.parse(await readFile(EVENTS_PATH, "utf8"));
    let i = 0;
    const timer = setInterval(() => {
      if (i >= events.length) {
        clearInterval(timer);
        res.write("event: done\ndata: {}\n\n");
        res.end();
        return;
      }
      res.write(`data: ${JSON.stringify({ ...events[i++], timestamp: now() })}\n\n`);
    }, 500);

    req.on("close", () => clearInterval(timer));
    return;
  }

  // LLM emit — POST a free-text intent, return A2UI events composed by DeepSeek.
  if (url.pathname === "/api/a2ui" && req.method === "POST") {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    const apiKey = process.env.DEEPSEEK_API_KEY;
    if (!apiKey) {
      res.writeHead(503, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "DEEPSEEK_API_KEY not set (deterministic fallback only)" }));
      return;
    }
    try {
      const { intent, errors } = JSON.parse(await readBody(req));
      const content = await callDeepSeek(apiKey, intent, errors ?? []);
      const { events } = JSON.parse(content);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ events }));
    } catch (err) {
      res.writeHead(502, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: `LLM emit failed: ${err.message}` }));
    }
    return;
  }

  // CORS preflight for the LLM emit endpoint.
  if (url.pathname === "/api/a2ui" && req.method === "OPTIONS") {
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
