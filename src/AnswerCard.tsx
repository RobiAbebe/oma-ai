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

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => onSize(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, [onSize]);

  useEffect(() => {
    body.current?.scrollTo({ top: body.current.scrollHeight });
  }, [turns]);

  const copy = async () => {
    if (!last) return;
    await api.copy(last.text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  };

  return (
    <div
      ref={ref}
      className="card absolute flex flex-col"
      style={{ left: at.x, top: at.y, width, maxHeight }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div ref={body} className="overflow-y-auto px-4 pt-3 pb-2">
        {turns.map((t, i) =>
          t.role === "user" ? (
            <div key={i} className="question">{t.text}</div>
          ) : (
            <div key={i} className={t.error ? "error md" : "md"}>
              {t.text ? (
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
              ) : (
                streaming && i === turns.length - 1 && <span className="thinking" aria-label="Thinking" />
              )}
            </div>
          ),
        )}
      </div>
      <div className="flex items-center justify-end gap-1 px-2 pb-2">
        <button className="icon-btn" onClick={onSave} title="Save note" disabled={streaming}>
          <NotebookPen size={15} />
        </button>
        <button className="icon-btn" onClick={copy} title="Copy answer" disabled={!last}>
          {copied ? <Check size={15} /> : <Copy size={15} />}
        </button>
      </div>
    </div>
  );
}
