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
  const [drag, setDrag] = useState<Drag | null>(null);
  const [live, setLive] = useState<Box | null>(null);
  const [cursor, setCursor] = useState<Pt | null>(null);
  const svg = useRef<SVGSVGElement>(null);

  const point = (e: React.PointerEvent): Pt => ({ x: e.clientX, y: e.clientY });

  const down = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    svg.current?.setPointerCapture?.(e.pointerId);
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
    if (!drag) return;
    const p = point(e);
    const d = drag;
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
        <g className="hover-win">
          <rect x={hoverWin.x + 1} y={hoverWin.y + 1} width={hoverWin.w - 2} height={hoverWin.h - 2} />
          {hoverWin.class && (
            <text x={hoverWin.x + 12} y={hoverWin.y + 24}>
              Click to select {hoverWin.class.split(".").pop()}
            </text>
          )}
        </g>
      )}

      {box && <Frame box={box} label={sizeLabel(box, view, shot)} showHandles={!drag || drag.kind !== "draw"} />}
    </svg>
  );
}

function sizeLabel(b: Box, view: Size, shot: Size) {
  const px = toPx(b, view, shot);
  return `${Math.round(px.w)} × ${Math.round(px.h)}`;
}

function Frame({ box, label, showHandles }: { box: Box; label: string; showHandles: boolean }) {
  const arm = Math.min(22, box.w / 3, box.h / 3);
  const corners = [
    `M${box.x} ${box.y + arm} V${box.y} H${box.x + arm}`,
    `M${box.x + box.w - arm} ${box.y} H${box.x + box.w} V${box.y + arm}`,
    `M${box.x + box.w} ${box.y + box.h - arm} V${box.y + box.h} H${box.x + box.w - arm}`,
    `M${box.x + arm} ${box.y + box.h} H${box.x} V${box.y + box.h - arm}`,
  ];
  const labelW = label.length * 7.4 + 16;
  const labelY = box.y >= 30 ? box.y - 28 : box.y + 6;
  return (
    <g>
      <rect x={box.x} y={box.y} width={box.w} height={box.h} className="sel-frame" />
      {corners.map((d) => (
        <path key={d} d={d} className="sel-corner" />
      ))}
      {showHandles &&
        HANDLES.map((h) => {
          const p = handlePoint(box, h);
          return <circle key={h} cx={p.x} cy={p.y} r={h.length === 2 ? 0 : 4} className="sel-handle" />;
        })}
      <g className="size-label">
        <rect x={box.x} y={labelY} width={labelW} height={22} rx={6} />
        <text x={box.x + 8} y={labelY + 15}>{label}</text>
      </g>
    </g>
  );
}
