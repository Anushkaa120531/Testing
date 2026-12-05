import { useState, useEffect, useRef } from "react";
type Msg = { role: "user" | "assistant"; content: string };
export default function FloatingChat() {
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [ctx, setCtx] = useState<string | undefined>();
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: Event) => {
      const detail = String((e as CustomEvent).detail || "");
      setCtx(detail || undefined);
      if (detail) setInput(detail);
      setOpen(true);
    };
    window.addEventListener("test-error", h);
    return () => window.removeEventListener("test-error", h);
  }, []);
  useEffect(() => { endRef.current?.scrollIntoView(); }, [msgs, loading]);
  async function send() {
    if (!input.trim() || loading) return;
    const next = [...msgs, { role: "user" as const, content: input }];
    setMsgs(next); setInput(""); setLoading(true);
    try {
      const r = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: next, errorContext: ctx }),
      });
      const d = await r.json();
      setMsgs([...next, { role: "assistant", content: r.ok ? d.reply : "Error: " + d.error }]);
    } catch (e) {
      setMsgs([...next, { role: "assistant", content: "Error: " + (e as Error).message }]);
    }
    setLoading(false);
  }
  return (
    <div style={{ position: "fixed", right: 20, bottom: 20, zIndex: 9999 }}>
      {open && (
        <div className="bg-white dark:bg-gray-900 text-gray-900 dark:text-white border border-gray-200 dark:border-gray-700 rounded-xl shadow-2xl flex flex-col mb-3" style={{ width: 340, height: 440 }}>
          <div className="px-4 py-3 font-semibold border-b border-gray-200 dark:border-gray-700">
            Error Assistant{ctx ? " (error attached)" : ""}
          </div>
          <div className="flex-1 overflow-y-auto p-3 space-y-2 text-sm">
            {msgs.length === 0 && <p className="opacity-60">Ask me about any error or question.</p>}
            {msgs.map((m, i) => (
              <div key={i} className={m.role === "user" ? "text-right" : ""}>
                <span className={"inline-block rounded-lg px-3 py-2 whitespace-pre-wrap text-left " + (m.role === "user" ? "bg-teal-500 text-white" : "bg-gray-100 dark:bg-gray-800")}>{m.content}</span>
              </div>
            ))}
            {loading && <p className="opacity-60">Thinking...</p>}
            <div ref={endRef} />
          </div>
          <div className="p-2 flex gap-2 border-t border-gray-200 dark:border-gray-700">
            <input className="flex-1 border rounded px-2 py-1 bg-transparent" value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && send()} placeholder="Type here..." />
            <button className="px-3 rounded bg-teal-500 text-white" onClick={send}>Send</button>
          </div>
        </div>
      )}
      <div className="flex justify-end">
        <button onClick={() => setOpen(!open)} aria-label="Chat" className="rounded-full bg-gradient-to-r from-teal-500 to-blue-500 text-white shadow-lg flex items-center justify-center text-2xl" style={{ width: 56, height: 56 }}>
          {open ? "×" : "💬"}
        </button>
      </div>
    </div>
  );
}
