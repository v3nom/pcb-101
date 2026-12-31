// Turns a lesson board into a CircuitJS circuit, solves it, and reads the answers back.
import {
  CapacitorElm, CirSim, CircuitElm, DiodeElm, DrawElm, GroundElm, InductorElm, MosfetElm, Point, ResistorElm,
  SimulationManager, StringTokenizer, TransistorElm, VoltageElm, WireElm,
} from "./circuitjs-entry.js";
import { type Board, type Part, type Pin, type Pt, THREE, edgesOf, key, mid } from "./board";

const CELL = 64;
const METER_OHMS = 10e6; // a real multimeter's input resistance
const PIN_LEAK_OHMS = 66e6; // ESP32-S3 input leakage, about 50 nA at 3.3 V
export const VCC = 3.3;
export const V_LOW = 0.25 * VCC;
export const V_HIGH = 0.75 * VCC;

export type PinState = "HIGH" | "LOW" | "between" | "floating";
export interface Solution {
  /** Plus and minus of a source are joined with nothing in between. */
  short: boolean;
  /** Parts on that path. */
  shortPath: string[];
  /** Volts at each pad against ground; null when nothing connects it to the circuit. */
  volts: Map<string, number | null>;
  /** Amps through each part, from a to b. A pot reports the half next to a. */
  amps: Map<string, number>;
  watts: Map<string, number>;
  pins: Map<string, { volts: number; state: PinState }>;
  /** Red minus black. */
  meter: number | null;
  /** LEDs and pins carrying more current than they survive. */
  over: string[];
}
export interface Meter { red: Pt; black: Pt }

const stub: any = new Proxy(function () {}, {
  get: (_t, k) => (k === Symbol.toPrimitive ? () => "" : k === "then" ? undefined : stub),
  apply: () => stub, construct: () => stub, set: () => true,
});

class Stopped extends Error {}

function makeApp() {
  const elmList: any[] = [];
  const app: any = {
    elmList, postDrawList: [], badConnectionList: [], adjustables: [], stopMessage: null,
    showResistanceInVoltageSources: true, dumpMatrix: false, dcAnalysisFlag: false, simRunning: true,
    minFrameRate: 10, gridSize: 8, snapGrid: (z: number) => Math.round(z / 8) * 8,
    menus: new Proxy({}, { get: () => ({ getState: () => false }) }),
    ui: { elmList, steps: 0, lastFrameTime: 0 }, mouse: stub,
    scopeManager: { canDelayWireProcessing: () => false },
    getIterCount: () => 1e4, isPrintable: () => false, onTimeStep() {}, setSimRunning() {},
    setStopElm(_e: unknown, msg: string | null) { app.stopMessage = msg; },
    stop(msg: string) { app.stopMessage = msg; throw new Stopped(msg); },
    getrand: (x: number) => Math.floor(Math.random() * x), random: { nextDouble: Math.random },
  };
  CircuitElm.app = app;
  CirSim.theApp = app;
  app.sim = CircuitElm.sim = new SimulationManager(app);
  return app;
}

// Run a fixed number of steps, whatever the clock says.
SimulationManager.testHooks = {
  fixedStepsPerFrame: () => 1, clampTimeStep: (_t: number, ts: number) => ts, checkTime: () => false,
};
SimulationManager.console = () => {};

interface Elm {
  kind: "v" | "r" | "w" | "c" | "l" | "d" | "npn" | "nmos" | "pmos" | "draw";
  a: Pt; b: Pt;
  /** Third terminal: base or gate. */
  g?: Pt;
  value: number;
  id: string;
  /** For sources that change. */
  at?: (t: number) => number;
}
interface Regulator { id: string; inn: Pt; gnd: Pt; out: Pt; drop: number }

const PIN_OHMS = 30; // roughly what an ESP32 output looks like
const pwm = (p: Pin, level: number) => (t: number) =>
  VCC * (level <= 0 ? 0 : level >= 1 ? 1 : !p.hertz ? level : (t * p.hertz) % 1 < level ? 1 : 0);

