import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const handlers: Record<string, (e: { payload: unknown }) => void> = {};
const invoke = vi.fn(async (..._args: unknown[]): Promise<unknown> => undefined);

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(async (name: string, cb: (e: { payload: unknown }) => void) => {
    handlers[name] = cb;
    return () => delete handlers[name];
  }),
}));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...a: unknown[]) => invoke(...a),
  convertFileSrc: (p: string, proto: string) => `${proto}://localhost/${p}`,
}));

import { Overlay } from "./Overlay";

const emit = (name: string, payload: unknown) => act(() => handlers[name]?.({ payload }));

const open = () =>
  emit("oma-ai://open", {
    session: 7,
    width: window.innerWidth * 2,
    height: window.innerHeight * 2,
    windows: [{ x: 0, y: 0, w: 500, h: 400, title: "term", class: "kitty" }],
    theme: { mode: "dark", colors: { accent: "#ff0000" }, radius: 8 },
  });

function drag(layer: Element, pts: [number, number][]) {
  fireEvent.pointerDown(layer, { button: 0, clientX: pts[0][0], clientY: pts[0][1], pointerId: 1 });
  for (const [x, y] of pts.slice(1)) fireEvent.pointerMove(layer, { clientX: x, clientY: y, pointerId: 1 });
  const [x, y] = pts[pts.length - 1];
  fireEvent.pointerUp(layer, { clientX: x, clientY: y, pointerId: 1 });
}

describe("Overlay", () => {
  beforeEach(() => invoke.mockClear());

  it("renders nothing until opened, then the frozen screenshot", async () => {
    const { container } = render(<Overlay />);
    await act(async () => {});
    expect(container.firstChild).toBeNull();
    open();
    expect(container.querySelector("img")?.getAttribute("src")).toBe("shot://localhost/7");
    expect(document.documentElement.style.getPropertyValue("--g-accent")).toBe("#ff0000");
  });

  it("asks about a dragged rectangle in screenshot pixels, then follows up without re-sending it", async () => {
    render(<Overlay />);
    await act(async () => {});
    open();
    drag(screen.getByTestId("selection-layer"), [[100, 100], [180, 150], [234, 224]]);
    expect(screen.getByText("268 × 248")).toBeInTheDocument();
    const input = screen.getByLabelText("Ask Oma AI");
    expect(input).toHaveAttribute("placeholder", "Ask about the selection…");

    await userEvent.type(input, "what is this?{enter}");
    const [cmd, args] = invoke.mock.calls.find((c) => c[0] === "ask")!;
    expect(cmd).toBe("ask");
    expect(args).toEqual({ session: 7, question: "what is this?", rect: { x: 200, y: 200, w: 268, h: 248 }, attach: true });

    emit("oma-ai://claude", { session: 7, kind: "delta", text: "A **cat**" });
    emit("oma-ai://claude", { session: 6, kind: "delta", text: " (stale)" });
    emit("oma-ai://claude", { session: 7, kind: "done", text: "" });
    expect(screen.getByText("cat").tagName).toBe("STRONG");
    expect(screen.queryByText(/stale/)).toBeNull();

    invoke.mockClear();
    await userEvent.type(screen.getByLabelText("Ask Oma AI"), "what breed?{enter}");
    expect(invoke.mock.calls.find((c) => c[0] === "ask")![1]).toMatchObject({ attach: false });
  });

  it("selects the window under a click, and Esc clears then closes", async () => {
    render(<Overlay />);
    await act(async () => {});
    open();
    drag(screen.getByTestId("selection-layer"), [[50, 50]]);
    expect(screen.getByLabelText("Ask Oma AI")).toHaveAttribute("placeholder", "Ask about the selection…");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByLabelText("Ask Oma AI")).toHaveAttribute("placeholder", "Drag to select an area, click a window, or ask about the whole screen…");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(invoke).toHaveBeenCalledWith("close");
  });

  it("moves a selection by dragging inside it and resizes it from a handle", async () => {
    render(<Overlay />);
    await act(async () => {});
    open();
    const layer = screen.getByTestId("selection-layer");
    drag(layer, [[100, 100], [300, 200]]);
    drag(layer, [[200, 150], [250, 170]]); // inside: move by (50, 20)
    expect(screen.getByText("400 × 200")).toBeInTheDocument();
    drag(layer, [[350, 220], [450, 320]]); // bottom-right corner
    expect(screen.getByText("600 × 400")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Ask Oma AI"), "?{enter}");
    expect(invoke.mock.calls.find((c) => c[0] === "ask")![1]).toMatchObject({ rect: { x: 300, y: 240, w: 600, h: 400 } });
  });

  it("sends typing to the ask box even when it is not focused", async () => {
    render(<Overlay />);
    await act(async () => {});
    open();
    const box = screen.getByLabelText("Ask Oma AI");
    (document.activeElement as HTMLElement | null)?.blur();
    document.body.focus();
    expect(box).not.toHaveFocus();
    fireEvent.keyDown(window, { key: "w" });
    expect(box).toHaveFocus();
    expect(box).toHaveValue("w");
    await userEvent.keyboard("hat is this?{Enter}");
    expect(invoke.mock.calls.find((c) => c[0] === "ask")![1]).toMatchObject({ question: "what is this?" });

    // Shortcuts are left alone.
    (document.activeElement as HTMLElement).blur();
    fireEvent.keyDown(window, { key: "c", ctrlKey: true });
    expect(box).not.toHaveFocus();
  });

  it("shows errors from Claude in the card", async () => {
    render(<Overlay />);
    await act(async () => {});
    open();
    await userEvent.type(screen.getByLabelText("Ask Oma AI"), "hi{enter}");
    expect(invoke.mock.calls.find((c) => c[0] === "ask")![1]).toMatchObject({ rect: null, attach: true });
    emit("oma-ai://claude", { session: 7, kind: "exit", text: "Not logged in" });
    expect(screen.getByText("Not logged in")).toBeInTheDocument();
  });
});
