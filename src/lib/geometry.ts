// Pure geometry for the overlay: selection boxes, CSS px → screenshot px,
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

export type Handle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";
export const HANDLES: Handle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];

/** Where a handle sits on the box. */
export function handlePoint(b: Box, h: Handle): Pt {
  const x = h.includes("w") ? b.x : h.includes("e") ? b.x + b.w : b.x + b.w / 2;
  const y = h.startsWith("n") ? b.y : h.startsWith("s") ? b.y + b.h : b.y + b.h / 2;
  return { x, y };
}

/** The handle under the point, corners first, within `tol` pixels. */
export function handleAt(b: Box, p: Pt, tol = 10): Handle | null {
  const order: Handle[] = ["nw", "ne", "se", "sw", "n", "e", "s", "w"];
  for (const h of order) {
    const q = handlePoint(b, h);
    if (Math.abs(p.x - q.x) <= tol && Math.abs(p.y - q.y) <= tol) return h;
  }
  // Edges anywhere along their length.
  const inY = p.y > b.y && p.y < b.y + b.h;
  const inX = p.x > b.x && p.x < b.x + b.w;
  if (inY && Math.abs(p.x - b.x) <= tol / 2) return "w";
  if (inY && Math.abs(p.x - (b.x + b.w)) <= tol / 2) return "e";
  if (inX && Math.abs(p.y - b.y) <= tol / 2) return "n";
  if (inX && Math.abs(p.y - (b.y + b.h)) <= tol / 2) return "s";
  return null;
}

/** The box with one handle dragged to `p`; it flips cleanly past the other side. */
export function resizeBox(b: Box, h: Handle, p: Pt, view: Size): Box {
  let x0 = b.x, y0 = b.y, x1 = b.x + b.w, y1 = b.y + b.h;
  if (h.includes("w")) x0 = p.x;
  if (h.includes("e")) x1 = p.x;
  if (h.startsWith("n")) y0 = p.y;
  if (h.startsWith("s")) y1 = p.y;
  return clampBox(rectFrom({ x: x0, y: y0 }, { x: x1, y: y1 }), view);
}

/** The box moved by (dx, dy), stopping at the screen edges. */
export function moveBox(b: Box, dx: number, dy: number, view: Size): Box {
  const x = Math.max(0, Math.min(view.w - b.w, b.x + dx));
  const y = Math.max(0, Math.min(view.h - b.h, b.y + dy));
  return { ...b, x, y };
}

export const CURSORS: Record<Handle, string> = {
  nw: "nwse-resize", se: "nwse-resize", ne: "nesw-resize", sw: "nesw-resize",
  n: "ns-resize", s: "ns-resize", e: "ew-resize", w: "ew-resize",
};
