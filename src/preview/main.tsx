// Dev-only: the overlay in a normal browser, over a fake desktop, with the
// Tauri backend mocked. `npm run dev`, then open /preview.html?state=answer
// (states: idle, hover, select, answer). Used to check the look offscreen.
import { emit } from "@tauri-apps/api/event";
import { mockIPC } from "@tauri-apps/api/mocks";
import ReactDOM from "react-dom/client";
import { Overlay } from "../Overlay";
import "../index.css";
import { fakeDesktop } from "./desktop";

const state = new URLSearchParams(location.search).get("state") ?? "idle";
const W = innerWidth;
const H = innerHeight;
const ANSWER = `This is a **React effect** that re-runs whenever \`turns\` changes and scrolls the card to the bottom.

- \`useRef\` holds the scroll container
- \`scrollTo\` with \`behavior: "smooth"\` animates it

\`\`\`ts
body.current?.scrollTo({ top: body.current.scrollHeight });
\`\`\`
`;

mockIPC(
  (cmd) => {
    if (cmd === "ask" && state === "answer") {
      setTimeout(() => {
        const words = ANSWER.split(/(?<= )/);
        words.forEach((w, i) => setTimeout(() => emit("oma-ai://claude", { session: 1, kind: "delta", text: w }), i * 12));
        setTimeout(() => emit("oma-ai://claude", { session: 1, kind: "done", text: "" }), words.length * 12 + 50);
      }, 150);
    }
    return null;
  },
  { shouldMockEvents: true },
);
const bg = fakeDesktop(W, H);
(window as unknown as { __TAURI_INTERNALS__: { convertFileSrc: () => string } }).__TAURI_INTERNALS__.convertFileSrc = () => bg;

// No StrictMode here: Tauri's mocked events don't unsubscribe the extra
// listener StrictMode's double effects add, which would double every delta.
ReactDOM.createRoot(document.getElementById("root")!).render(<Overlay />);

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const pointer = (type: string, x: number, y: number) =>
  document.querySelector("[data-testid=selection-layer]")!.dispatchEvent(
    new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0, pointerId: 1 }),
  );

(async () => {
  await wait(300);
  await emit("oma-ai://open", {
    session: 1,
    width: W,
    height: H,
    windows: [
      { x: 80, y: 90, w: 860, h: 640, title: "editor", class: "dev.zed.Zed" },
      { x: 980, y: 90, w: 860, h: 640, title: "browser", class: "google-chrome" },
    ],
  });
  await wait(400);
  if (state === "hover") pointer("pointermove", 500, 400);
  if (state === "select" || state === "answer") {
    pointer("pointerdown", 140, 250);
    for (let i = 1; i <= 10; i++) pointer("pointermove", 140 + i * 56, 250 + i * 22);
    pointer("pointerup", 700, 470);
  }
  if (state === "answer") {
    await wait(200);
    const input = document.querySelector<HTMLInputElement>("input[aria-label='Ask Oma AI']")!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "what does this code do?");
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await wait(50);
    input.form!.requestSubmit();
  }
})();
