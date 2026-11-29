import { useEffect, useRef, useState } from "react";
import { MessageProcessor } from "@a2ui/web_core";
import type { ActionPayload } from "@a2ui/web_core";
import { A2uiSurface } from "@a2ui/react";
import { strataCatalog } from "./a2ui/v1/strataCatalog";

const DEFAULT_LOCATION = "45458";

export default function App() {
  const [editing, setEditing] = useState(false);

  const processorRef = useRef<MessageProcessor | null>(null);
  if (!processorRef.current) {
    processorRef.current = new MessageProcessor([strataCatalog], (action: ActionPayload) => {
      // Round-trip action from the rendered card's "Change location" button.
      if (action.name === "change_location") setEditing(true);
    });
  }
  const processor = processorRef.current;

  const [surfaces, setSurfaces] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<unknown[]>([]);
  const [showData, setShowData] = useState(false);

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
      processor.processMessages(data.messages ?? []);
      setMessages(data.messages ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Weather lookup failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app">
      {surfaces.map((surface) => (
        <A2uiSurface key={surface.id} surface={surface} />
      ))}

      {busy && (
        <div className="status-pill">
          <span className="pulse" />
          Loading…
        </div>
      )}

      {error && (
        <button type="button" className="status-pill status-pill--error" onClick={() => setError(null)}>
          {error}
          <span className="status-pill-x">✕</span>
        </button>
      )}

      <button type="button" className="info-chip" onClick={() => setShowData(true)}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v5" />
          <path d="M12 8h.01" />
        </svg>
        How this works
      </button>

      {showData && <DataDrawer messages={messages} onClose={() => setShowData(false)} />}

      {editing && (
        <LocationEditor
          onClose={() => setEditing(false)}
          onSubmit={(loc) => {
            setEditing(false);
            void loadWeather(loc);
          }}
        />
      )}
    </div>
  );
}

function LocationEditor({ onClose, onSubmit }: { onClose: () => void; onSubmit: (loc: string) => void }) {
  const [value, setValue] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2 className="modal-title">Change location</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (value.trim()) onSubmit(value);
          }}
        >
          <input
            ref={inputRef}
            className="modal-input"
            type="text"
            placeholder="ZIP or City, ST — e.g. 45458 or Dayton, OH"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            aria-label="Location"
          />
          <div className="modal-actions">
            <button type="button" className="modal-btn modal-btn--ghost" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="modal-btn modal-btn--primary" disabled={!value.trim()}>
              Update
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function DataDrawer({ messages, onClose }: { messages: unknown[]; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="drawer-overlay" onClick={onClose}>
      <aside className="drawer" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-head">
          <div>
            <p className="drawer-eyebrow">UI as data · A2UI v1.0</p>
            <h2 className="drawer-title">The payload behind the card</h2>
          </div>
          <button type="button" className="drawer-close" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <p className="drawer-lede">
          This card isn't hand-coded HTML. An agent fetched live weather over MCP, then emitted this
          declarative payload against the Strata catalog. <code>@a2ui/react</code> validated and
          rendered it. Only <em>data</em> crosses the boundary — never code.
        </p>
        <pre className="drawer-pre">
          {messages.length ? JSON.stringify(messages, null, 2) : "// no messages yet"}
        </pre>
      </aside>
    </div>
  );
}
