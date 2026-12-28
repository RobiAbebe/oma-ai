// Pure geometry for the overlay: lasso → box, CSS px → screenshot px,
// window hit tests and where to put the answer card.

export type Pt = { x: number; y: number };
export type Box = { x: number; y: number; w: number; h: number };
export type Size = { w: number; h: number };

export function clampBox(b: Box, view: Size): Box {
  const x0 = Math.max(0, Math.min(view.w, b.x));
  const y0 = Math.max(0, Math.min(view.h, b.y));
  const x1 = Math.max(0, Math.min(view.w, b.x + b.w));
  const y1 = Math.max(0, Math.min(view.h, b.y + b.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** The bounding box of a lasso, padded, kept inside the view. */
export function bbox(points: Pt[], pad: number, view: Size): Box {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const x = Math.min(...xs) - pad;
  const y = Math.min(...ys) - pad;
  return clampBox({ x, y, w: Math.max(...xs) + pad - x, h: Math.max(...ys) + pad - y }, view);
}

export function rectFrom(a: Pt, b: Pt): Box {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
}

/** A press that barely moved is a click (select the window under it). */
export function isClick(points: Pt[]): boolean {
  if (points.length === 0) return true;
  const b = bbox(points, 0, { w: Infinity, h: Infinity });
  return b.w < 6 && b.h < 6;
}

/** CSS pixels → screenshot pixels (HiDPI: the screenshot is larger). */
export function toPx(b: Box, view: Size, shot: Size): Box {
  const kx = shot.w / view.w;
  const ky = shot.h / view.h;
  return { x: b.x * kx, y: b.y * ky, w: b.w * kx, h: b.h * ky };
}

export function contains(b: Box, p: Pt): boolean {
  return p.x >= b.x && p.y >= b.y && p.x < b.x + b.w && p.y < b.y + b.h;
}

/** The topmost window under the point; windows come topmost first. */
export function windowAt<T extends Box>(windows: T[], p: Pt): T | undefined {
  return windows.find((w) => contains(w, p));
}

/**
 * Where the answer card goes: beside the selection (right, then left), else
 * below or above it, always inside the view and clear of the bottom bar.
 * With no selection it sits centred above the bar.
 */
export function placeCard(sel: Box | null, view: Size, card: Size, bottomReserved: number, gap = 16): Pt {
  const maxY = view.h - bottomReserved - card.h - gap;
  const clampX = (x: number) => Math.max(gap, Math.min(view.w - card.w - gap, x));
  const clampY = (y: number) => Math.max(gap, Math.min(maxY, y));
  if (!sel) return { x: clampX((view.w - card.w) / 2), y: clampY(maxY) };
  if (sel.x + sel.w + gap + card.w + gap <= view.w) return { x: sel.x + sel.w + gap, y: clampY(sel.y) };
  if (sel.x - gap - card.w >= gap) return { x: sel.x - gap - card.w, y: clampY(sel.y) };
  if (sel.y + sel.h + gap + card.h <= view.h - bottomReserved - gap) return { x: clampX(sel.x), y: sel.y + sel.h + gap };
  if (sel.y - gap - card.h >= gap) return { x: clampX(sel.x), y: sel.y - gap - card.h };
  return { x: clampX(view.w - card.w - gap), y: clampY(gap) };
}

/** A smooth SVG path through the lasso points, closed. */
export function lassoPath(points: Pt[], close = true): string {
  if (points.length === 0) return "";
  const [first, ...rest] = points;
  let d = `M${first.x.toFixed(1)} ${first.y.toFixed(1)}`;
  for (let i = 0; i < rest.length; i++) {
    const p = rest[i];
    const prev = i === 0 ? first : rest[i - 1];
    d += ` Q${prev.x.toFixed(1)} ${prev.y.toFixed(1)} ${((prev.x + p.x) / 2).toFixed(1)} ${((prev.y + p.y) / 2).toFixed(1)}`;
  }
  return close ? d + " Z" : d;
}
