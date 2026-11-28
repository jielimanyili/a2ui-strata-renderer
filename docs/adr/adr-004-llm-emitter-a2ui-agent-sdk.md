# ADR-004: Close the emitter gap — LLM emission via the official A2UI agent SDK

**Date:** 2026-11-25
**Status:** Accepted

## Context

ADR-003 proved the *architecture* of the loop (intent → A2UI JSON → validation → render) with a
**deterministic** emitter — no LLM, no keys, same input → same output. Its "Alternatives considered"
explicitly deferred *real LLM emission* as "a drop-in next step (the emitter's stream shape is the
contract an LLM would target)." This ADR is that next step.

The gap still matters for the project's own narrative: today the demo proves *a hand-written function
composes UI*, not *an agent composes UI through the design system*. The A2UI project
(`a2ui-project/a2ui`) ships the agent half as official SDKs (Python `a2ui_agent`; TypeScript
SkillGenerator + catalog negotiation). Using one closes the gap against an accepted spec instead of
hand-rolling prompt + JSON compilation.

## Decision

1. **Add an LLM-backed emitter.** Take a free-text user intent → ground a prompt in the Strata
   catalog (the `catalog-schema.ts` "catalog is the prompt" vocabulary) → call **DeepSeek**
   (OpenAI-compatible chat-completions API) → **compile the model output into A2UI JSON** → hand it
   to the existing `validate.ts` gate → render. First pass hand-rolls the server-side DeepSeek call
   and grounds the prompt with `catalog-schema.ts`; the official A2UI TypeScript agent SDK
   (SkillGenerator + catalog negotiation) is a later integration if the demo needs structured-output
   at scale.
2. **Register the Strata catalog** (`catalog-schema.ts` + `catalog.tsx`) with the SDK as the catalog
   the agent negotiates against — the same allow-list, now machine-consumed.
3. **Keep the deterministic `emitter.ts`** as a no-API-key fallback and test path.
4. **Keep `validate.ts` as the trust boundary** — LLM output is untrusted; every emitted node is
   validated against the catalog allow-list and prop schema before render.
5. **Add a round-trip event loop** — the agent becomes a *stateful responder*, not just a composer.
   `respond(surface, action)` takes a user action (`view_role`, `dismiss`) plus the current surface
   and emits a follow-up stream (role details, `surface_close`). Deterministic first (a
   `switch(action)`), then DeepSeek (prompt with `{ action, current surface, catalog }`).
6. **Transport: SSE + POST.** Keep SSE for the agent → UI stream (one-way, auto-reconnect,
   serverless-friendly) and add a `POST /a2ui/action` endpoint for the client → server click event.
   Full-duplex WebSocket is overkill for asymmetric traffic (occasional clicks, streamed UI) and is
   not what A2UI/MCP standardize on.
7. **Handle rejection per-node, not whole-stream — constrain → validate → recover → surface.**
   Constrain at generation (catalog negotiation + structured output). Validate per-node (`validate.ts`
   already does). On LLM reject: feed the errors back to the model and regenerate (bounded retry),
   then fall back to the deterministic emitter. Always show the error list. Invalid nodes are
   blocked; valid nodes still render. Refines ADR-003's "reject before render" (which read as
   whole-stream hard-fail).
8. **Secrets: server-side only; the key never reaches the client.** The DeepSeek key is read
   server-side and never enters the client bundle — it must **not** be `VITE_`-prefixed (Vite inlines
   `VITE_*` into the browser). Locally, `server.mjs` reads `process.env.DEEPSEEK_API_KEY`; in
   production, a **Vercel Function** (`api/a2ui.ts`) reads the same var from a **Secret** environment
   variable (write-only after saving). `.env` (gitignored) holds the real key locally; `.env.example`
   (committed) documents the name with a placeholder. If the key is absent, the server falls back to
   the deterministic emitter — the demo runs with no secret. The whole app deploys on Vercel: static
   frontend + `api/` Function; no second host.
9. **Demo input: free-text → LLM, with one-click deterministic presets.** Two input paths feed the
   agent: (a) free-text intent → prompt DeepSeek → compose UI (the real agentic path); (b) one-click
   preset intents → deterministic emitter (reliable, no-key, static-host-safe). Round-trip clicks are
   a third input — they POST the `action` to `respond(surface, action)`, deterministic first,
   DeepSeek second. Free-text + LLM is the "wow" but nondeterministic and key-gated; presets keep
   the demo instant and unbreakable.

## Rationale

- Closes the "emitter half" gap that the round-1 debrief and ADR-006's amendment flagged — turns the
  honesty caveat into the proof.
- Reuses the official SDK instead of re-implementing catalog negotiation, prompt/skill machinery, and
  model-output compilation.
- The existing validation gate makes LLM nondeterminism *safe*: a hallucinated component or prop is
  rejected, not rendered.
- The deterministic emitter is retained for reproducibility (CI, interviews, no-key local runs).

## Alternatives considered

- **Hand-roll the LLM→A2UI path (no SDK)** — full control, no dependency, but re-implements catalog
  negotiation and prompt/skill machinery the SDK already provides; rejected.
- **Use the Python `a2ui_agent`** — possibly more mature, but splits the repo across two languages;
  rejected for now, kept as a fallback if the TypeScript SDK proves thin.
- **Stay deterministic-only** — zero risk, but leaves the "agents compose UI" claim unproven;
  rejected.

## Consequences

**Positive**
- The full loop — *LLM* → A2UI JSON → validate → render → stream → user event → respond — is
  demonstrated end to end (round-trip, not one-shot).
- The "design system as a constrained surface for agents" story is now literally true.

**Negative / trade-offs**
- Introduces secrets (LLM API key), cost, and run-to-run nondeterminism into the demo. Mitigation:
  env-gated (`.env` / `.env.example`), with the deterministic emitter as the no-key fallback.
- The round-trip requires per-session surface state on the server (or the client echoes the current
  surface with each action).
- The LLM path adds a Vercel Function (`api/a2ui.ts`) reading a Secret env var; the static build
  (Simulate/preset/deterministic) needs no secret and works without the function.
- `catalog-schema.ts` must stay in sync with the SDK's catalog format and the vendored Strata prop
  types (`variant` enums).
- Exact SDK package pin is determined at implementation (TypeScript agent SDK + SkillGenerator);
  the ADR commits to the *approach*, not the package.json entry.
