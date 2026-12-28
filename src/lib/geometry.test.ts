import { describe, expect, it } from "vitest";
import { bbox, handleAt, isClick, moveBox, placeCard, rectFrom, resizeBox, toPx, windowAt } from "./geometry";

const view = { w: 1920, h: 1080 };

describe("geometry", () => {
  it("pads the lasso box and keeps it on screen", () => {
    const b = bbox([{ x: 5, y: 100 }, { x: 300, y: 50 }, { x: 200, y: 400 }], 10, view);
    expect(b).toEqual({ x: 0, y: 40, w: 310, h: 370 });
  });

  it("scales CSS pixels to screenshot pixels on HiDPI", () => {
    expect(toPx({ x: 10, y: 20, w: 100, h: 50 }, view, { w: 3840, h: 2160 })).toEqual({ x: 20, y: 40, w: 200, h: 100 });
  });

  it("tells clicks from drags and builds rects either way round", () => {
    expect(isClick([{ x: 1, y: 1 }, { x: 4, y: 3 }])).toBe(true);
    expect(isClick([{ x: 1, y: 1 }, { x: 40, y: 3 }])).toBe(false);
    expect(rectFrom({ x: 50, y: 60 }, { x: 10, y: 20 })).toEqual({ x: 10, y: 20, w: 40, h: 40 });
  });

  it("finds the topmost window under a point", () => {
    const wins = [
      { x: 100, y: 100, w: 50, h: 50, title: "float" },
      { x: 0, y: 0, w: 960, h: 1080, title: "tiled" },
    ];
    expect(windowAt(wins, { x: 120, y: 120 })?.title).toBe("float");
    expect(windowAt(wins, { x: 10, y: 10 })?.title).toBe("tiled");
    expect(windowAt(wins, { x: 1500, y: 10 })).toBeUndefined();
  });

  it("puts the card beside the selection, else elsewhere, always on screen", () => {
    const card = { w: 420, h: 300 };
    expect(placeCard({ x: 100, y: 100, w: 200, h: 100 }, view, card, 120)).toEqual({ x: 316, y: 100 });
    expect(placeCard({ x: 1500, y: 100, w: 400, h: 100 }, view, card, 120)).toEqual({ x: 1064, y: 100 });
    const p = placeCard({ x: 0, y: 0, w: 1920, h: 1080 }, view, card, 120);
    expect(p.x).toBeGreaterThanOrEqual(0);
    expect(p.y + card.h).toBeLessThanOrEqual(1080 - 120);
    expect(placeCard(null, view, card, 120)).toEqual({ x: 750, y: 644 });
  });

  it("finds handles, corners first, and edges along their length", () => {
    const b = { x: 100, y: 100, w: 200, h: 100 };
    expect(handleAt(b, { x: 104, y: 97 })).toBe("nw");
    expect(handleAt(b, { x: 200, y: 200 })).toBe("s");
    expect(handleAt(b, { x: 299, y: 130 })).toBe("e");
    expect(handleAt(b, { x: 200, y: 150 })).toBeNull();
  });

  it("resizes from a handle and flips past the opposite side", () => {
    const b = { x: 100, y: 100, w: 200, h: 100 };
    expect(resizeBox(b, "se", { x: 400, y: 300 }, view)).toEqual({ x: 100, y: 100, w: 300, h: 200 });
    expect(resizeBox(b, "e", { x: 50, y: 999 }, view)).toEqual({ x: 50, y: 100, w: 50, h: 100 });
    expect(resizeBox(b, "nw", { x: -20, y: -20 }, view)).toEqual({ x: 0, y: 0, w: 300, h: 200 });
  });

  it("moves a box but keeps it on screen", () => {
    const b = { x: 100, y: 100, w: 200, h: 100 };
    expect(moveBox(b, 50, -20, view)).toEqual({ x: 150, y: 80, w: 200, h: 100 });
    expect(moveBox(b, 5000, -500, view)).toEqual({ x: 1720, y: 0, w: 200, h: 100 });
  });
});
