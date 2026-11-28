# A2UI → Strata Renderer

A minimal **agent-driven UI** demo of the full A2UI loop: an **agent** (a **DeepSeek LLM emitter**,
with a **deterministic emitter** as the no-key fallback) emits a declarative **A2UI** payload
(Google's "UI as data, not executable code" spec), a **validation gate** checks it against the
catalog allow-list (blocking invalid output before render), and a host **renderer** maps it onto
the **Strata** React component catalog — the same catalog human-authored screens use.

Built to close the "agent-driven UI (A2UI / A2A)" gap — the idea that "interfaces are increasingly
composed by AI agents in real time" rather than hand-built screen by screen.

**Live:** https://a2ui-strata-renderer.vercel.app · **Repo:** https://github.com/jielimanyili/a2ui-strata-renderer

## Architecture

Architecture per [ADR-004](docs/adr/adr-004-llm-emitter-a2ui-agent-sdk.md). The **LLM emitter (DeepSeek)** composes from free text; the **deterministic emitter** is the no-key fallback:

```mermaid
flowchart TD
    A[Free-text user intent] --> B["Agent (server-side)<br/>A2UI agent SDK · SkillGenerator · catalog negotiation"]
    B <--> C[("DeepSeek API<br/>OpenAI-compatible")]
    B --> D["A2UI JSON stream<br/>surface_open → surface_update × N"]
    D --> E{"validate.ts<br/>allow-list + prop-schema gate"}
    E -- reject --> X["Error list — repair: retry → regenerate"]
    X -. "LLM retry" .-> B
    E -- ok --> F["Renderer<br/>renderer.tsx"]
    F <--> G[("Strata catalog<br/>catalog.tsx / catalog-schema.ts")]
    F --> H[SSE stream → Browser UI]
    H -- "click → action" --> I["POST /a2ui/action"]
    I -->|"round-trip"| B

    K["Deterministic emitter<br/>emitter.ts — no-key fallback"] --> D
    A -. fallback .-> K
```

## What it shows

- **UI as data** — the left panel shows the raw A2UI JSON payload; the right panel shows the
  UI the renderer produces. No executable code crosses the boundary.
- **A catalog allow-list** — the renderer resolves component *names* against a curated registry
  (`catalog.tsx`). An agent can only compose from that list; an unknown name renders a safe
  "not in catalog" placeholder instead of arbitrary markup.
- **Incremental composition** — Simulate and Live modes stream the surface into existence
  node-by-node (`surface_open` → `surface_update` × N), the same shape a real A2A / AG-UI / SSE
  transport would deliver.
- **LLM emission** — type a free-text intent and **"✨ Generate (LLM / DeepSeek)"** calls the
  server, which prompts DeepSeek (grounded in the catalog) and returns an A2UI stream.
- **Round-trip loop** — clicking a rendered button bubbles a semantic `action` back and the agent
  *responds* with a follow-up surface (`view_role` → role details → `apply` → confirmation).
- **Agent-side emission** — `emitter.ts` is the deterministic, no-key emitter; `server.mjs` /
  `api/a2ui.ts` is the DeepSeek LLM emitter. Both compose only from the catalog vocabulary.
- **Validation gate** — `validate.ts` checks every node against the catalog allow-list and prop
  schema *before* render; invalid output is blocked, not silently shown. Try **"✗ Emit invalid"**.

## Run

```bash
npm install
npm run dev        # Vite dev server → http://localhost:5175 (Simulate + Live via proxy)
```

**Full loop (deterministic + LLM) — needs the DeepSeek key:**

```bash
# 1. put your key in the gitignored .env (never commit it)
echo 'DEEPSEEK_API_KEY=sk-...' > .env

# 2. build + start the Node server (serves dist/ + /a2ui/* on :3001)
npm run build
npm start          # loads .env via --env-file-if-exists
```

Open **http://localhost:3001** → click **"⚙ Emit (deterministic agent)"** (no key needed), or type a
prompt and click **"✨ Generate (LLM / DeepSeek)"**. With no key set, the LLM button reports a 503
and the deterministic emitter remains available.

## Deploy

Self-contained (Strata vendored in `vendor/`), so it deploys anywhere that runs `npm run build`:

```bash
npx vercel          # one-time login, then follow the prompts (auto-detects Vite)
```

`vercel.json` sets the build command + SPA rewrite. The static build (deterministic/Simulate mode)
works on any static host. The LLM path runs in a **Vercel Function** (`api/a2ui.ts`) that reads
`DEEPSEEK_API_KEY` from a **Secret** environment variable (set in the Vercel dashboard).

## Stack

- Vite 5 + React 19 + TypeScript
- `@jieli/strata-ui` (Strata design system) — the component catalog
- No other runtime dependencies

## How it maps to an agent-driven-UI role

| Requirement | Where it shows up here |
|---|---|
| Lead adoption of Google's A2UI | `src/a2ui/types.ts` (declarative surface model) + `renderer.tsx` (host renderer) |
| Agent-side emission | `src/a2ui/emitter.ts` (deterministic) + `server.mjs` / `api/a2ui.ts` (DeepSeek LLM) |
| Validation / trust boundary | `src/a2ui/validate.ts` + `catalog-schema.ts` — allow-list + prop-schema gate |
| Renderer strategy / component catalog | `src/a2ui/catalog.tsx` — name → component registry (allow-list) |
| Event / round-trip model | `events` bindings → `onEvent` → `respondToAction` (agent responds) |
| "UI as data, not executable code" | JSON payload is pure data; the renderer is the only code path |
| AI-native SDLC | built with Claude Code; ADRs + review gates in `docs/` |
| Design system as single catalog | renders through `@jieli/strata-ui` (Strata) |

See `docs/ARCHITECTURE.md` for structure/tradeoffs and `docs/adr/` for the decisions.
