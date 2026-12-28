// The whole overlay: frozen screenshot, selection layer, ask bar and answer
// card. One "session" per open; events from older sessions are ignored.
import { listen } from "@tauri-apps/api/event";
import { CircleAlert, CircleCheck } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AnswerCard } from "./AnswerCard";
import { type Action, AskBar, type AskBarHandle } from "./AskBar";
import { type Box, placeCard, toPx } from "./lib/geometry";
import { api, type ClaudeEvent, type OpenInfo, shotUrl, type Turn } from "./lib/ipc";
import { Selection } from "./Selection";

const CARD_W = 460;
const BOTTOM = 160; // room kept for the ask bar and chips

const PROMPTS: Partial<Record<Action, string>> = {
  explain: "Explain this.",
  translate: "Translate the text in this into English.",
};

function useView() {
  const [view, setView] = useState({ w: window.innerWidth, h: window.innerHeight });
  useEffect(() => {
    const on = () => setView({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return view;
}

export function Overlay() {
  const view = useView();
  const [info, setInfo] = useState<OpenInfo | null>(null);
  const [sel, setSel] = useState<Box | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [sentFor, setSentFor] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null);
  const [cardH, setCardH] = useState(240);
  const [loaded, setLoaded] = useState(false);
  const input = useRef<AskBarHandle>(null);
  const session = info?.session ?? 0;

  const reset = () => {
    setSel(null);
    setLoaded(false);
    setTurns([]);
    setStreaming(false);
    setSentFor(null);
    setToast(null);
  };

  useEffect(() => {
    const un = [
      listen<OpenInfo>("oma-ai://open", (e) => {
        reset();
        setInfo(e.payload);
      }),
      listen("oma-ai://closed", () => {
        reset();
        setInfo(null);
      }),
      listen<ClaudeEvent>("oma-ai://claude", (e) => {
        const ev = e.payload;
        setInfo((cur) => {
          if (cur?.session !== ev.session) return cur;
          if (ev.kind === "delta") {
            setTurns((t) => appendToLast(t, ev.text));
          } else if (ev.kind === "done") {
            setStreaming(false);
          } else {
            setStreaming(false);
            setTurns((t) => [...dropEmptyLast(t), { role: "assistant", text: ev.text, error: true }]);
          }
          return cur;
        });
      }),
    ];
    return () => un.forEach((p) => p.then((f) => f()));
  }, []);

  const flash = (text: string, error = false) => {
    setToast({ text, error });
    setTimeout(() => setToast((t) => (t?.text === text ? null : t)), 2400);
  };

  const pxRect = () => (sel && info ? toPx(sel, view, { w: info.width, h: info.height }) : null);

  const ask = useCallback(
    (question: string) => {
      if (!info || streaming) return;
      const key = sel ? JSON.stringify(sel) : "full";
      const attach = key !== sentFor;
      setTurns((t) => [...t, { role: "user", text: question }, { role: "assistant", text: "" }]);
      setStreaming(true);
      setSentFor(key);
      api.ask(info.session, question, pxRect(), attach).catch((e) => {
        setStreaming(false);
        setTurns((t) => [...dropEmptyLast(t), { role: "assistant", text: String(e), error: true }]);
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [info, sel, sentFor, streaming, view],
  );

  const save = async () => {
    try {
      const path = await api.saveNote(session, pxRect(), turns.filter((t) => !t.error));
      flash(`Saved to ${path.replace(/^\/home\/[^/]+/, "~")}`);
    } catch (e) {
      flash(String(e), true);
    }
  };

  const action = async (a: Action) => {
    const prompt = PROMPTS[a];
    if (prompt) return ask(prompt);
    try {
      if (a === "copy-text") {
        const text = await api.copyText(session, pxRect());
        flash(`Copied ${text.length} characters`);
      } else if (a === "search") {
        await api.searchWeb(session, pxRect());
      } else if (a === "save") {
        await save();
      }
    } catch (e) {
      flash(String(e), true);
    }
  };

  // Esc clears a selection that has no conversation yet, otherwise closes.
  // Any other typing goes to the ask box, wherever the focus was.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (sel && turns.length === 0) setSel(null);
        else close();
        return;
      }
      const bar = input.current;
      if (!bar || bar.isFocused() || e.isComposing) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "v") {
        bar.focus(); // the paste then lands in the box
      } else if (e.ctrlKey || e.metaKey || e.altKey) {
        return;
      } else if (e.key.length === 1) {
        e.preventDefault();
        bar.type(e.key);
      } else if (e.key === "Backspace" || e.key === "Enter") {
        e.preventDefault();
        bar.focus();
      }
    };
    // When the overlay gets the keyboard, so does the box.
    const onFocus = () => input.current?.focus();
    window.addEventListener("keydown", onKey);
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("focus", onFocus);
    };
  }, [sel, turns.length]);

  // Empty the page before the daemon hides it, so no stale frame is kept.
  const close = () => {
    setInfo(null);
    reset();
    api.close();
  };

  if (!info) return null;

  const cardAt = placeCard(sel, view, { w: CARD_W, h: cardH }, BOTTOM);

  return (
    <div className={loaded ? "fixed inset-0 overflow-hidden" : "fixed inset-0 overflow-hidden invisible"} data-session={info.session}>
      <img
        key={info.session}
        src={shotUrl(info.session)}
        alt=""
        draggable={false}
        className="absolute inset-0 h-full w-full select-none"
        onLoad={() => {
          // Until now the window is transparent and the live screen shows
          // through; the frozen copy replaces it pixel for pixel.
          setLoaded(true);
          api.ready(info.session);
          input.current?.focus();
        }}
      />
      <div className={streaming ? "edge-glow busy" : "edge-glow"} aria-hidden />
      <Selection
        view={view}
        shot={{ w: info.width, h: info.height }}
        sel={sel}
        windows={info.windows}
        onSelect={(b) => {
          setSel(b);
          input.current?.focus();
        }}
      />
      {turns.length > 0 && (
        <AnswerCard
          turns={turns}
          streaming={streaming}
          at={cardAt}
          width={CARD_W}
          maxHeight={Math.min(view.h * 0.6, view.h - BOTTOM - 32)}
          onSize={setCardH}
          onSave={save}
        />
      )}
      <AskBar
        ref={input}
        hasSelection={!!sel}
        busy={streaming}
        following={turns.length > 0}
        onAsk={ask}
        onAction={action}
      />
      {toast && (
        <div key={toast.text} className={toast.error ? "toast glass error" : "toast glass"} role="status">
          {toast.error ? <CircleAlert size={16} /> : <CircleCheck size={16} />}
          {toast.text}
        </div>
      )}
    </div>
  );
}

function appendToLast(turns: Turn[], text: string): Turn[] {
  const last = turns[turns.length - 1];
  if (!last || last.role !== "assistant" || last.error) return [...turns, { role: "assistant", text }];
  return [...turns.slice(0, -1), { ...last, text: last.text + text }];
}

function dropEmptyLast(turns: Turn[]): Turn[] {
  const last = turns[turns.length - 1];
  return last && last.role === "assistant" && !last.text ? turns.slice(0, -1) : turns;
}
