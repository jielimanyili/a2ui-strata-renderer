import { useEffect, useRef, useState } from "react";
import { MessageProcessor } from "@a2ui/web_core";
import type { ActionPayload } from "@a2ui/web_core";
import { A2uiSurface } from "@a2ui/react";
import { strataCatalog, CATALOG_ID } from "./a2ui/v1/strataCatalog";

// A hardcoded v1.0 message list: createSurface carries the component tree and
// the data model inline. This is the deterministic "fixture" the demo replays.
const SAMPLE_MESSAGES = [
  {
    version: "1.0" as const,
    createSurface: {
      surfaceId: "strata-sample",
      catalogId: CATALOG_ID,
      components: [
        { id: "root", component: "Card", child: "col" },
        { id: "col", component: "Column", children: ["title", "badgeRow", "desc", "actions"] },
        { id: "title", component: "CardTitle", text: { "@path": "/title" } },
        { id: "badgeRow", component: "Row", children: ["badge"] },
        { id: "badge", component: "Badge", text: { "@path": "/tag" }, variant: "primary" },
        { id: "desc", component: "CardDescription", text: { "@path": "/summary" } },
        { id: "actions", component: "Row", children: ["viewBtn", "dismissBtn"] },
        {
          id: "viewBtn",
          component: "Button",
          child: "viewLabel",
          variant: "primary",
          action: { event: { name: "view_role" } },
        },
        { id: "viewLabel", component: "Text", text: "View role" },
        {
          id: "dismissBtn",
          component: "Button",
          child: "dismissLabel",
          variant: "ghost",
          action: { event: { name: "dismiss" } },
        },
        { id: "dismissLabel", component: "Text", text: "Dismiss" },
      ],
      dataModel: {
        title: "Senior Staff UI Architect — strong fit",
        tag: "Agent-driven UI",
        summary:
          "Composed only from the Strata catalog, validated by the A2UI v1.0 SDK, then rendered through @a2ui/react.",
      },
    },
  },
];

export default function App() {
  // The processor is the single source of truth for surface state. `any[]` is
  // a variance workaround: A2uiSurface wants SurfaceModel<ReactCatalogComponent>.
  const processorRef = useRef<MessageProcessor | null>(null);
  if (!processorRef.current) {
    processorRef.current = new MessageProcessor([strataCatalog], (action: ActionPayload) => {
      setLog((prev) => [...prev, `${action.name} · ${action.sourceComponentId}`]);
    });
  }
  const processor = processorRef.current;

  const [surfaces, setSurfaces] = useState<any[]>([]);
  const [messages, setMessages] = useState<unknown[]>([]);
  const [log, setLog] = useState<string[]>([]);
  const [intent, setIntent] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => setSurfaces(Array.from(processor.model.surfacesMap.values()));
    const createdSub = processor.onSurfaceCreated(sync);
    const deletedSub = processor.onSurfaceDeleted(sync);
    sync();
    return () => {
      createdSub.unsubscribe();
      deletedSub.unsubscribe();
    };
  }, [processor]);

  const replay = () => {
    setError(null);
    processor.processMessages(SAMPLE_MESSAGES);
    setMessages(SAMPLE_MESSAGES);
  };

  const generate = async () => {
    const text = intent.trim();
    if (!text) return;
    setBusy(true);
    setError(null);
    try {
      // Ask the processor for its capabilities, send them to the agent so it
      // can resolve the Strata catalog, then feed the validated v1.0 messages
      // straight back into the processor.
      const capabilities = processor.getRendererCapabilities({ versions: ["1.0"] });
      const res = await fetch("/api/a2ui", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ intent: text, a2uiRendererCapabilities: capabilities }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "LLM emit failed");
      const msgs = data.messages ?? [];
      processor.processMessages(msgs);
      setMessages(msgs);
    } catch (err) {
      setError(err instanceof Error ? err.message : "LLM emit failed");
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    for (const surface of Array.from(processor.model.surfacesMap.values())) {
      processor.processMessages({
        version: "1.0" as const,
        deleteSurface: { surfaceId: surface.id },
      });
    }
    setMessages([]);
    setLog([]);
    setError(null);
  };

  return (
    <div className="app">
      <header className="header">
        <h1>Agent-Driven UI — A2UI v1.0 → Strata renderer</h1>
        <p className="subtitle">
          The official A2UI v1.0 SDK end-to-end: the agent composes only from the Strata
          catalog, the server validates with <code>@a2ui/agent</code>, and the client renders
          with <code>@a2ui/react</code>. UI as data — never executable code.
        </p>
        <div className="actions">
          <button onClick={replay} disabled={busy}>
            ▶ Replay v1.0 fixture
          </button>
          <input
            type="text"
            style={{ padding: "6px 10px", minWidth: 280 }}
            placeholder='e.g. "a card for a senior UI architect role"'
            value={intent}
            onChange={(e) => setIntent(e.target.value)}
            disabled={busy}
          />
          <button onClick={generate} disabled={busy || !intent.trim()}>
            {busy ? "Generating…" : "✨ Generate (DeepSeek)"}
          </button>
          <button onClick={reset} disabled={busy}>
            Reset
          </button>
        </div>
        <div className="status">
          {surfaces.length === 0
            ? "No surface yet — press ▶ Replay, or type an intent and Generate."
            : `Rendering ${surfaces.length} surface${surfaces.length > 1 ? "s" : ""} (catalog ${CATALOG_ID})`}
        </div>
        {error && <div className="status">✗ {error}</div>}
      </header>

      <main className="grid">
        <section className="panel">
          <h2>1 · A2UI v1.0 messages (JSON)</h2>
          <pre className="json">
            {messages.length ? JSON.stringify(messages, null, 2) : "// empty — press ▶ Replay"}
          </pre>
        </section>

        <section className="panel">
          <h2>2 · Rendered surface (Strata catalog)</h2>
          <div className="surface">
            {surfaces.length === 0 ? (
              <p className="muted">No surface yet.</p>
            ) : (
              surfaces.map((surface) => (
                <A2uiSurface key={surface.id} surface={surface} />
              ))
            )}
          </div>
          <h2>Round-trip log (actions)</h2>
          <ul className="intents">
            {log.length === 0 && <li className="muted">No actions yet — click a button.</li>}
            {log.map((entry, i) => (
              <li key={i}>
                ↩ <code>{entry}</code>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer className="footer">messages processed: {messages.length}</footer>
    </div>
  );
}
