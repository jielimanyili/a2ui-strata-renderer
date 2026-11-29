# ADR-005: Integrate the official A2UI v1.0 SDK

**Date:** 2026-11-28
**Status:** Accepted

## Context

The project hand-rolled the A2UI model from the **v0.8-era** concept (`surface_open` / `surface_update`
event stream + a `{ id, component, props, children }` node tree). A2UI **v1.0** released Nov 2026 and is
now **current**; v0.8 is **deprecated**. The v1.0 spec changed significantly:

- A **message envelope**: `createSurface` / `updateComponents` / `updateDataModel` / `deleteSurface`.
- A **JSON Schema catalog**: `components` + `functions` at the top level, `$defs` for common types, a
  component discriminator (`const` on `component`).
- A **data model with binding/scope** and an **adjacency-list** composition model.
- **Actions + registered functions** (`callAgentFunction` / `callRendererFunction`).

The hand-rolled files (`types.ts`, `renderer.tsx`, `catalog.tsx`, `catalog-schema.ts`, `validate.ts`,
`emitter.ts`) are all v0.8-era. "Implements Google's A2UI spec" now means v1.0, so the prior demo
overclaims against the current standard.

## Decision

Integrate the official A2UI SDK:

1. **`@a2ui/agent`** — the agent/emitter SDK (`A2uiGenerator` + `createProcessor` + `promptSnippet` +
   `parseResponse`). Model-agnostic, so DeepSeek remains the model.
2. **`@a2ui/web_core`** — v1.0 message types + `MessageProcessor` + `PayloadValidator`.
3. **`@a2ui/react`** — the React renderer (`A2uiSurface` + `createComponentImplementation`).
4. **Strata as a v1.0 JSON Schema catalog** (`catalog.json`: `components` + `functions`).

## Rationale

- "Lead adoption of Google's A2UI" (a target-JD bullet) requires the *current* spec, not a deprecated one.
- The validation gate becomes the SDK's `parseResponse` / `PayloadValidator` (catalog check rules),
  replacing the hand-rolled `validate.ts` — a spec-native trust boundary.
- Stops further drift from the standard.

## Consequences

**Positive**
- Genuinely on A2UI v1.0; a stronger, honest claim; validation is spec-native.

**Negative / trade-offs**
- A rewrite of the renderer/emitter/catalog. The v0.8 demo is superseded (kept on the prior branch
  `feat/llm-emitter-a2ui-sdk` for reference).

**Follow-on decisions (during implementation)**
- Exact transport: HTTP POST (request-response) vs. SSE streaming for the v1.0 messages.
- Whether to keep the deterministic emitter as a no-key fallback (likely yes, re-emitted as v1.0).

## Implementation (resolved)

- **Catalog:** `catalog.json` (Strata as a v1.0 JSON-Schema document — `components` +
  `functions`, `anyComponent`/`anyFunction` `$defs`) loads and validates via
  `CatalogConfig.fromPath`. Renderer mirror: `src/a2ui/v1/strataCatalog.tsx` (Zod APIs +
  `createComponentImplementation` + `Catalog`). Agent-side `Button` omits the `Checkable`
  mixin so the agent catalog and the renderer's prop schemas stay in lockstep.
- **Agent:** `server.mjs` / `api/a2ui.ts` use `@a2ui/agent` (`CatalogConfig` → `A2uiGenerator`
  → `createProcessor(capabilities)` → append `promptSnippet` → DeepSeek → `parseResponse`).
  Direct JSON output uses `<a2ui-json>` tags, so DeepSeek is called **without** `json_object`
  mode. `readRendererCapabilities(body, "1.0")` reads the client's capabilities.
- **Transport:** HTTP POST `/api/a2ui` with `a2uiRendererCapabilities` negotiation; the client
  sends `MessageProcessor.getRendererCapabilities({ versions: ["1.0"] })`.
- **Renderer:** `App.tsx` uses `MessageProcessor` + `A2uiSurface`; surfaces are tracked via
  `onSurfaceCreated`/`onSurfaceDeleted`. The v0.8 `types.ts`/`renderer.tsx`/`catalog.tsx`/
  `validate.ts`/`emitter.ts` are superseded (still on the prior branch).
- **Fallback:** the deterministic no-key fallback is now a hardcoded v1.0 `createSurface`
  fixture (the "Replay" button), not the old v0.8 emitter.

## Live-data tooling (MCP)

Originally deferred, now implemented with **MCP** rather than `callRendererFunction`/agent
functions: a small Node MCP server (`mcp/weather-server.mjs`) exposes a keyless `get_weather`
tool (open-meteo), and `server.mjs` is an MCP client with a tool-use loop around DeepSeek
(model calls the tool → result fed back → model composes A2UI). The client is the reusable
foundation — a new tool is another `server.tool()` or pointing the client at another MCP server.

- **Local (done):** `stdio` transport — the client launches the server as a subprocess.
- **Live/Vercel (done):** `Streamable HTTP` transport — `api/mcp.ts` serves the weather MCP
  server over HTTP (stateless; named `GET`/`POST`/`DELETE` exports for the Vercel Node runtime),
  and both `server.mjs` and `api/a2ui.ts` connect to it via `StreamableHTTPClientTransport`
  (`MCP_WEATHER_URL`). The tool-use loop then runs inside the serverless function, so the model
  fetches real weather before composing the UI.