/** The board as basic elements. `still` leaves out what only matters while things change. */
function expand(b: Board, still: boolean) {
  const out: Elm[] = [], regs: Regulator[] = [];
  let spare = 0;
  const hidden = (): Pt => [-40 - ++spare * 2, -40];
  for (const p of b.parts) {
    const add = (kind: Elm["kind"], a: Pt, c: Pt, value: number, more: Partial<Elm> = {}) => out.push({ kind, a, b: c, value, id: p.id, ...more });
    switch (p.type) {
      case "battery": add("v", p.a, p.b, p.value); break;
      case "wire": add("w", p.a, p.b, 0); break;
      case "switch": case "button": if (p.closed) add("w", p.a, p.b, 0); break;
      case "pot": {
        const t = p.turn ?? 0.5, m = mid(p);
        const half = (a: Pt, c: Pt, r: number) => (r < 1e-3 ? add("w", a, c, 0) : add("r", a, c, r));
        half(p.a, m, p.value * t); half(m, p.b, p.value * (1 - t));
        break;
      }
      case "capacitor": if (!still) add("c", p.a, p.b, p.value); break;
      case "coil":
        if (still) add("r", p.a, p.b, p.value);
        else { const m = hidden(); add("l", p.a, m, 0.02); add("r", m, p.b, p.value); }
        break;
      case "diode": add("d", p.a, p.b, p.value); break;
      case "led": add("d", p.a, p.b, 9); break;
      case "npn": add("npn", p.a, p.b, 0, { g: mid(p) }); break;
      case "nmos": add("nmos", p.a, p.b, 0, { g: mid(p) }); add("d", p.b, p.a, 0, { id: "@body" }); add("r", p.a, p.b, 1e4, { id: "@leak" }); break;
      case "pmos": add("pmos", p.b, p.a, 0, { g: mid(p) }); add("d", p.b, p.a, 0, { id: "@body" }); break;
      case "ldo": {
        const g = mid(p), m = hidden();
        regs.push({ id: p.id, inn: p.a, gnd: g, out: p.b, drop: p.value });
        add("v", g, m, 0, { at: () => 0, id: `@v${p.id}` }); add("r", m, p.b, 0.1, { id: `@r${p.id}` });
        add("draw", p.a, g, 0, { id: `@d${p.id}` });
        break;
      }
      default: add("r", p.a, p.b, p.value);
    }
  }
  const gnd = groundOf(b);
  if (gnd) for (const p of b.pins ?? []) if (p.kind === "output") {
    const m = hidden();
    out.push({ kind: "v", a: gnd, b: m, value: 0, id: `@p${p.id}`, at: () => 0 }, { kind: "r", a: m, b: p.at, value: PIN_OHMS, id: `@o${p.id}` });
  }
  return { elms: out, regs };
}

export const groundOf = (b: Board): Pt | undefined => b.gnd ?? b.parts.find(p => p.type === "battery")?.a;

/** Charge kept in capacitors and coils while the circuit is being changed. */
export type Memory = Map<string, number>;

