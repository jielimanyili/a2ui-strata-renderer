import { useEffect, useRef, useState } from "react";
import { MessageProcessor } from "@a2ui/web_core";
import type { ActionPayload } from "@a2ui/web_core";
import { A2uiSurface } from "@a2ui/react";
import { Button } from "@jieli/strata-ui";
import { strataCatalog, CATALOG_ID } from "./a2ui/v1/strataCatalog";

// A hardcoded v1.0 message list: createSurface carries the component tree and
// the data model inline. This is the "Load a sample" fixture.
const SAMPLE_MESSAGES = [
  {
    version: "1.0" as const,
    createSurface: {
      surfaceId: "strata-sample",
      catalogId: CATALOG_ID,
      components: [
        { id: "root", component: "Card", child: "col" },
        { id: "col", component: "Column", children: ["badges", "title", "desc", "actions"] },
        { id: "badges", component: "Row", children: ["b1", "b2"] },
        { id: "b1", component: "Badge", text: "Design systems", variant: "primary" },
        { id: "b2", component: "Badge", text: "Agent-driven UI", variant: "outline" },
        { id: "title", component: "CardTitle", text: { "@path": "/title" } },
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
        summary:
          "Two decades across the design/engineering line — from industrial design to a 12-year run leading frontend architecture at TriNet. This card was composed by an agent from the Strata catalog, then validated by the A2UI v1.0 SDK.",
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
      setLog((prev) => [...prev, action.name]);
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

  const clearSurfaces = () => {
    for (const surface of Array.from(processor.model.surfacesMap.values())) {
      processor.processMessages({
        version: "1.0" as const,
        deleteSurface: { surfaceId: surface.id },
      });
    }
  };

  const generate = async () => {
    const text = intent.trim();
    if (!text) return;
    setBusy(true);
    setError(null);
    try {
      // Ask the processor for its capabilities, send them to the agent so it
      // can resolve the Strata catalog. On success, replace the previous
      // surface instead of accumulating (avoids "surface already exists").
      const capabilities = processor.getRendererCapabilities({ versions: ["1.0"] });
      const res = await fetch("/api/a2ui", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ intent: text, a2uiRendererCapabilities: capabilities }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "LLM emit failed");
      const msgs = data.messages ?? [];
      clearSurfaces();
      setLog([]);
      processor.processMessages(msgs);
      setMessages(msgs);
    } catch (err) {
      setError(err instanceof Error ? err.message : "LLM emit failed");
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    clearSurfaces();
    setMessages([]);
    setLog([]);
    setError(null);
  };

  const friendlyAction = (name: string) =>
    name === "view_role" ? "View role" : name === "dismiss" ? "Dismiss" : name;

  return (
    <div className="app">
      <header className="masthead">
        <p className="eyebrow">Agent-driven UI · A2UI v1.0</p>
        <h1 className="headline">
          Describe the interface.
          <br />
          Watch an <em>agent</em> compose it.
        </h1>
        <p className="lede">
          A free-text intent becomes a validated, rendered interface — composed only from the
          Strata design system, checked by the official A2UI v1.0 SDK. No code crosses the
          boundary; only <code>data</code>.
        </p>
      </header>

      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          void generate();
        }}
      >
        <input
          type="text"
          placeholder='Try "a card for a senior UI architect role" — or describe any interface'
          value={intent}
          onChange={(e) => setIntent(e.target.value)}
          disabled={busy}
          aria-label="Interface intent"
        />
        <Button variant="primary" size="md" type="submit" disabled={busy || !intent.trim()}>
          {busy ? "Composing…" : "Compose"}
        </Button>
        <Button variant="secondary" size="md" type="button" onClick={replay} disabled={busy}>
          Load a sample
        </Button>
        <Button variant="ghost" size="md" type="button" onClick={reset} disabled={busy}>
          Clear
        </Button>
      </form>

      {error && <div className="error-note">{error}</div>}

      <main className="stage">
        <section>
          <p className="stage-label">Rendered surface · Strata catalog</p>
          <div className="artboard">
            {busy ? (
              <div className="composing">
                <span className="pulse" />
                Composing from the catalog…
              </div>
            ) : surfaces.length === 0 ? (
              <div className="empty">
                <span className="empty-glyph">✦</span>
                <p className="empty-title">Nothing composed yet</p>
                <p className="empty-hint">
                  Load a sample, or describe an interface above and let the agent build it.
                </p>
              </div>
            ) : (
              surfaces.map((surface) => (
                <A2uiSurface key={surface.id} surface={surface} />
              ))
            )}
          </div>
        </section>

        <aside className="stack">
          <section className="code">
            <div className="code-bar">
              <span className="dot" />
              <span className="dot" />
              <span className="dot" />
              <span className="code-title">a2ui-messages.json</span>
            </div>
            <pre>
              {messages.length ? (
                JSON.stringify(messages, null, 2)
              ) : (
                <span className="placeholder">{"// the agent's A2UI v1.0 messages appear here"}</span>
              )}
            </pre>
          </section>

          <section className="activity">
            <h2>Activity</h2>
            <ul className="timeline">
              {log.length === 0 ? (
                <li className="muted">No actions yet — click a rendered button.</li>
              ) : (
                log.map((entry, i) => (
                  <li key={i}>
                    <code>{friendlyAction(entry)}</code>
                  </li>
                ))
              )}
            </ul>
          </section>
        </aside>
      </main>

      <footer className="footer">
        <p className="disclaimer">
          The agent composes UI from the Strata catalog only — it has no live data access, so
          rendered values are illustrative, not real.
        </p>
        <p>
          Built on{" "}
          <a href="https://github.com/jielimanyili/a2ui-strata-renderer" target="_blank" rel="noreferrer">
            @a2ui/agent
          </a>{" "}
          · @a2ui/react · Strata
        </p>
      </footer>
    </div>
  );
}

