import { ArrowUp, Globe, Languages, Lightbulb, NotebookPen, ScanText } from "lucide-react";
import { forwardRef, useImperativeHandle, useRef, useState } from "react";

export type Action = "explain" | "translate" | "copy-text" | "search" | "save";

type Props = {
  hasSelection: boolean;
  busy: boolean;
  following: boolean;
  onAsk: (q: string) => void;
  onAction: (a: Action) => void;
};

const actions: { id: Action; label: string; icon: typeof Globe }[] = [
  { id: "explain", label: "Explain", icon: Lightbulb },
  { id: "translate", label: "Translate", icon: Languages },
  { id: "copy-text", label: "Copy text", icon: ScanText },
  { id: "search", label: "Search", icon: Globe },
  { id: "save", label: "Save", icon: NotebookPen },
];

/** Lets the overlay send typing to the box from anywhere on screen. */
export type AskBarHandle = {
  focus: () => void;
  /** Appends text and focuses the box, caret at the end. */
  type: (text: string) => void;
  isFocused: () => boolean;
};

export const AskBar = forwardRef<AskBarHandle, Props>(function AskBar(
  { hasSelection, busy, following, onAsk, onAction },
  ref,
) {
  const [q, setQ] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => ({
    focus: () => input.current?.focus(),
    type: (text) => {
      setQ((cur) => cur + text);
      input.current?.focus();
    },
    isFocused: () => document.activeElement === input.current,
  }));
  const submit = () => {
    if (!q.trim() || busy) return;
    onAsk(q.trim());
    setQ("");
  };
  const placeholder = following
    ? "Ask a follow-up…"
    : hasSelection
      ? "Ask about the selection…"
      : "Drag to select an area, click a window, or ask about the whole screen…";

  return (
    <div className="askbar absolute bottom-8 left-1/2 flex w-[min(680px,calc(100vw-48px))] -translate-x-1/2 flex-col items-center gap-3"
      onPointerDown={(e) => e.stopPropagation()}>
      <div className="flex flex-wrap justify-center gap-2">
        {actions.map(({ id, label, icon: Icon }) => (
          <button key={id} className="chip" onClick={() => onAction(id)} disabled={busy && id !== "copy-text"}>
            <Icon size={14} />
            {label}
          </button>
        ))}
      </div>
      <form
        className="bar flex w-full items-center gap-2 py-2 pr-2 pl-5"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <span className="spark" aria-hidden />
        <input
          ref={input}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={placeholder}
          className="min-w-0 flex-1 bg-transparent py-2 text-[15px] outline-none"
          aria-label="Ask Oma AI"
        />
        <button type="submit" className="send" disabled={!q.trim() || busy} aria-label="Ask">
          <ArrowUp size={18} />
        </button>
      </form>
    </div>
  );
});
