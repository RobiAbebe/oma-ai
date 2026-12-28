import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import type { Box } from "./geometry";

export type WindowBox = Box & { title: string; class: string };
export type OpenInfo = { session: number; width: number; height: number; windows: WindowBox[] };
export type ClaudeEvent = { session: number; kind: "delta" | "done" | "error" | "exit"; text: string };
export type Turn = { role: "user" | "assistant"; text: string; error?: boolean };

export const shotUrl = (session: number) => convertFileSrc(String(session), "shot");

export const api = {
  ready: (session: number) => invoke("ready", { session }),
  close: () => invoke("close"),
  ask: (session: number, question: string, rect: Box | null, attach: boolean) =>
    invoke("ask", { session, question, rect, attach }),
  copyText: (session: number, rect: Box | null) => invoke<string>("copy_text", { session, rect }),
  copy: (text: string) => invoke("copy", { text }),
  searchWeb: (session: number, rect: Box | null) => invoke("search_web", { session, rect }),
  saveNote: (session: number, rect: Box | null, turns: Turn[]) =>
    invoke<string>("save_note", { session, rect, turns: turns.map(({ role, text }) => ({ role, text })) }),
  openUrl: (url: string) => invoke("open_url", { url }),
};