/** One loaded circuit that can be stepped. */
class Running {
  readonly made: any[];
  private app: any;
  private regs: { r: Regulator; v: any; d: any; set: number }[];
  t = 0;
  constructor(readonly elms: Elm[], regs: Regulator[], gnd: Pt, dt: number, memory?: Memory) {
    const app = this.app = makeApp();
    const xy = (p: Pt) => [p[0] * CELL, p[1] * CELL] as const;
    const st = (s: string) => new StringTokenizer(s, " ");
    this.made = elms.map(e => {
      const [x1, y1] = xy(e.a), [x2, y2] = xy(e.b);
      let el: any;
      const legs = (...pts: Pt[]) => { const ps = pts.map(p => new Point(...xy(p))); el.setPoints(); el.getPost = (n: number) => ps[n]; };
      switch (e.kind) {
        case "v":
          el = new VoltageElm(x1, y1, x2, y2, 0, st(`${e.at ? 1 : 0} 40 ${e.value} 0 0 0.5`));
          if (e.at) { const f = e.at; el.getVoltage = () => f(this.t); }
          break;
        case "r": el = new ResistorElm(x1, y1, x2, y2, 0, st(String(e.value))); break;
        case "w": el = new WireElm(x1, y1, x2, y2, 0, st("")); break;
        case "c": el = new CapacitorElm(x1, y1, x2, y2, 2, st(`${e.value} ${memory?.get(e.id) ?? 0} 0 0.05`)); break;
        case "l": el = new InductorElm(x1, y1, x2, y2, 2, st(`${e.value} ${memory?.get(e.id) ?? 0}`)); break;
        case "d": el = e.value === 9 ? new DiodeElm(x1, y1, x2, y2, 2, st("default-led")) : e.value === 1 ? new DiodeElm(x1, y1, x2, y2, 2, st("pcb101-schottky")) : new DiodeElm(x1, y1, x2, y2, 2, st("1N4004")); break;
        case "npn": el = new TransistorElm(x1, y1, x1 + 64, y1, 0, st("1 0 0 100 default")); legs(e.g!, e.a, e.b); break;
        case "nmos": case "pmos":
          el = new MosfetElm(x1, y1, e.kind === "pmos"); el.x2 = x1 + 64; el.y2 = y1;
          // Posts are gate, source, drain. A logic-level part: on at 3.3 V.
          if (e.kind === "nmos") legs(e.g!, e.b, e.a); else legs(e.g!, e.b, e.a);
          el.vt = 1.2; el.beta = 4; el.bodyDiodeSimulated = false;
          break;
        case "draw": el = new DrawElm(x1, y1, x2, y2); break;
      }
      if (!e.g) el.setPoints();
      app.elmList.push(el);
      return el;
    });
    const [gx, gy] = xy(gnd);
    const g = new GroundElm(gx, gy, gx, gy + 32, 0, st("0"));
    g.setPoints();
    app.elmList.push(g);
    const find = (id: string) => this.made[elms.findIndex(e => e.id === id)];
    this.regs = regs.map(r => {
      const x = { r, v: find(`@v${r.id}`), d: find(`@d${r.id}`), set: memory?.get(`@v${r.id}`) ?? 0 };
      x.v.getVoltage = () => x.set;
      return x;
    });
    const sim = app.sim;
    sim.maxTimeStep = sim.timeStep = dt;
    sim.analyzeCircuit();
    sim.preStampAndStampCircuit();
    if (app.stopMessage) throw new Stopped(app.stopMessage);
    sim.lastIterTime = 1;
    app.onTimeStep = () => {
      this.t = sim.t;
      for (const x of this.regs) {
        const [vin, vg] = [x.d.getPostVoltage(0), x.d.getPostVoltage(1)], i = Math.max(0, x.v.getCurrent());
        const want = Math.max(0, Math.min(VCC, vin - vg - x.r.drop));
        x.set += (want - x.set) * 0.5;
        x.d.amps += (i - x.d.amps) * 0.5;
      }
    };
  }
  step() {
    this.app.sim.runCircuit(true);
    if (this.app.stopMessage) throw new Stopped(this.app.stopMessage);
  }
  memory(): Memory {
    const m: Memory = new Map();
    this.elms.forEach((e, i) => {
      if (e.kind === "c") m.set(e.id, this.made[i].voltdiff);
      if (e.kind === "l") m.set(e.id, this.made[i].getCurrent());
    });
    for (const x of this.regs) m.set(`@v${x.r.id}`, x.set);
    return m;
  }
  /** Amps through a board part, entering at a. */
  amps(e: Elm, el: any): number {
    return e.kind === "npn" ? el.ic : e.kind === "nmos" ? el.getCurrentIntoNode(1) : e.kind === "pmos" ? -el.getCurrentIntoNode(1) : el.getCurrent();
  }
}

const isStop = (e: unknown) => e instanceof Stopped || (e as Error)?.name === "SimStoppedError";

class Groups {
  private up = new Map<string, string>();
  find(k: string): string {
    const p = this.up.get(k) ?? k;
    if (p === k) return k;
    const r = this.find(p);
    this.up.set(k, r);
    return r;
  }
  join(a: string, b: string) { this.up.set(this.find(a), this.find(b)); }
}

/** The part ids on a zero-ohm path between two pads, or null. */
function barePath(elms: Elm[], from: Pt, to: Pt): string[] | null {
  const via = new Map<string, { prev: string; id: string } | null>([[key(from), null]]);
  const queue = [key(from)];
  for (let k = queue.shift(); k !== undefined; k = queue.shift()) {
    if (k === key(to)) {
      const ids: string[] = [];
      for (let v = via.get(k); v; v = via.get(v.prev)) ids.push(v.id);
      return ids;
    }
    for (const e of elms) if (e.kind === "w") {
      const n = key(e.a) === k ? key(e.b) : key(e.b) === k ? key(e.a) : null;
      if (n !== null && !via.has(n)) { via.set(n, { prev: k, id: e.id }); queue.push(n); }
    }
  }
  return null;
}

