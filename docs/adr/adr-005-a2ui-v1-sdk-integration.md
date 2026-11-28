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
