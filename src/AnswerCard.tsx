import { Check, Copy, NotebookPen } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { api, type Turn } from "./lib/ipc";
import type { Pt } from "./lib/geometry";

type Props = {
  turns: Turn[];
  streaming: boolean;
  at: Pt;
  width: number;
  maxHeight: number;
  onSize: (h: number) => void;
  onSave: () => void;
};

export function AnswerCard({ turns, streaming, at, width, maxHeight, onSize, onSave }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);
  const last = [...turns].reverse().find((t) => t.role === "assistant" && !t.error);
  const waiting = streaming && !turns[turns.length - 1]?.text;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => onSize(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, [onSize]);

  useEffect(() => {
    body.current?.scrollTo({ top: body.current.scrollHeight, behavior: "smooth" });
  }, [turns]);

  const copy = async () => {
    if (!last) return;
    await api.copy(last.text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  return (
    <div
      ref={ref}
      className="card glass absolute flex flex-col overflow-hidden"
      style={{ left: at.x, top: at.y, width, maxHeight }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="card-head flex items-center gap-2.5 py-2 pr-2 pl-4">
        <span className={streaming ? "orb busy" : "orb"} aria-hidden />
        <span className="card-title">Oma AI</span>
        <span className={waiting ? "card-status shimmer" : "card-status"}>
          {waiting ? "Looking…" : streaming ? "Answering…" : ""}
        </span>
        <div className="ml-auto flex items-center gap-0.5">
          <button className="icon-btn" onClick={onSave} title="Save note" aria-label="Save note" disabled={streaming}>
            <NotebookPen size={15} />
          </button>
          <button
            className={copied ? "icon-btn done" : "icon-btn"}
            onClick={copy}
            title="Copy answer"
            aria-label="Copy answer"
            disabled={!last || streaming}
          >
            {copied ? <Check size={15} /> : <Copy size={15} />}
          </button>
        </div>
      </div>
      <div ref={body} className="card-body overflow-y-auto px-4 pt-3.5 pb-4">
        {turns.map((t, i) => {
          if (t.role === "user") return <div key={i} className="question turn">{t.text}</div>;
          const live = streaming && i === turns.length - 1;
          if (!t.text) return live ? <div key={i} className="dots" aria-label="Thinking"><span /><span /><span /></div> : null;
          return (
            <div key={i} className={`md turn${t.error ? " error" : ""}${live ? " streaming" : ""}`}>
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{
                  a: ({ href, children }) => (
                    <a href={href} onClick={(e) => { e.preventDefault(); if (href) api.openUrl(href); }}>{children}</a>
                  ),
                }}
              >
                {t.text}
              </ReactMarkdown>
            </div>
          );
        })}
      </div>
    </div>
  );
}