const blank = (): Solution => ({
  short: false, shortPath: [], volts: new Map(), amps: new Map(), watts: new Map(), pins: new Map(), meter: null, over: [],
});

/** For boards shown before anything is known. */
export const NOTHING: Solution = blank();

/** Shorts that would stop the engine, and sources that only repeat another one. */
function conflicts(elms: Elm[]): { path: string[] } | { idle: Set<string> } {
  for (const e of elms) if (e.kind === "v" && !e.at) {
    const path = barePath(elms, e.b, e.a);
    if (path) return { path: [e.id, ...path] };
  }
  // Sources joined only by wires must agree. If they don't, huge currents flow between them;
  // if they do, the second one is redundant, and the engine can't take it.
  const level = new Map<string, number>(), idle = new Set<string>();
  const bare = elms.filter(e => e.kind === "w" || (e.kind === "v" && !e.at)), used = new Set<Elm>();
  for (const start of bare) {
    if (level.has(key(start.a))) continue;
    level.set(key(start.a), 0);
    for (let grew = true; grew;) {
      grew = false;
      for (const e of bare) {
        if (used.has(e)) continue;
        const va = level.get(key(e.a)), vb = level.get(key(e.b)), d = e.kind === "v" ? e.value : 0;
        if (va === undefined && vb === undefined) continue;
        used.add(e); grew = true;
        if (va === undefined) level.set(key(e.a), vb! - d);
        else if (vb === undefined) level.set(key(e.b), va + d);
        else if (Math.abs(vb - va - d) > 1e-9) return { path: bare.filter(x => x.kind === "v").map(x => x.id) };
        else if (e.kind === "v") idle.add(e.id);
      }
    }
  }
  return { idle };
}

/** What a loaded circuit shows right now. */
function read(b: Board, run: Running, gnd: Pt, ampsOf: (i: number) => number, wattsOf?: (i: number) => number): Solution {
  const sol = blank();
  for (const p of b.parts) sol.amps.set(p.id, 0);
  const all = new Groups(), direct = new Groups();
  for (const e of run.elms) {
    if (e.id[0] === "@" && e.id !== "@body" && !/^@[ropvd]/.test(e.id)) continue;
    all.join(key(e.a), key(e.b));
    if (e.g) all.join(key(e.a), key(e.g));
    if (e.kind !== "c" && e.kind !== "nmos" && e.kind !== "pmos" && e.id !== "@leak") direct.join(key(e.a), key(e.b));
    if (e.kind === "npn") direct.join(key(e.b), key(e.g!));
  }
  const home = all.find(key(gnd)), held = direct.find(key(gnd));
  const pots = new Set(b.parts.filter(p => p.type === "pot").map(p => p.id)), seen = new Set<string>();
  const byId = new Map(b.parts.map(p => [p.id, p]));
  const volt = new Map<string, number>();
  run.elms.forEach((e, i) => {
    const el = run.made[i];
    const pts: [Pt, number][] = e.g ? [[e.g, 0], [e.kind === "npn" ? e.a : e.b, 1], [e.kind === "npn" ? e.b : e.a, 2]] : [[e.a, 0], [e.b, 1]];
    for (const [p, n] of pts) {
      const v = el.getPostVoltage(n);
      volt.set(key(p), v);
      if (p[0] >= 0) sol.volts.set(key(p), all.find(key(p)) === home ? v : null);
    }
    if (e.id === "@meter") sol.meter = el.getPostVoltage(1) - el.getPostVoltage(0);
    if (e.id[0] === "@") return;
    if (!(pots.has(e.id) && seen.has(e.id))) sol.amps.set(e.id, ampsOf(i));
    seen.add(e.id);
    if (e.kind === "r" || e.kind === "d" || e.g)
      sol.watts.set(e.id, (sol.watts.get(e.id) ?? 0) + (wattsOf ? wattsOf(i) : (el.getPostVoltage(0) - el.getPostVoltage(1)) * ampsOf(i)));
  });
  run.elms.forEach((e, i) => {
    if (e.id.startsWith("@d")) {
      const id = e.id.slice(2), amps = run.made[i].amps, out = byId.get(id);
      sol.amps.set(id, amps);
      if (out) sol.watts.set(id, ((volt.get(key(out.a)) ?? 0) - (volt.get(key(out.b)) ?? 0)) * amps);
    }
    if (e.id.startsWith("@o") && Math.abs(ampsOf(i)) > 0.04) sol.over.push(e.id.slice(2));
  });
  for (const p of b.parts) {
    if (p.type === "led" && sol.amps.get(p.id)! > 0.03) sol.over.push(p.id);
    if (p.type === "battery" && Math.abs(sol.amps.get(p.id)!) > 1.5 && !sol.over.length) { sol.short = true; sol.shortPath = [p.id]; }
  }
  for (const p of b.pins ?? []) {
    const v = volt.get(key(p.at)) ?? 0;
    const state: PinState = direct.find(key(p.at)) !== held ? "floating" : v >= V_HIGH ? "HIGH" : v <= V_LOW ? "LOW" : "between";
    sol.pins.set(p.id, { volts: v, state: p.kind === "output" ? ((p.level ?? 0) >= 1 ? "HIGH" : "LOW") : state });
  }
  return sol;
}

