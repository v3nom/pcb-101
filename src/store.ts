// Progress lives in this browser only. Storage can be missing or refuse, so the app must work without it.
import type { Part } from "./engine/board";

export interface Saved {
  v: 1;
  done: Record<string, string>;            // lesson id -> date finished
  step: Record<string, number>;            // lesson id -> step last open
  answers: Record<string, number>;         // "lesson:question" -> first pick
  solved: Record<string, true>;            // "lesson:build"
  drafts: Record<string, Part[]>;          // half-built circuits
  symbols: boolean;
  volts: boolean;
  bringup: Record<string, boolean>;        // first power-up checklist
  bench: string;                           // the learner's own workbench circuit, encoded
}
const KEY = "pcb101";
const empty = (): Saved => ({ v: 1, done: {}, step: {}, answers: {}, solved: {}, drafts: {}, symbols: false, volts: false, bringup: {}, bench: "" });

function clean(x: unknown): Saved | null {
  if (!x || typeof x !== "object" || (x as Saved).v !== 1) return null;
  const s = { ...empty(), ...(x as Saved) };
  for (const k of ["done", "step", "answers", "solved", "drafts", "bringup"] as const)
    if (!s[k] || typeof s[k] !== "object") (s as any)[k] = {};
  if (typeof s.bench !== "string") s.bench = "";
  return s;
}

let state: Saved = (() => {
  try { return clean(JSON.parse(localStorage.getItem(KEY) ?? "null")) ?? empty(); } catch { return empty(); }
})();
const subs = new Set<() => void>();

export const get = () => state;
export function set(change: (s: Saved) => Partial<Saved>) {
  state = { ...state, ...change(state) };
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* carry on without saving */ }
  subs.forEach(f => f());
}
export function subscribe(f: () => void) { subs.add(f); return () => void subs.delete(f); }

export const exportText = () => JSON.stringify({ ...state, drafts: {} });
export function importText(t: string) {
  let s: Saved | null = null;
  try { s = clean(JSON.parse(t)); } catch { /* not ours */ }
  if (s) set(() => s!);
  return !!s;
}
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
