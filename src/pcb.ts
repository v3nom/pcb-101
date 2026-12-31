// A small circuit board editor on a grid: parts with pads, tracks on two layers, vias.
import type { FigureName } from "./ui/figures";

export type Cell = readonly [number, number];
export interface PcbPad { n: string; x: number; y: number; net: string }
export interface PcbPart {
  id: string; name: string; w: number; h: number; pads: PcbPad[];
  look?: "module" | "usb" | "chip" | "small" | "crystal";
  locked?: boolean;
  /** An antenna runs along the top side, before any turning. */
  antenna?: boolean;
}
/** layer 0 is the front (red), 1 the back (blue). */
export interface Track { net: string; layer: 0 | 1; wide: boolean; path: Cell[] }
export interface Via { x: number; y: number; net: string }
export interface PcbState { at: Record<string, Cell>; rot?: Record<string, number>; tracks: Track[]; vias: Via[] }
export interface PcbExercise {
  kind: "pcb";
  title: string;
  goal: string;
  figure?: FigureName;
  cols: number; rows: number;
  parts: PcbPart[];
  can: { move?: boolean; route?: boolean; back?: boolean; wide?: boolean };
  /** The whole back is ground, and ground vias reach it. */
  plane?: boolean;
  /** No copper here. */
  keepout?: { x: number; y: number; w: number; h: number; label: string };
  start: PcbState;
  checks: { label: string; test(c: PcbCtx): boolean; now?(c: PcbCtx): string | undefined }[];
  hints: string[];
  solution: PcbState;
  after: string;
}
export const ck = (x: number, y: number) => `${x},${y}`;
/** `track("GND", 0, "1,1 4,4 8,4")`, straight or at 45 degrees. */
export function track(net: string, layer: 0 | 1, path: string, wide = false): Track {
  const stops = path.trim().split(/\s+/).map(s => s.split(",").map(Number));
  const out: Cell[] = [[stops[0][0], stops[0][1]]];
  for (let i = 1; i < stops.length; i++) {
    let [x, y] = stops[i - 1];
    const [x1, y1] = stops[i];
    if (x !== x1 && y !== y1 && Math.abs(x1 - x) !== Math.abs(y1 - y)) throw new Error(`not 45°: ${path}`);
    while (x !== x1 || y !== y1) { x += Math.sign(x1 - x); y += Math.sign(y1 - y); out.push([x, y]); }
  }
  return { net, layer, wide, path: out };
}
export const via = (net: string, x: number, y: number): Via => ({ net, x, y });

