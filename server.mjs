import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { A2uiGenerator, CatalogConfig, readRendererCapabilities } from "@a2ui/agent";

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

// The Strata catalog is the source of truth for the agent. The model composes
// from the allow-list and the SDK (A2uiGenerator + parseResponse) rejects
// anything outside it, so the gate now lives server-side and is spec-complete.
const CATALOG_PATH = fileURLToPath(new URL("./catalog.json", import.meta.url));
const componentCatalog = CatalogConfig.fromPath(CATALOG_PATH);
const generator = new A2uiGenerator([componentCatalog]);

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

async function callDeepSeek(apiKey, systemPrompt, userMessage) {
  const res = await fetch("https://api.deepseek.com/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: "deepseek-chat",
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userMessage },
      ],
      // Direct JSON wraps the payload in <a2ui-json> tags, so we must NOT force
      // json_object here — parseResponse reads the tagged block(s).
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
      const body = JSON.parse(await readBody(req));
      const intent = String(body.intent ?? "");
      const capabilities = readRendererCapabilities(body, "1.0");
      if (!capabilities) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "a2uiRendererCapabilities missing from request" }));
        return;
      }
      const processor = generator.createProcessor(capabilities);
      const systemPrompt = `You compose declarative UI (A2UI v1.0) from a user request, using only the Strata catalog components.\n\n${processor.promptSnippet}`;
      const llmResponse = await callDeepSeek(apiKey, systemPrompt, intent);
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
