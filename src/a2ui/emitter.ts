import type { A2UINode, A2UIStreamEvent } from "./types";

// A deterministic "agent": given a small intent payload, it composes a valid
// A2UI stream using ONLY the catalog vocabulary. No LLM, no randomness — same
// input, same output. This is the emission half of the loop; a real LLM is a
// drop-in replacement that targets the same stream shape (see ADR-003).

export interface MatchIntent {
  surfaceId: string;
  title: string;
  tags: string[];
  summary: string;
  primaryAction: string;
  secondaryAction: string;
}

const now = () => new Date().toISOString();

function update(surfaceId: string, nodes: A2UINode[]): A2UIStreamEvent {
  return { type: "surface_update", surfaceId, nodes, timestamp: now() };
}

/**
 * Emits a "match card" surface as an incremental stream — composed from the
 * intent, node by node, the way an agent would build a surface over time.
 */
export function emitMatchCard(intent: MatchIntent): A2UIStreamEvent[] {
  const { surfaceId } = intent;

  const open: A2UIStreamEvent = {
    type: "surface_open",
    surfaceId,
    root: "card",
    nodes: [{ id: "card", component: "Card", children: [] }],
    timestamp: now(),
  };

  const title = update(surfaceId, [
    { id: "card", component: "Card", children: ["title"] },
    { id: "title", component: "CardTitle", props: { text: intent.title } },
  ]);

  const badgeIds = intent.tags.map((_, i) => `badge${i}`);
  const badges = update(surfaceId, [
    { id: "card", component: "Card", children: ["title", "badgeRow"] },
    { id: "badgeRow", component: "Row", children: badgeIds },
    ...intent.tags.map(
      (tag, i): A2UINode => ({
        id: badgeIds[i],
        component: "Badge",
        props: { variant: i === 0 ? "primary" : "outline", text: tag },
      }),
    ),
  ]);

  const summary = update(surfaceId, [
    { id: "card", component: "Card", children: ["title", "badgeRow", "desc"] },
    { id: "desc", component: "CardDescription", props: { text: intent.summary } },
  ]);

  const actions = update(surfaceId, [
    { id: "card", component: "Card", children: ["title", "badgeRow", "desc", "actions"] },
    { id: "actions", component: "Row", children: ["viewBtn", "dismissBtn"] },
    {
      id: "viewBtn",
      component: "Button",
      props: { variant: "primary", text: intent.primaryAction },
      events: [{ on: "click", action: "view_role" }],
    },
    {
      id: "dismissBtn",
      component: "Button",
      props: { variant: "ghost", text: intent.secondaryAction },
      events: [{ on: "click", action: "dismiss" }],
    },
  ]);

  return [open, title, badges, summary, actions];
}

// The round-trip responder: given a user action, emit the agent's follow-up.
// Deterministic for now (a switch on the action). The LLM version takes the
// current surface + action and composes the response (ADR-004 Decision 5).
export function respondToAction(action: string): A2UIStreamEvent[] {
  const surfaceId = "demo";
  const t = now();

  if (action === "dismiss") {
    return [{ type: "surface_close", surfaceId, timestamp: t }];
  }

  if (action === "view_role") {
    return [
      {
        type: "surface_update",
        surfaceId,
        nodes: [
          { id: "card", component: "Card", children: ["title", "desc", "actions"] },
          { id: "title", component: "CardTitle", props: { text: "Senior Staff UI Architect — role details" } },
          {
            id: "desc",
            component: "CardDescription",
            props: {
              text: "Requirements: A2UI, design systems, agent-driven UI. Remote/hybrid. The agent composed this follow-up in response to your 'view_role' action.",
            },
          },
          { id: "actions", component: "Row", children: ["applyBtn", "dismissBtn"] },
          {
            id: "applyBtn",
            component: "Button",
            props: { variant: "primary", text: "Apply" },
            events: [{ on: "click", action: "apply" }],
          },
          {
            id: "dismissBtn",
            component: "Button",
            props: { variant: "ghost", text: "Dismiss" },
            events: [{ on: "click", action: "dismiss" }],
          },
        ],
        timestamp: t,
      },
    ];
  }

  if (action === "apply") {
    return [
      {
        type: "surface_update",
        surfaceId,
        nodes: [
          { id: "card", component: "Card", children: ["title", "desc"] },
          { id: "title", component: "CardTitle", props: { text: "Applied ✓" } },
          {
            id: "desc",
            component: "CardDescription",
            props: { text: "Agent responded to 'apply' — the round-trip loop is complete." },
          },
        ],
        timestamp: t,
      },
    ];
  }

  return [];
}
