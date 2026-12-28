// The frozen screen's dim layer: draw a lasso (or Shift-drag a rectangle, or
// click a window) to select; the selection stays bright, the rest dims.
import { useRef, useState } from "react";
import { bbox, type Box, isClick, lassoPath, type Pt, rectFrom, type Size, windowAt } from "./lib/geometry";
import type { WindowBox } from "./lib/ipc";

type Props = {
  view: Size;
  sel: Box | null;
  windows: WindowBox[];
  onSelect: (sel: Box | null, outline: Pt[] | null) => void;
  outline: Pt[] | null;
};

export function Selection({ view, sel, windows, onSelect, outline }: Props) {
  const [drawing, setDrawing] = useState<Pt[] | null>(null);
  const rectMode = useRef(false);

  const point = (e: React.PointerEvent): Pt => ({ x: e.clientX, y: e.clientY });

  const down = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    (e.target as Element).setPointerCapture(e.pointerId);
    rectMode.current = e.shiftKey;
    setDrawing([point(e)]);
  };
  const move = (e: React.PointerEvent) => {
    if (!drawing) return;
    const p = point(e);
    const last = drawing[drawing.length - 1];
    if (Math.hypot(p.x - last.x, p.y - last.y) < 3) return;
    setDrawing(rectMode.current ? [drawing[0], p] : [...drawing, p]);
  };
  const up = (e: React.PointerEvent) => {
    if (!drawing) return;
    const pts = [...drawing, point(e)];
    setDrawing(null);
    if (isClick(pts)) {
      const w = windowAt(windows, pts[0]);
      onSelect(w ? { x: w.x, y: w.y, w: w.w, h: w.h } : null, null);
    } else if (rectMode.current) {
      onSelect(rectFrom(pts[0], pts[pts.length - 1]), null);
    } else {
      onSelect(bbox(pts, 12, view), pts);
    }
  };

  const live = drawing && drawing.length > 1 ? drawing : null;
  const liveRect = live && rectMode.current ? rectFrom(live[0], live[live.length - 1]) : null;

  return (
    <svg
      className="absolute inset-0 h-full w-full cursor-crosshair touch-none"
      width={view.w}
      height={view.h}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      data-testid="selection-layer"
    >
      <defs>
        <mask id="hole">
          <rect width="100%" height="100%" fill="white" />
          {sel && !live && <rect x={sel.x} y={sel.y} width={sel.w} height={sel.h} rx={14} fill="black" />}
        </mask>
        <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="4" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <rect width="100%" height="100%" fill="black" opacity={sel || live ? 0.5 : 0.28} mask="url(#hole)" className="dim" />
      {sel && !live && (
        <rect x={sel.x} y={sel.y} width={sel.w} height={sel.h} rx={14} className="sel-frame" filter="url(#glow)" />
      )}
      {outline && sel && !live && <path d={lassoPath(outline)} className="lasso faded" />}
      {live && !liveRect && <path d={lassoPath(live, false)} className="lasso" filter="url(#glow)" />}
      {liveRect && <rect x={liveRect.x} y={liveRect.y} width={liveRect.w} height={liveRect.h} rx={14} className="lasso" filter="url(#glow)" />}
    </svg>
  );
}