function load(b: Board, still: boolean, dt: number, meter?: Meter | null, memory?: Memory, levels?: Record<string, (t: number) => number>) {
  const gnd = groundOf(b)!;
  const { elms, regs } = expand(b, still);
  const c = conflicts(elms);
  if ("path" in c) return { path: c.path };
  const extra: Elm[] = [];
  if (meter && key(meter.red) !== key(meter.black)) extra.push({ kind: "r", a: meter.black, b: meter.red, value: METER_OHMS, id: "@meter" });
  for (const p of b.pins ?? []) {
    if (p.kind !== "output") { extra.push({ kind: "r", a: gnd, b: p.at, value: PIN_LEAK_OHMS, id: "@leak" }); continue; }
    const own = levels?.[p.id];
    elms.find(e => e.id === `@p${p.id}`)!.at = own ? t => VCC * own(t) : still ? () => VCC * (p.level ?? 0) : pwm(p, p.level ?? 0);
  }
  return { run: new Running([...elms.filter(e => !c.idle.has(e.id)), ...extra], regs, gnd, dt, memory), gnd };
}

/** The board once everything has settled. */
export function solve(b: Board, meter?: Meter | null): Solution {
  const none = blank();
  for (const p of b.parts) none.amps.set(p.id, 0);
  if (!groundOf(b)) return none;
  try {
    const l = load(b, true, 5e-6, meter);
    if ("path" in l) return { ...none, short: true, shortPath: l.path! };
    const steps = b.parts.some(p => p.type === "ldo") ? 60 : 1;
    for (let i = 0; i < steps; i++) l.run.step();
    const sol = read(b, l.run, l.gnd, i => l.run.amps(l.run.elms[i], l.run.made[i]));
    if (meter && sol.meter === null) sol.meter = 0;
    return sol;
  } catch (e) {
    if (!isStop(e)) throw e;
    return { ...none, short: true, shortPath: b.parts.filter(p => p.type === "battery").map(p => p.id) };
  }
}

