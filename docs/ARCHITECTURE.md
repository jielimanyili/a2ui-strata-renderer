# Architecture — A2UI → Strata Renderer

The demo implements the full A2UI **v1.0** loop with the official SDK: an agent composes
declarative A2UI messages against the **Strata catalog**, and the host renders them through
`@a2ui/react`. See [ADR-005](adr/adr-005-a2ui-v1-sdk-integration.md) for the migration from the
earlier v0.8-era hand-rolled model.

## Shape

```mermaid
flowchart TD
    A["Free-text intent<br/>client POST /api/a2ui"] --> B["Agent<br/>server.mjs (local) / api/a2ui.ts (Vercel)<br/>@a2ui/agent · CatalogConfig · A2uiGenerator"]
    B <--> C[("DeepSeek API<br/>promptSnippet + parseResponse")]
    B --> D["MCP tool-use loop<br/>get_weather — real data"]
    D <--> E[("Weather MCP server<br/>mcp/weather-server.mjs / api/mcp.ts<br/>Streamable HTTP · stdio")]
    B --> F["A2UI v1.0 messages<br/>createSurface · updateComponents · updateDataModel · deleteSurface"]
    F --> G{"@a2ui/agent parseResponse<br/>spec-native validation gate"}
    G -- reject --> X["A2uiError — invalid output blocked"]
    G -- ok --> H["Client (App.tsx)<br/>MessageProcessor + A2uiSurface"]
    H <--> I[("Strata catalog<br/>catalog.json + strataCatalog.tsx")]
    H --> J["Rendered Strata UI"]
    J -- "action.event.name" --> K["actionHandler<br/>round-trip log"]
```

## What runs where

| File | Job |
|---|---|
| `src/a2ui/v1/strataCatalog.tsx` | The Strata design system as an A2UI v1.0 **catalog**: Zod component APIs + React implementations via `createComponentImplementation`. The single allow-list the agent and renderer share. |
| `src/a2ui/v1/weatherGlyphs.tsx` | Condition + metric SVG glyphs and the shared `condition`/`icon` enums (mirrored in `catalog.json`). |
| `catalog.json` | The JSON-Schema mirror of the catalog (components + functions) for the **agent** side. Loaded by `CatalogConfig.fromPath` (local) / `Catalog.fromJson` (Vercel). Must stay in lockstep with `strataCatalog.tsx`. |
| `server.mjs` | **Local** server: serves `dist/` + `/api/weather` (deterministic) and `/api/a2ui` (LLM); MCP client connects via stdio (default) or Streamable HTTP (`MCP_WEATHER_URL`). |
| `api/a2ui.ts` | **Vercel Function** agent — the LLM loop, catalog imported as JSON, MCP client over Streamable HTTP. Reads `DEEPSEEK_API_KEY` / `MCP_WEATHER_URL`. |
| `api/weather.ts` | **Vercel Function** — the deterministic weather composer: `location` → MCP `get_weather` → A2UI `createSurface` (keyless). |
| `mcp/weather-server.mjs` | The MCP weather server (`get_weather` over open-meteo). stdio by default; `--http` serves Streamable HTTP on :3002/mcp. |
| `api/mcp.ts` | **Vercel Function** weather MCP server over Streamable HTTP (stateless; named `GET`/`POST`/`DELETE` exports). |
| `src/App.tsx` | Client: holds a `MessageProcessor` (single source of truth for surfaces), renders via `A2uiSurface`, and shows the raw messages + activity log. |

## The loop

> **Two paths:** Weather mode (default) uses the deterministic `/api/weather` composer — MCP
> `get_weather` → A2UI `createSurface` (WeatherCard + Metric), no LLM. Free-form mode uses the LLM
> loop below.

1. **Capabilities negotiation** — the client asks `MessageProcessor.getRendererCapabilities({ versions: ["1.0"] })` and POSTs it with the intent.
2. **Agent emission** — `@a2ui/agent` grounds DeepSeek with the catalog prompt (`processor.promptSnippet`); the model composes v1.0 messages. When the intent needs real data (e.g. weather), the **MCP tool-use loop** calls `get_weather` first and composes from the returned facts — never inventing values.
3. **Spec-native validation** — `parseResponse` (server) and `MessageProcessor` (client) both validate the output against the catalog. Anything outside the allow-list is rejected.
4. **Render** — `A2uiSurface` renders each surface through the Strata catalog. The payload is pure data; no executable code crosses the boundary.
5. **Round-trip** — a rendered button's `action.event.name` flows back through the `MessageProcessor` action handler into the Activity log.

## Data model (A2UI v1.0)

- **Message envelope** — `createSurface` / `updateComponents` / `updateDataModel` / `deleteSurface`.
- **Components + tree** — components are declared flat with ids and adjacency (`child` / `children`); the tree is references, not nesting.
- **Data model** — `createSurface.dataModel` carries values; a `DynamicString` (`{ "@path": "/title" }`) binds a prop to a data-model path.
- **Actions** — `Button.action.event.name` is the round-trip contract; `MessageProcessor` dispatches it to the action handler.

## Transport

HTTP POST `/api/a2ui` (request → response), with `a2uiRendererCapabilities` negotiation in the body. One compose round-trip plus occasional button clicks — no SSE/WebSocket (see ADR-005's follow-on decision).

## Trust boundary

- The catalog is the only surface the agent can compose from (allow-list).
- `@a2ui/agent` `parseResponse` rejects invalid output server-side; `MessageProcessor` re-validates client-side.
- The weather MCP tool is the only live-data source; the UI disclaimer marks everything else illustrative.

## Tradeoffs

- **Allow-list over arbitrary JSX.** The agent is bounded to the Strata catalog, so agent-composed UI can't execute arbitrary code. Cost: the catalog must be rich enough for real product surfaces — a curation problem, not a rendering problem.
- **Two catalog mirrors.** The agent consumes JSON Schema (`catalog.json`), the renderer consumes Zod + React (`strataCatalog.tsx`). Cost: component names, props, and the catalog id must stay in lockstep.
- **Request-response over streaming.** Simpler and serverless-friendly; streaming (SSE) is deferred — see ADR-005.

## Rationale links

- Why declarative (vs. code): `docs/adr/adr-001-declarative-ui-safety.md`
- How the catalog is resolved: `docs/adr/adr-002-catalog-resolution.md`
- Deterministic emitter + validation gate (v0.8 era, superseded): `docs/adr/adr-003-deterministic-emitter-validation-gate.md`
- LLM emission via the agent SDK: `docs/adr/adr-004-llm-emitter-a2ui-agent-sdk.md`
- v1.0 SDK integration: `docs/adr/adr-005-a2ui-v1-sdk-integration.md`