type Board = Pick<PcbExercise, "parts" | "cols" | "rows" | "plane" | "keepout">;
export function rotDim(p: Pick<PcbPart, "w" | "h">, r = 0) {
  return ((r % 4) + 4) % 2 ? { w: p.h, h: p.w } : { w: p.w, h: p.h };
}
function rotPad(p: Pick<PcbPart, "w" | "h">, d: PcbPad, r = 0): [number, number] {
  const q = ((r % 4) + 4) % 4;
  if (q === 1) return [p.h - 1 - d.y, d.x];
  if (q === 2) return [p.w - 1 - d.x, p.h - 1 - d.y];
  if (q === 3) return [d.y, p.w - 1 - d.x];
  return [d.x, d.y];
}
export class PcbCtx {
  constructor(readonly ex: Board, readonly s: PcbState) {}
  rot(id: string) { return ((this.s.rot?.[id] ?? 0) % 4 + 4) % 4; }
  pads() {
    return this.ex.parts.flatMap(p => {
      const r = this.rot(p.id), [bx, by] = this.s.at[p.id];
      return p.pads.map(d => { const [dx, dy] = rotPad(p, d, r); return { part: p.id, n: d.n, net: d.net, x: bx + dx, y: by + dy }; });
    });
  }
  pad(part: string, n: string) { return this.pads().find(p => p.part === part && p.n === n)!; }
  nets() { return [...new Set(this.pads().filter(p => p.net).map(p => p.net))]; }
  /** Copper per layer: cell to nets. */
  copper(layer: 0 | 1) {
    const m = new Map<string, Set<string>>();
    const put = (x: number, y: number, net: string) => { const k = ck(x, y); if (!m.has(k)) m.set(k, new Set()); m.get(k)!.add(net); };
    if (layer === 0) for (const p of this.pads()) put(p.x, p.y, p.net || `-${p.part}.${p.n}`);
    for (const v of this.s.vias) put(v.x, v.y, v.net);
    for (const t of this.s.tracks) if (t.layer === layer) for (const [x, y] of t.path) put(x, y, t.net);
    return m;
  }
  /** Places where two nets touch. */
  clashes(): Cell[] {
    const out: Cell[] = [];
    for (const layer of [0, 1] as const) {
      const m = this.copper(layer);
      for (const [k, nets] of m) if (nets.size > 1) out.push(k.split(",").map(Number) as unknown as Cell);
      const diag = new Map<string, string>();
      for (const t of this.s.tracks) if (t.layer === layer) for (let i = 1; i < t.path.length; i++) {
        const [a, b] = [t.path[i - 1], t.path[i]];
        if (a[0] === b[0] || a[1] === b[1]) continue;
        const mid = ck(a[0] + b[0], a[1] + b[1]), other = diag.get(mid);
        if (other && other !== t.net) out.push(a);
        diag.set(mid, t.net);
      }
    }
    return out;
  }
  /** Groups of pads on a net that copper joins. */
  groups(net: string) {
    const up = new Map<string, string>();
    const find = (k: string): string => { const p = up.get(k) ?? k; return p === k ? k : find(p); };
    const join = (a: string, b: string) => up.set(find(a), find(b));
    for (const t of this.s.tracks) if (t.net === net) for (let i = 1; i < t.path.length; i++) join(`${t.layer}:${ck(...t.path[i - 1])}`, `${t.layer}:${ck(...t.path[i])}`);
    for (const v of this.s.vias) if (v.net === net) { join(`0:${ck(v.x, v.y)}`, `1:${ck(v.x, v.y)}`); if (this.ex.plane && net === "GND") join(`1:${ck(v.x, v.y)}`, "plane"); }
    const g = new Map<string, ReturnType<PcbCtx["pads"]>>();
    for (const p of this.pads()) if (p.net === net) { const r = find(`0:${ck(p.x, p.y)}`); g.set(r, [...(g.get(r) ?? []), p]); }
    return [...g.values()];
  }
  routed(net: string) { return this.groups(net).length === 1; }
  /** Removing back copper must break at least one completed connection. */
  usesBack() {
    const front = new PcbCtx(this.ex, { ...this.s, tracks: this.s.tracks.filter(t => t.layer === 0) });
    return this.nets().some(n => this.routed(n) && !front.routed(n));
  }
  /** Expand from the plane vias along actual front copper, one grid edge at a time. */
  groundReturns(maxSteps: number) {
    const reached = new Set(this.s.vias.filter(v => v.net === "GND").map(v => ck(v.x, v.y)));
    for (let step = 0; step < maxSteps; step++) {
      const previous = new Set(reached);
      for (const t of this.s.tracks) if (t.net === "GND" && t.layer === 0) {
        for (let i = 1; i < t.path.length; i++) {
          const a = ck(...t.path[i - 1]), b = ck(...t.path[i]);
          if (previous.has(a)) reached.add(b);
          if (previous.has(b)) reached.add(a);
        }
      }
    }
    return this.pads().every(p => p.net !== "GND" || reached.has(ck(p.x, p.y)));
  }
  allRouted() { return this.nets().every(n => this.routed(n)); }
  missing() { return this.nets().filter(n => !this.routed(n)); }
  apart(a: [string, string], b: [string, string]) { const p = this.pad(...a), q = this.pad(...b); return Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y)); }
  box(id: string) { const p = this.ex.parts.find(p => p.id === id)!, [x, y] = this.s.at[id], { w, h } = rotDim(p, this.rot(id)); return { x, y, w, h }; }
  /** Which side of the board a part's own top faces: 0 up, 1 right, 2 down, 3 left. The antenna has to face out over that edge. */
  antennaAtEdge(id: string) {
    const b = this.box(id);
    return [b.y === 0, b.x + b.w === this.ex.cols, b.y + b.h === this.ex.rows, b.x === 0][this.rot(id)];
  }
  overlaps(): string[] {
    const out = new Set<string>(), ps = this.ex.parts;
    for (const a of ps) {
      const p = this.box(a.id);
      if (p.x < 0 || p.y < 0 || p.x + p.w > this.ex.cols || p.y + p.h > this.ex.rows) out.add(a.id);
      for (const b of ps) if (a !== b) { const q = this.box(b.id); if (p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h) out.add(a.id); }
    }
    return [...out];
  }
  inKeepout(x: number, y: number) { const k = this.ex.keepout; return !!k && x >= k.x && x < k.x + k.w && y >= k.y && y < k.y + k.h; }
  keepoutClear() { return ![...this.s.tracks.flatMap(t => t.path), ...this.s.vias.map(v => [v.x, v.y] as Cell)].some(([x, y]) => this.inKeepout(x, y)) && !this.pads().some(p => this.inKeepout(p.x, p.y)); }
  wide(net: string) { const ts = this.s.tracks.filter(t => t.net === net); return ts.length > 0 && ts.every(t => t.wide); }
}

/** Shortest legal way between two cells on a layer, straight or diagonal. */
export function route(ex: Board, s: PcbState, net: string, layer: 0 | 1, from: Cell, to: Cell, skip?: Track): Cell[] | null {
  const c = new PcbCtx(ex, skip ? { ...s, tracks: s.tracks.filter(t => t !== skip) } : s), taken = c.copper(layer);
  const free = (x: number, y: number) => x >= 0 && y >= 0 && x < ex.cols && y < ex.rows && !c.inKeepout(x, y) && [...(taken.get(ck(x, y)) ?? [])].every(n => n === net);
  const crossed = (a: Cell, x: number, y: number) => {
    if (a[0] === x || a[1] === y) return false;
    const p = taken.get(ck(a[0], y)), q = taken.get(ck(x, a[1]));
    return !!p && !!q && [...p].some(n => n !== net && q.has(n));
  };
  if (!free(...to)) return null;
  const cost = new Map([[ck(...from), 0]]), prev = new Map<string, Cell>(), open: Cell[] = [from];
  while (open.length) {
    open.sort((a, b) => cost.get(ck(...a))! - cost.get(ck(...b))!);
    const a = open.shift()!;
    if (a[0] === to[0] && a[1] === to[1]) {
      const path: Cell[] = [a];
      for (let p = prev.get(ck(...a)); p; p = prev.get(ck(...p))) path.unshift(p);
      return path;
    }
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      if (!dx && !dy) continue;
      const x = a[0] + dx, y = a[1] + dy;
      if (!free(x, y) || crossed(a, x, y)) continue;
      const before = prev.get(ck(...a)), turn = before && (a[0] - before[0] !== dx || a[1] - before[1] !== dy) ? 0.3 : 0;
      const w = cost.get(ck(...a))! + (dx && dy ? 1.42 : 1) + turn;
      if (w < (cost.get(ck(x, y)) ?? Infinity) - 1e-9) { cost.set(ck(x, y), w); prev.set(ck(x, y), a); open.push([x, y]); }
    }
  }
  return null;
}
