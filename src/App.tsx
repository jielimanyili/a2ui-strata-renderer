import { useEffect, useRef, useState } from "react";
import { MessageProcessor } from "@a2ui/web_core";
import type { ActionPayload } from "@a2ui/web_core";
import { A2uiSurface } from "@a2ui/react";
import { Button } from "@jieli/strata-ui";
import { strataCatalog } from "./a2ui/v1/strataCatalog";

const DEFAULT_LOCATION = "45458";

export default function App() {
  const processorRef = useRef<MessageProcessor | null>(null);
  if (!processorRef.current) {
    processorRef.current = new MessageProcessor([strataCatalog], (action: ActionPayload) => {
      setLog((prev) => [...prev, action.name]);
    });
  }
  const processor = processorRef.current;

  const [mode, setMode] = useState<"weather" | "compose">("weather");
  const [location, setLocation] = useState(DEFAULT_LOCATION);
  const [intent, setIntent] = useState("");
  const [surfaces, setSurfaces] = useState<any[]>([]);
  const [messages, setMessages] = useState<unknown[]>([]);
  const [log, setLog] = useState<string[]>([]);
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

  // Auto-load the default location on first paint (real, keyless weather).
  const loadedRef = useRef(false);
  useEffect(() => {
    if (loadedRef.current) return;
    loadedRef.current = true;
    void loadWeather(DEFAULT_LOCATION);
  }, []);

  const clearSurfaces = () => {
    for (const surface of Array.from(processor.model.surfacesMap.values())) {
      processor.processMessages({
        version: "1.0" as const,
        deleteSurface: { surfaceId: surface.id },
      });
    }
  };

  const loadWeather = async (loc: string) => {
    const q = loc.trim();
    if (!q) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/weather", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ location: q }),
      });
      let data: any = null;
      try {
        data = await res.json();
      } catch {
        // non-JSON error response (e.g. an edge 502 page)
      }
      if (!res.ok) throw new Error(data?.error ?? `Weather lookup failed (HTTP ${res.status})`);
      clearSurfaces();
      setLog([]);
      processor.processMessages(data.messages ?? []);
      setMessages(data.messages ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Weather lookup failed");
    } finally {
      setBusy(false);
    }
  };

  const generate = async () => {
    const text = intent.trim();
    if (!text) return;
    setBusy(true);
    setError(null);
    try {
      const capabilities = processor.getRendererCapabilities({ versions: ["1.0"] });
      const res = await fetch("/api/a2ui", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ intent: text, a2uiRendererCapabilities: capabilities }),
      });
      let data: any = null;
      try {
        data = await res.json();
      } catch {
        // non-JSON error response
      }
      if (!res.ok) throw new Error(data?.error ?? `LLM emit failed (HTTP ${res.status})`);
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
          The weather, composed by an <em>agent</em>.
        </h1>
        <p className="lede">
          Live data from an MCP tool, composed into a design-system card by the A2UI v1.0 agent.
          Only <code>data</code> crosses the boundary — never code.
        </p>
      </header>

      <div className="mode-switch" role="tablist" aria-label="Demo mode">
        <button type="button" className={`mode${mode === "weather" ? " active" : ""}`} onClick={() => setMode("weather")}>
          Weather
        </button>
        <button type="button" className={`mode${mode === "compose" ? " active" : ""}`} onClick={() => setMode("compose")}>
          Free-form
        </button>
      </div>

      {mode === "weather" ? (
        <form
          className="composer"
          onSubmit={(e) => {
            e.preventDefault();
            void loadWeather(location);
          }}
        >
          <input
            type="text"
            placeholder="ZIP or City, ST — e.g. 45458 or Dayton, OH"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            disabled={busy}
            aria-label="Location"
          />
          <Button variant="primary" size="md" type="submit" disabled={busy || !location.trim()}>
            {busy ? "Fetching…" : "Get weather"}
          </Button>
          <Button variant="ghost" size="md" type="button" onClick={reset} disabled={busy}>
            Clear
          </Button>
        </form>
      ) : (
        <form
          className="composer"
          onSubmit={(e) => {
            e.preventDefault();
            void generate();
          }}
        >
          <input
            type="text"
            placeholder="Describe any interface — e.g. a pricing card for a SaaS product"
            value={intent}
            onChange={(e) => setIntent(e.target.value)}
            disabled={busy}
            aria-label="Interface intent"
          />
          <Button variant="primary" size="md" type="submit" disabled={busy || !intent.trim()}>
            {busy ? "Composing…" : "Compose"}
          </Button>
          <Button variant="ghost" size="md" type="button" onClick={reset} disabled={busy}>
            Clear
          </Button>
        </form>
      )}

      {error && <div className="error-note">{error}</div>}

      <main className="stage">
        <section>
          <p className="stage-label">
            {mode === "weather" ? "Weather card · Strata catalog" : "Rendered surface · Strata catalog"}
          </p>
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
                <p className="empty-hint">Enter a location (or describe an interface) and let the agent build it.</p>
              </div>
            ) : (
              surfaces.map((surface) => <A2uiSurface key={surface.id} surface={surface} />)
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
          Live weather comes from an MCP tool (open-meteo); the card is composed declaratively from
          the Strata catalog.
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
