// Screenshot-style selection over the frozen screen: drag a rectangle, then
// resize it from its handles or drag it to move. Hovering shows the window
// under the cursor; a click selects that window. Outside the selection dims.
import { useRef, useState } from "react";
import {
  type Box,
  CURSORS,
  contains,
  type Handle,
  HANDLES,
  handleAt,
  handlePoint,
  isClick,
  moveBox,
  type Pt,
  rectFrom,
  resizeBox,
  type Size,
  toPx,
  windowAt,
} from "./lib/geometry";
import type { WindowBox } from "./lib/ipc";

type Props = {
  view: Size;
  shot: Size;
  sel: Box | null;
  windows: WindowBox[];
  onSelect: (sel: Box | null) => void;
};

type Drag =
  | { kind: "draw"; start: Pt; points: Pt[] }
  | { kind: "move"; start: Pt; orig: Box }
  | { kind: "resize"; handle: Handle; orig: Box };

const MIN = 8;

export function Selection({ view, shot, sel, windows, onSelect }: Props) {
  // The drag lives in refs so every pointer event sees the latest one, even
  // when events arrive faster than React re-renders; state mirrors it for drawing.
  const dragRef = useRef<Drag | null>(null);
  const liveRef = useRef<Box | null>(null);
  const [drag, setDragState] = useState<Drag | null>(null);
  const [live, setLiveState] = useState<Box | null>(null);
  const setDrag = (d: Drag | null) => {
    dragRef.current = d;
    setDragState(d);
  };
  const setLive = (b: Box | null) => {
    liveRef.current = b;
    setLiveState(b);
  };
  const [cursor, setCursor] = useState<Pt | null>(null);
  const svg = useRef<SVGSVGElement>(null);

  const point = (e: React.PointerEvent): Pt => ({ x: e.clientX, y: e.clientY });

  const down = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    try {
      svg.current?.setPointerCapture?.(e.pointerId); // keep the drag when the cursor leaves the window
    } catch {
      /* not a live pointer (synthetic events): the drag still works */
    }
    const p = point(e);
    const h = sel && handleAt(sel, p);
    if (sel && h) setDrag({ kind: "resize", handle: h, orig: sel });
    else if (sel && contains(sel, p)) setDrag({ kind: "move", start: p, orig: sel });
    else setDrag({ kind: "draw", start: p, points: [p] });
    setLive(null);
  };

  const move = (e: React.PointerEvent) => {
    const p = point(e);
    setCursor(p);
    const drag = dragRef.current;
    if (!drag) return;
    if (drag.kind === "draw") {
      drag.points.push(p);
      setLive(rectFrom(drag.start, p));
    } else if (drag.kind === "move") {
      setLive(moveBox(drag.orig, p.x - drag.start.x, p.y - drag.start.y, view));
    } else {
      setLive(resizeBox(drag.orig, drag.handle, p, view));
    }
  };

  const up = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const p = point(e);
    const live = liveRef.current;
    setDrag(null);
    setLive(null);
    if (d.kind === "draw") {
      if (isClick([...d.points, p])) {
        const w = windowAt(windows, p);
        onSelect(w ? { x: w.x, y: w.y, w: w.w, h: w.h } : null);
      } else {
        const b = rectFrom(d.start, p);
        onSelect(b.w >= MIN && b.h >= MIN ? b : null);
      }
    } else if (live && live.w >= MIN && live.h >= MIN) {
      onSelect(live);
    }
  };

  const box = live ?? (drag?.kind === "draw" ? null : sel);
  const hoverWin = !box && !drag && cursor ? windowAt(windows, cursor) : undefined;
  const pointer = (() => {
    if (drag?.kind === "move") return "grabbing";
    if (drag?.kind === "resize") return CURSORS[drag.handle];
    if (!drag && sel && cursor) {
      const h = handleAt(sel, cursor);
      if (h) return CURSORS[h];
      if (contains(sel, cursor)) return "grab";
    }
    return "crosshair";
  })();

  return (
    <svg
      ref={svg}
      className="absolute inset-0 h-full w-full touch-none"
      style={{ cursor: pointer }}
      width={view.w}
      height={view.h}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerLeave={() => !drag && setCursor(null)}
      data-testid="selection-layer"
    >
      <defs>
        <filter id="corner-glow" x="-50%" y="-50%" width="200%" height="200%">
          <feDropShadow dx="0" dy="0" stdDeviation="3.5" floodColor="#d97757" floodOpacity="0.9" />
        </filter>
        <mask id="hole">
          <rect width="100%" height="100%" fill="white" />
          {box && <rect x={box.x} y={box.y} width={box.w} height={box.h} fill="black" />}
        </mask>
      </defs>
      <rect width="100%" height="100%" className={box ? "dim strong" : "dim"} mask="url(#hole)" />

      {!box && !drag && cursor && (
        <g className="guides" aria-hidden>
          <line x1={0} x2={view.w} y1={cursor.y} y2={cursor.y} />
          <line x1={cursor.x} x2={cursor.x} y1={0} y2={view.h} />
        </g>
      )}

      {hoverWin && (
        <g className="hover-win" key={`${hoverWin.x},${hoverWin.y}`}>
          <rect x={hoverWin.x + 1} y={hoverWin.y + 1} width={hoverWin.w - 2} height={hoverWin.h - 2} rx={10} />
          {hoverWin.class && (
            <Tag x={hoverWin.x + 12} y={hoverWin.y + 12} text={`Click to select ${appName(hoverWin.class)}`} />
          )}
        </g>
      )}

      {box && (
        <Frame
          key={drag ? "live" : `${box.x},${box.y},${box.w},${box.h}`}
          box={box}
          label={sizeLabel(box, view, shot)}
          showHandles={!drag || drag.kind !== "draw"}
          settle={!drag}
        />
      )}
    </svg>
  );
}