/** A board running in time, for the screen. */
export class Live {
  private l: ReturnType<typeof load> | null = null;
  private avg = new Float64Array(0);
  private pow = new Float64Array(0);
  t = 0;
  last: Solution = blank();
  constructor(public board: Board, private meter: Meter | null = null) { this.start(); }
  private start(memory?: Memory) {
    this.last = blank();
    for (const p of this.board.parts) this.last.amps.set(p.id, 0);
    this.l = null;
    if (!groundOf(this.board)) return;
    try {
      const l = load(this.board, false, this.board.time?.dt ?? 1e-4, this.meter, memory);
      if ("path" in l) { this.last = { ...this.last, short: true, shortPath: l.path! }; return; }
      this.l = l;
      this.avg = new Float64Array(l.run.elms.length); this.pow = new Float64Array(l.run.elms.length);
    } catch (e) { this.fail(e); }
  }
  private fail(e: unknown) {
    if (!isStop(e)) throw e;
    this.l = null;
    this.last = { ...this.last, short: true, shortPath: this.board.parts.filter(p => p.type === "battery").map(p => p.id) };
  }
  /** Swap in a changed board, keeping the charge in its capacitors. */
  change(b: Board, meter: Meter | null = this.meter) {
    const power = b.time?.restartOnClose;
    if (power && b.parts.some(p => p.id === power && p.closed) &&
        !this.board.parts.some(p => p.id === power && p.closed)) {
      this.board = b;
      this.meter = meter;
      this.restart();
      return;
    }
    const m = this.l && "run" in this.l ? this.l.run!.memory() : undefined;
    this.board = b; this.meter = meter;
    this.start(m);
  }
  restart() { this.t = 0; this.start(); }
  /** Move on by some real time. `seen` is called at every step with a voltage reader. */
  advance(real: number, seen?: (t: number, v: (p: Pt) => number) => void): Solution {
    const l = this.l;
    if (!l || !("run" in l)) return this.last;
    const { dt, speed } = this.board.time ?? { dt: 1e-4, speed: 0.1 };
    const run = l.run!, n = Math.max(1, Math.min(400, Math.round((real * speed) / dt)));
    const sum = new Float64Array(run.elms.length), heat = new Float64Array(run.elms.length);
    try {
      const where = new Map<string, [any, number]>();
      if (seen) run.elms.forEach((e, i) => { if (!e.g) { where.set(key(e.a), [run.made[i], 0]); where.set(key(e.b), [run.made[i], 1]); } });
      for (let k = 0; k < n; k++) {
        run.step();
        this.t += dt;
        run.elms.forEach((e, i) => { const a = run.amps(e, run.made[i]); sum[i] += a; heat[i] += (run.made[i].getPostVoltage(0) - run.made[i].getPostVoltage(1)) * a; });
        seen?.(this.t, p => { const w = where.get(key(p)); return w ? w[0].getPostVoltage(w[1]) : 0; });
      }
    } catch (e) { this.fail(e); return this.last; }
    const pulsing = this.board.pins?.some(p => p.hertz && p.level! > 0 && p.level! < 1);
    const keep = pulsing ? 0.8 : 0;
    for (let i = 0; i < sum.length; i++) { this.avg[i] = this.avg[i] * keep + (sum[i] / n) * (1 - keep); this.pow[i] = this.pow[i] * keep + (heat[i] / n) * (1 - keep); }
    return (this.last = read(this.board, run, l.gnd!, i => this.avg[i], i => this.pow[i]));
  }
}

export interface Sample { t: number; volts(p: Pt): number; amps(id: string): number }
/** Run a board from power-up for a while, for checking. Events swap in a changed board. */
export function record(b: Board, o: { seconds: number; dt: number; events?: [number, (b: Board) => Board][]; levels?: Record<string, (t: number) => number> }, each: (s: Sample) => void): boolean {
  try {
    let now = b, l = load(now, false, o.dt, null, undefined, o.levels), base = 0;
    const events = [...(o.events ?? [])];
    for (let k = 0, n = Math.round(o.seconds / o.dt); k < n; k++) {
      const t = k * o.dt;
      if (events.length && t >= events[0][0]) {
        now = events.shift()![1](now);
        const m: Memory | undefined = "run" in l ? l.run!.memory() : undefined;
        base = t;
        const from = base;
        l = load(now, false, o.dt, null, m, o.levels && Object.fromEntries(Object.entries(o.levels).map(([id, f]) => [id, (x: number) => f(x + from)])));
      }
      if (!("run" in l)) return false;
      const run = l.run!;
      run.step();
      each({
        t: t + o.dt,
        volts: p => { const i = run.elms.findIndex(e => !e.g && (key(e.a) === key(p) || key(e.b) === key(p))); return i < 0 ? NaN : run.made[i].getPostVoltage(key(run.elms[i].a) === key(p) ? 0 : 1); },
        amps: id => { const i = run.elms.findIndex(e => e.id === id); return i < 0 ? 0 : run.amps(run.elms[i], run.made[i]); },
      });
    }
    return true;
  } catch (e) { if (!isStop(e)) throw e; return false; }
}

