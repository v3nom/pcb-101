// The lesson board: parts sit on the edges between neighbouring pads of a small grid.
export type Pt = readonly [number, number];
export type PartType = "wire" | "battery" | "resistor" | "lamp" | "switch" | "button" | "pot"
  | "capacitor" | "diode" | "led" | "coil" | "npn" | "nmos" | "pmos" | "ldo" | "motor";
/** Parts with three legs in a row, like a real transistor: a, the pad in the middle, b. */
export const THREE: PartType[] = ["pot", "npn", "nmos", "pmos", "ldo"];
/** What the legs are called, from a to b. */
export const LEGS: Partial<Record<PartType, [string, string, string]>> = {
  npn: ["C", "B", "E"], nmos: ["D", "G", "S"], pmos: ["S", "G", "D"], ldo: ["IN", "GND", "OUT"],
};

export interface Part {
  id: string;
  type: PartType;
  /** Battery: minus side. Pot: the end where turn = 0. Diode and LED: the side current enters. */
  a: Pt;
  /** Battery: plus side. Three-legged parts span two edges; the middle leg is the pad between. */
  b: Pt;
  /** Volts for a battery, ohms for a resistor, lamp, pot or coil, farads for a capacitor, dropout volts for a regulator. */
  value: number;
  /** Switch and button. */
  closed?: boolean;
  /** Pot position, 0 to 1. */
  turn?: number;
  /** Shown instead of the value, e.g. "3.3 V supply". */
  name?: string;
  /** Can't be moved or removed. */
  locked?: boolean;
  /** Lamp: watts at normal brightness. */
  rated?: number;
  /** Value can't be changed. */
  fixed?: boolean;
}

/** An ESP32 pin attached to one pad. An output drives the pad: level is 0, 1, or the share of time it is high. */
export interface Pin { id: string; at: Pt; kind: "digital" | "analog" | "output"; level?: number; hertz?: number; fixed?: boolean }

export interface Board {
  cols: number;
  rows: number;
  parts: Part[];
  /** The 0 V reference. Defaults to the first battery's minus. */
  gnd?: Pt;
  pins?: Pin[];
  /** Watts a resistor can take before it overheats. */
  rating?: number;
  /** For circuits that change over time: seconds per step, and simulated seconds per real second. */
  time?: {
    dt: number;
    speed: number;
    /** Replay from empty when this switch closes. */
    restartOnClose?: string;
  };
}

export const key = (p: Pt) => `${p[0]},${p[1]}`;
export const unkey = (k: string): Pt => k.split(",").map(Number) as unknown as Pt;
export const same = (p: Pt, q: Pt) => p[0] === q[0] && p[1] === q[1];
export const mid = (p: Part): Pt => [(p.a[0] + p.b[0]) / 2, (p.a[1] + p.b[1]) / 2];
export const edgeKey = (p: Pt, q: Pt) => [key(p), key(q)].sort().join("|");

/** The grid edges a part covers. */
export const edgesOf = (p: Part) =>
  THREE.includes(p.type) ? [edgeKey(p.a, mid(p)), edgeKey(mid(p), p.b)] : [edgeKey(p.a, p.b)];

export function partAt(b: Board, edge: string) {
  return b.parts.find(p => edgesOf(p).includes(edge));
}

const PREFIX: Record<PartType, string> = {
  wire: "W", battery: "BT", resistor: "R", lamp: "LA", switch: "SW", button: "SW", pot: "RV",
  capacitor: "C", diode: "D", led: "LED", coil: "BZ", npn: "Q", nmos: "Q", pmos: "Q", ldo: "U", motor: "M",
};
export function nextId(parts: Part[], type: PartType) {
  for (let n = 1; ; n++) if (!parts.some(p => p.id === PREFIX[type] + n)) return PREFIX[type] + n;
}

export const DEFAULTS: Record<PartType, number> = {
  wire: 0, battery: 3, resistor: 1000, lamp: 100, switch: 0, button: 0, pot: 10000,
  capacitor: 1e-6, diode: 0, led: 0, coil: 40, npn: 0, nmos: 0, pmos: 0, ldo: 0.25, motor: 40,
};

export const LAMP_WATTS = 0.09; // 3 V × 30 mA

// ---- Authoring helpers -------------------------------------------------------------------

const pt = (s: string): Pt => unkey(s);

/** `wires("0,0 2,0 2,1")`: one wire per grid edge along the path. */
export function wires(path: string, opts: Partial<Part> = {}): Part[] {
  const stops = path.trim().split(/\s+/).map(pt);
  const out: Part[] = [];
  for (let i = 1; i < stops.length; i++) {
    let [x, y] = stops[i - 1];
    const [x1, y1] = stops[i];
    if (x !== x1 && y !== y1) throw new Error(`diagonal wire in "${path}"`);
    while (x !== x1 || y !== y1) {
      const n: Pt = [x + Math.sign(x1 - x), y + Math.sign(y1 - y)];
      out.push({ id: "", type: "wire", a: [x, y], b: n, value: 0, ...opts });
      [x, y] = n;
    }
  }
  return out;
}

/** `part("resistor", "0,0 1,0", 470)`; the first point is `a`. */
export function part(type: PartType, at: string, value = DEFAULTS[type], opts: Partial<Part> = {}): Part {
  const [a, b] = at.split(" ").map(pt);
  return { id: "", type, a, b, value, ...opts };
}

export function board(cols: number, rows: number, parts: (Part | Part[])[], opts: Partial<Board> = {}): Board {
  const list: Part[] = [];
  for (const p of parts.flat()) list.push({ ...p, id: p.id || nextId(list, p.type) });
  const seen = new Set<string>();
  for (const p of list) for (const e of edgesOf(p)) {
    if (seen.has(e)) throw new Error(`two parts on edge ${e}`);
    seen.add(e);
  }
  return { cols, rows, parts: list, ...opts };
}

/** Does anything here need time to settle or keep moving? */
export const moves = (b: Board) => b.parts.some(p => p.type === "capacitor" || p.type === "coil")
  || !!b.pins?.some(p => p.kind === "output" && !!p.hertz && p.level! > 0 && p.level! < 1);

export const withPins = (b: Board, levels: Record<string, number>): Board =>
  ({ ...b, pins: b.pins?.map(p => (p.id in levels ? { ...p, level: levels[p.id] } : p)) });

/** A copy of the board with some parts changed, e.g. `withParts(b, { SW1: { closed: true } })`. */
export function withParts(b: Board, changes: Record<string, Partial<Part>>): Board {
  return { ...b, parts: b.parts.map(p => (changes[p.id] ? { ...p, ...changes[p.id] } : p)) };
}
