# A2UI → Strata Renderer

A minimal **agent-driven UI** demo of the full A2UI **v1.0** loop using the **official Google A2UI
SDK**: an agent (a **DeepSeek** model driven by `@a2ui/agent`) composes a declarative A2UI payload
("UI as data, not executable code") against a **Strata JSON-Schema catalog**, and a host renderer
(`@a2ui/react` + `MessageProcessor`) validates and renders it onto the **Strata** React component
catalog — the same catalog human-authored screens use.

Built to close the "agent-driven UI (A2UI / A2A)" gap — the idea that "interfaces are increasingly
composed by AI agents in real time" rather than hand-built screen by screen.

**Live:** https://a2ui-strata-renderer.vercel.app · **Repo:** https://github.com/jielimanyili/a2ui-strata-renderer

## Architecture

The agent, the catalog and the renderer are all **spec-native** (no hand-rolled v0.8 model). See
[ADR-005](docs/adr/adr-005-a2ui-v1-sdk-integration.md).

```mermaid
flowchart TD
    A[Free-text user intent] --> B["Agent (server.mjs / api/a2ui.ts)<br/>@a2ui/agent · CatalogConfig · A2uiGenerator"]
    B <--> C[("DeepSeek API")]
    B --> D["A2UI v1.0 messages<br/>createSurface / updateComponents / updateDataModel"]
    D --> E{"@a2ui/agent parseResponse<br/>spec-native validation gate"}
    E -- reject --> X["A2uiError — invalid output blocked"]
    E -- ok --> F["Client (App.tsx)<br/>MessageProcessor + A2uiSurface"]
    F <--> G[("Strata catalog<br/>catalog.json + strataCatalog.tsx")]
    F --> H[Rendered Strata UI]
    H -- "action.event" --> I["actionHandler (round-trip log)"]
```

## What it shows

- **UI as data** — the left panel shows the raw A2UI v1.0 messages (JSON); the right panel shows
  the rendered UI. No executable code crosses the boundary.
- **A JSON-Schema catalog allow-list** — Strata is declared once as a v1.0 catalog (`catalog.json`:
  `components` + `functions`), mirrored in code by `src/a2ui/v1/strataCatalog.tsx` (Zod + React).
  The agent can only compose from that list; the SDK rejects anything else.
- **Spec-native validation** — `@a2ui/agent`'s `parseResponse` checks the model's output against the
  catalog before it is returned; `MessageProcessor` re-validates on the client. No hand-rolled gate.
- **Capabilities negotiation** — the client asks `MessageProcessor` for its capabilities
  (`supportedCatalogIds`), sends them to the agent, and the agent resolves the Strata catalog from them.
- **LLM emission** — type a free-text intent and **"✨ Generate (DeepSeek)"** calls the server, which
  prompts DeepSeek with the SDK's catalog prompt and parses the result into v1.0 messages.
- **Round-trip actions** — a rendered button's `action.event.name` flows back through the
  `MessageProcessor` action handler into the log.

## Run

```bash
npm install
npm run dev        # Vite dev server → http://localhost:5175 (proxies /api/a2ui to :3001)
```

**Full loop (DeepSeek LLM):**

```bash
# 1. put your key in the gitignored .env (never commit it)
echo 'DEEPSEEK_API_KEY=sk-...' > .env

# 2. build + start the Node server (serves dist/ + /api/a2ui on :3001)
npm run build
npm start          # loads .env via --env-file-if-exists
```

Open **http://localhost:3001** → click **"▶ Replay v1.0 fixture"** (no key needed), or type a
prompt and click **"✨ Generate (DeepSeek)"**. With no key set, the LLM button reports a 503.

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
