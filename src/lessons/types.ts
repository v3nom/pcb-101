import type { Board, Part, PartType, Pt } from "../engine/board";
import { record, solve, type Meter, type Sample, type Solution } from "../engine/engine";
import { key, withParts, withPins } from "../engine/board";
import type { FigureName } from "../ui/figures";
import type { PlotData } from "../ui/Plot";
import type { ScopeSpec } from "../ui/live";
import type { NetsExercise } from "../nets";
import type { PcbExercise } from "../pcb";

// ---- Reading ----
export interface Slider { kind: "slider"; id: string; label: string; min: number; max: number; step: number; start: number; show(v: number): string }
export interface Choice { kind: "choice"; id: string; label: string; options: string[]; start: number }
export interface Readout { label: string; value: string }
export interface Bar { label: string; value: number; max: number; show: string; tone: "blue" | "coral" | "yellow" }
export interface Demo {
  label: string;
  tip?: string;
  controls?: (Slider | Choice)[];
  resetOnChoice?: boolean;
  make?(v: Record<string, number>): Board;
  readouts?(s: Solution, b: Board, v: Record<string, number>): Readout[];
  bars?(s: Solution, b: Board, v: Record<string, number>): Bar[];
  /** A graph worked out from the controls. */
  plot?(v: Record<string, number>): PlotData;
  /** Pads to plot while the circuit runs. */
  scope?: ScopeSpec;
  /** Pads to plot as heights, in order around the loop. */
  profile?: { at: Pt; label: string }[];
  /** Pin whose reading is plotted over time. */
  trace?: string;
  meter?: Meter;
}
export type Block =
  | { p: string }
  | { h: string }
  | { formula: string; say: string }
  | { warn: string }
  | { demo: Demo }
  | { figure: FigureName };

// ---- Predicting ----
export interface Question { ask: string; options: string[]; answer: number; why: string; show?: Demo; figure?: FigureName }

// ---- Building ----
export interface Kit { type: PartType; values?: number[]; name?: string; rated?: number }
export class Ctx {
  constructor(readonly board: Board, readonly sol: Solution) {}
  /** Solve again with some parts changed. */
  when(changes: Record<string, Partial<Part>>) { const b = withParts(this.board, changes); return new Ctx(b, solve(b)); }
  /** Solve again with ESP32 outputs set. */
  pins(levels: Record<string, number>) { const b = withPins(this.board, levels); return new Ctx(b, solve(b)); }
  /** Run from power-up and look at every step. False if it shorts. */
  run(o: Parameters<typeof record>[1], each: (s: Sample) => void) { return record(this.board, o, each); }
  /** Solve again with every switch and button set. */
  allClosed(closed: boolean) {
    return this.when(Object.fromEntries(this.of("switch", "button").map(p => [p.id, { closed }])));
  }
  of(...types: PartType[]) { return this.board.parts.filter(p => types.includes(p.type)); }
  part(id: string) { return this.board.parts.find(p => p.id === id); }
  amps(id: string) { return this.sol.short ? NaN : Math.abs(this.sol.amps.get(id) ?? 0); }
  /** Volts across a part, sign ignored. */
  across(id: string) {
    const p = this.part(id);
    if (!p || this.sol.short) return NaN;
    return Math.abs(this.volts(p.a) - this.volts(p.b));
  }
  volts(p: Pt) { return this.sol.short ? NaN : this.sol.volts.get(key(p)) ?? NaN; }
  pin(id: string) { return this.sol.short ? undefined : this.sol.pins.get(id); }
  get cool() {
    return !this.sol.short && this.of("resistor").every(p => (this.sol.watts.get(p.id) ?? 0) <= (this.board.rating ?? 0.25) * 1.0001);
  }
}
export interface Check { label: string; test(c: Ctx): boolean; now?(c: Ctx): string | undefined }
export interface CircuitExercise {
  kind?: "circuit";
  title: string;
  goal: string;
  figure?: FigureName;
  scope?: ScopeSpec;
  start: Board;
  kit: Kit[];
  meter?: Meter;
  /** Offer a slider for this pot. */
  knob?: string;
  checks: Check[];
  hints: string[];
  solution: Board;
  after: string;
}

/** Move the controls until every check passes. */
export interface TuneExercise {
  kind: "tune";
  title: string;
  goal: string;
  figure?: FigureName;
  demo: Demo;
  start: Record<string, number>;
  checks: { label: string; test(v: Record<string, number>): boolean; now?(v: Record<string, number>): string | undefined }[];
  hints: string[];
  solution: Record<string, number>;
  after: string;
}
export type Exercise = CircuitExercise | TuneExercise | NetsExercise | PcbExercise;

export interface Lesson {
  id: string;
  title: string;
  minutes: number;
  /** What this is for on the final board. */
  board: string;
  read: Block[];
  predict: Question[];
  build: Exercise;
  debug: Exercise;
  recap: string[];
  book: { section: string; title: string }[];
}
export interface Module { id: string; title: string; tone: "yellow" | "sky" | "coral" | "mint" | "lilac" | "peach" | "aqua" | "rose"; lessons: Lesson[] }

export const between = (x: number, lo: number, hi: number) => x >= lo && x <= hi;
export const sayNum = (x: number, f: (n: number) => string) => (Number.isFinite(x) ? f(x) : undefined);
