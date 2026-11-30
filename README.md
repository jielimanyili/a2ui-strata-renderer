# A2UI → Strata Renderer

A **weather-first** agent-driven UI demo of the full A2UI **v1.0** loop using the **official Google
A2UI SDK**: an agent fetches **live weather** from an **MCP tool** (open-meteo), then composes a
declarative A2UI payload ("UI as data, not executable code") against the **Strata JSON-Schema
catalog** — rendered into an iPhone-Weather-style card by `@a2ui/react` + `MessageProcessor`.

- **Weather mode (primary):** type a ZIP code or "City, ST" (default **45458**) and a deterministic,
  spec-native composer builds a rich card — condition-driven gradient, large temperature, condition
  glyph, H/L, and a 2×2 metric grid (Feels like / Humidity / Wind / Precipitation) — from **real
  MCP data**. No LLM key required.
- **Free-form mode:** describe any interface and a **DeepSeek** model (`@a2ui/agent`) composes it
  from the same catalog.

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
    B --> C[("MCP get_weather<br/>open-meteo · keyless")]
    C --> D["A2UI v1.0 messages<br/>createSurface · WeatherCard + Metric"]
    D --> E{"MessageProcessor<br/>spec-native validation gate"}
    E -- reject --> X["A2uiError — invalid output blocked"]
    E -- ok --> F["Client (App.tsx)<br/>MessageProcessor + A2uiSurface"]
    F --> G["iPhone-style weather card"]
    H["Free-text intent<br/>(Free-form mode)"] --> I["/api/a2ui<br/>@a2ui/agent + DeepSeek"]
    I <--> J[("DeepSeek API")]
    I --> D
```

## What it shows

- **Live weather, composed** — the default 45458 loads real weather (open-meteo via MCP) into an
  iPhone-Weather-style card: condition-driven gradient, large temperature, condition glyph, H/L, and
  a 2×2 metric grid on translucent tiles. No LLM key needed.
- **UI as data** — the left panel shows the raw A2UI v1.0 messages (JSON); the right panel shows
  the rendered UI. No executable code crosses the boundary.
- **A JSON-Schema catalog allow-list** — Strata is declared once as a v1.0 catalog (`catalog.json`:
  `components` + `functions`), mirrored in code by `src/a2ui/v1/strataCatalog.tsx` (Zod + React).
  The agent can only compose from that list — including the new `WeatherCard` and `Metric` tiles.
- **Spec-native validation** — `MessageProcessor` validates every message against the catalog before
  render; the LLM path additionally runs `@a2ui/agent`'s `parseResponse` server-side.
- **Capabilities negotiation** — the client asks `MessageProcessor` for its capabilities
  (`supportedCatalogIds`), sends them to the agent, and the agent resolves the Strata catalog from them.
- **Two composition paths** — a deterministic `/api/weather` composer (reliable, keyless) and a
  free-text `@a2ui/agent` + DeepSeek path for arbitrary interfaces.
- **Round-trip actions** — a rendered button's `action.event.name` flows back through the
  `MessageProcessor` action handler into the log.

## Run

```bash
npm install
npm run dev        # Vite dev server → http://localhost:5175 (proxies /api to :3001)
```

**Full local loop (weather + LLM):**

```bash
# 1. (optional) put your key in the gitignored .env — only needed for Free-form mode
echo 'DEEPSEEK_API_KEY=sk-...' > .env

# 2. build + start the Node server (serves dist/ + /api/weather + /api/a2ui on :3001)
npm run build
npm start          # loads .env via --env-file-if-exists
```

Open **http://localhost:3001** → the default **45458** weather card loads automatically (no key).
Change the location (ZIP or "City, ST") or switch to **Free-form** mode for LLM composition.

## Deploy

```bash
npx vercel          # one-time login, then follow the prompts (auto-detects Vite)
```

`vercel.json` sets the build command + SPA rewrite. The LLM path runs in a **Vercel Function**
(`api/a2ui.ts`) that reads `DEEPSEEK_API_KEY` from a **Secret** environment variable.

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
| Round-trip model | `action.event.name` → `MessageProcessor` action handler |
| "UI as data, not executable code" | JSON payload is pure data; the renderer is the only code path |
| AI-native SDLC | built with Claude Code; ADRs + review gates in `docs/` |
| Design system as single catalog | renders through `@jieli/strata-ui` (Strata) |

See `docs/ARCHITECTURE.md` for structure/tradeoffs and `docs/adr/` for the decisions.
