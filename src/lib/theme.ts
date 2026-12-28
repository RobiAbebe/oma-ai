import type { Theme } from "./ipc";

/** The Omarchy palette as CSS variables on :root. */
export function applyTheme(t: Theme, root: HTMLElement = document.documentElement) {
  const c = t.colors;
  const set = (k: string, v: string | undefined) => v && root.style.setProperty(k, v);
  set("--g-bg", c.background);
  set("--g-fg", c.foreground);
  set("--g-accent", c.accent);
  set("--g-red", c.red);
  set("--g-green", c.green);
  set("--g-selection", c.selection);
  root.style.setProperty("--g-radius", `${Math.max(t.radius, 0)}px`);
  root.style.colorScheme = t.mode === "light" ? "light" : "dark";
}