/** Wire ends that lead nowhere, for "why isn't it working?". */
export function looseEnds(b: Board): Pt[] {
  const count = new Map<string, { n: number; p: Pt }>();
  const bump = (p: Pt) => { const c = count.get(key(p)) ?? { n: 0, p }; c.n++; count.set(key(p), c); };
  for (const p of b.parts) { bump(p.a); bump(p.b); if (THREE.includes(p.type)) bump(mid(p)); }
  for (const p of b.pins ?? []) bump(p.at);
  if (b.gnd) bump(b.gnd);
  const pot = new Set(b.parts.filter(p => p.type === "pot").flatMap(p => [key(p.a), key(p.b), key(mid(p))]));
  return [...count.values()].filter(c => c.n === 1 && !pot.has(key(c.p))).map(c => c.p);
}

/** The board as a CircuitJS file, for the sandbox. */
export function toCircuitJS(b: Board): string {
  const L = ["$ 1 0.000005 10 50 5 50 5e-11"];
  const c = (p: Pt) => `${p[0] * 96 + 96} ${p[1] * 96 + 96}`;
  /** Halfway along a two-legged part, where its coil meets its resistance. */
  const mid2 = (p: Part): Pt => [(p.a[0] + p.b[0]) / 2, (p.a[1] + p.b[1]) / 2];
  for (const p of b.parts) {
    const at = `${c(p.a)} ${c(p.b)}`;
    const three = (kind: string, f: number, tail: string, one: Pt, two: Pt) => {
      // The base or gate sits on the middle pad; short wires bring the other two legs to their pads.
      const [mx, my] = c(mid(p)).split(" ").map(Number), up = p.a[0] === p.b[0];
      const x2 = up ? mx + 48 : mx, y2 = up ? my : my - 48;
      const probe = kind === "t" ? new TransistorElm(mx, my, x2, y2, f, new StringTokenizer(tail, " ")) : new MosfetElm(mx, my, x2, y2, f, new StringTokenizer(tail, " "));
      probe.setPoints();
      const [q1, q2] = [probe.getPost(1), probe.getPost(2)];
      L.push(`${kind} ${mx} ${my} ${x2} ${y2} ${f} ${tail}`, `w ${q1.x} ${q1.y} ${c(one)} 0`, `w ${q2.x} ${q2.y} ${c(two)} 0`);
    };
    if (p.type === "battery") L.push(`v ${at} 0 0 40 ${p.value} 0 0 0.5`);
    else if (p.type === "wire") L.push(`w ${at} 0`);
    else if (p.type === "switch" || p.type === "button") L.push(`s ${at} 0 ${p.closed ? 0 : 1} ${p.type === "button"}`);
    else if (p.type === "capacitor") L.push(`c ${at} 0 ${p.value} 0 0`);
    else if (p.type === "coil") L.push(`l ${at.split(" ").slice(0, 2).join(" ")} ${c(mid2(p))} 0 0.02 0`, `r ${c(mid2(p))} ${c(p.b)} 0 ${p.value}`);
    else if (p.type === "led") L.push(`162 ${at} 2 default-led 1 0 0 0.01`);
    else if (p.type === "diode") L.push(p.value === 1 ? `d ${at} 1 0.38` : `d ${at} 2 1N4004`);
    else if (p.type === "npn") three("t", 0, "1 0 0 100 default", p.a, p.b);
    else if (p.type === "nmos") three("f", 32, "1.2 4", p.b, p.a);
    else if (p.type === "pmos") three("f", 33, "-1.2 4", p.a, p.b);
    else if (p.type === "pot") {
      const m = c(mid(p)), t = p.turn ?? 0.5;
      L.push(`r ${c(p.a)} ${m} 0 ${Math.max(1, p.value * t)}`, `r ${m} ${c(p.b)} 0 ${Math.max(1, p.value * (1 - t))}`);
    } else L.push(`r ${at} 0 ${p.value}`);
  }
  for (const p of b.pins ?? []) if (p.kind === "output")
    L.push(`R ${c(p.at)} ${p.at[0] * 96 + 144} ${p.at[1] * 96 + 96} 0 ${p.hertz && p.level! > 0 && p.level! < 1 ? `5 ${p.hertz} 3.3 0 0 ${p.level}` : `0 40 ${3.3 * (p.level ?? 0)} 0 0 0.5`}`);
  const g = groundOf(b);
  if (g) L.push(`g ${c(g)} ${g[0] * 96 + 96} ${g[1] * 96 + 144} 0 0`);
  return L.join("\n") + "\n";
}

export type { Part };
export { edgesOf };