function sizeLabel(b: Box, view: Size, shot: Size) {
  const px = toPx(b, view, shot);
  return `${Math.round(px.w)} × ${Math.round(px.h)}`;
}

/** "com.mitchellh.ghostty" → "Ghostty". */
function appName(cls: string) {
  const last = cls.split(".").pop() ?? cls;
  return last.charAt(0).toUpperCase() + last.slice(1);
}

/** A small glass pill with an orange dot, for sizes and window names. */
function Tag({ x, y, text }: { x: number; y: number; text: string }) {
  const w = text.length * 6.9 + 30;
  return (
    <g className="tag">
      <rect x={x} y={y} width={w} height={26} rx={13} />
      <circle className="tag-dot" cx={x + 13} cy={y + 13} r={3.5} />
      <text x={x + 23} y={y + 17}>{text}</text>
    </g>
  );
}

function Frame({ box, label, showHandles, settle }: { box: Box; label: string; showHandles: boolean; settle: boolean }) {
  const arm = Math.min(24, box.w / 3, box.h / 3);
  const r = Math.min(8, arm / 2);
  const { x, y, w, h } = box;
  const corners = [
    `M${x} ${y + arm} V${y + r} Q${x} ${y} ${x + r} ${y} H${x + arm}`,
    `M${x + w - arm} ${y} H${x + w - r} Q${x + w} ${y} ${x + w} ${y + r} V${y + arm}`,
    `M${x + w} ${y + h - arm} V${y + h - r} Q${x + w} ${y + h} ${x + w - r} ${y + h} H${x + w - arm}`,
    `M${x + arm} ${y + h} H${x + r} Q${x} ${y + h} ${x} ${y + h - r} V${y + h - arm}`,
  ];
  const tagY = y >= 36 ? y - 34 : y + 8;
  return (
    <g className={settle ? "sel-in" : undefined}>
      <rect x={x} y={y} width={w} height={h} className="sel-frame" />
      <g filter="url(#corner-glow)">
        {corners.map((d) => (
          <path key={d} d={d} className="sel-corner" />
        ))}
      </g>
      {showHandles &&
        HANDLES.filter((hd) => hd.length === 1).map((hd) => {
          const p = handlePoint(box, hd);
          return <circle key={hd} cx={p.x} cy={p.y} r={4} className="sel-handle" />;
        })}
      <Tag x={x} y={tagY} text={label} />
    </g>
  );
}
