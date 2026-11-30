# A2UI → Strata Renderer

A **weather-first** agent-driven UI demo of the full A2UI **v1.0** loop using the **official Google
A2UI SDK**: an agent fetches **live weather** from an **MCP tool** (open-meteo), then composes a
declarative A2UI payload ("UI as data, not executable code") against the **Strata JSON-Schema
catalog** — rendered into an iPhone-Weather-style card by `@a2ui/react` + `MessageProcessor`.

- **Card-only, dark-mode UI** — one weather card centered on a dark canvas, with a **landmark photo
  of the location** (Wikipedia lead image) behind the content and the condition gradient as fallback.
- **Change location, in the card** — a button driven by an A2UI **round-trip action** opens a small
  modal (ZIP or "City, ST"; default **45458**), then the card re-composes from real MCP data. No LLM
  key required.
- **"How this works"** — a corner chip folds out the raw A2UI v1.0 payload, so the "UI as data" story
  is one click away without cluttering the card.

*(The free-form `@a2ui/agent` + DeepSeek path still exists server-side at `/api/a2ui`, but the UI is
weather-first.)*

Built to close the "agent-driven UI (A2UI / A2A)" gap — the idea that "interfaces are increasingly
composed by AI agents in real time" rather than hand-built screen by screen.

**Live:** https://a2ui-strata-renderer.vercel.app · **Repo:** https://github.com/jielimanyili/a2ui-strata-renderer

![Demo — an agent composes a weather card from live MCP data (Dayton → New York)](assets/a2ui-demo.gif)

## Architecture

The agent, the catalog and the renderer are all **spec-native** (no hand-rolled v0.8 model). See
[ADR-005](docs/adr/adr-005-a2ui-v1-sdk-integration.md).

```mermaid
flowchart TD
    A["Location (ZIP or City, ST)<br/>default 45458"] --> B["/api/weather<br/>deterministic composer"]
    B --> C[("MCP get_weather<br/>open-meteo + Wikipedia landmark<br/>keyless")]
    C --> D["A2UI v1.0 messages<br/>createSurface · WeatherCard + Metric"]
    D --> E{"MessageProcessor<br/>spec-native validation gate"}
    E -- reject --> X["A2uiError — invalid output blocked"]
    E -- ok --> F["Client (App.tsx)<br/>MessageProcessor + A2uiSurface"]
    F --> G["Weather card<br/>landmark image · dark mode"]
    G -- "change_location (round-trip)" --> A
    F -. "How this works" .-> Y["Drawer<br/>raw A2UI v1.0 payload"]
```

## What it shows

- **Live weather, composed** — the default 45458 loads real weather (open-meteo via MCP) into an
  iPhone-Weather-style card: a **landmark photo of the location** (Wikipedia lead image) under a dark
  scrim, large temperature, condition glyph + label, H/L, and a 2×2 metric grid on translucent tiles.
  Falls back to the condition gradient when there's no image. No LLM key needed.
- **Change location, round-trip** — the card's button carries an A2UI `action.event.name =
  "change_location"`; the `MessageProcessor` action handler opens the modal and the card re-composes
  from fresh MCP data.
- **UI as data, one click away** — the "How this works" chip folds out the raw A2UI v1.0 messages
  (JSON) that produced the card. No executable code crosses the boundary.
- **A JSON-Schema catalog allow-list** — Strata is declared once as a v1.0 catalog (`catalog.json`:
  `components` + `functions`), mirrored in code by `src/a2ui/v1/strataCatalog.tsx` (Zod + React).
  The agent can only compose from that list — including `WeatherCard` and `Metric`.
- **Spec-native validation** — `MessageProcessor` validates every message against the catalog before
  render; the free-form LLM path additionally runs `@a2ui/agent`'s `parseResponse` server-side.
- **Capabilities negotiation** — the client asks `MessageProcessor` for its capabilities
  (`supportedCatalogIds`), sends them to the agent, and the agent resolves the Strata catalog from them.
- **Two composition paths** — a deterministic `/api/weather` composer (reliable, keyless) is the UI's
  primary; a free-text `@a2ui/agent` + DeepSeek path (`/api/a2ui`) remains available server-side.

## Run

```bash
npm install
npm run dev        # Vite dev server → http://localhost:5175 (proxies /api to :3001)
```

**Full local loop (weather + LLM):**

```bash
# 1. (optional) put your key in the gitignored .env — only needed for the free-form LLM path (/api/a2ui)
echo 'DEEPSEEK_API_KEY=sk-...' > .env

# 2. build + start the Node server (serves dist/ + /api/weather + /api/a2ui on :3001)
npm run build
npm start          # loads .env via --env-file-if-exists
```

Open **http://localhost:3001** → the default **45458** weather card loads automatically (no key).
Click **Change location** for another ZIP or "City, ST"; click **How this works** for the raw payload.

## Deploy

```bash
npx vercel          # one-time login, then follow the prompts (auto-detects Vite)
```

`vercel.json` sets the build command + SPA rewrite. The deterministic weather composer runs in
`api/weather.ts` (keyless), the MCP weather server in `api/mcp.ts`, and the free-form LLM path in
`api/a2ui.ts` (reads `DEEPSEEK_API_KEY` from a Secret).

## Stack

- Vite 5 + React 19 + TypeScript
- `@a2ui/agent` + `@a2ui/web_core` + `@a2ui/react` (the official A2UI v1.0 SDK)
- `@jieli/strata-ui` (Strata design system) — the component catalog
- `zod` — catalog prop schemas

## How it maps to an agent-driven-UI role

| Requirement | Where it shows up here |
|---|---|
| Lead adoption of Google's A2UI | `catalog.json` (v1.0 JSON-Schema catalog) + `@a2ui/react` renderer |
| Agent-side emission | `server.mjs` / `api/a2ui.ts` — `@a2ui/agent` + DeepSeek |
| Validation / trust boundary | `@a2ui/agent` `parseResponse` + `MessageProcessor` (spec-native) |
| Renderer strategy / component catalog | `src/a2ui/v1/strataCatalog.tsx` — Zod APIs + React impls |
| Round-trip model | the card's Change location button → `action.event.name` → `MessageProcessor` action handler |
| "UI as data, not executable code" | JSON payload is pure data; the renderer is the only code path |
| AI-native SDLC | built with Claude Code; ADRs + review gates in `docs/` |
| Design system as single catalog | renders through `@jieli/strata-ui` (Strata) |

See `docs/ARCHITECTURE.md` for structure/tradeoffs and `docs/adr/` for the decisions.
