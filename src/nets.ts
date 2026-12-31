// Wiring chips by name, the way a schematic does it: every pin gets a net, and equal names are joined.
import type { FigureName } from "./ui/figures";

export interface NetPart {
  id: string;
  name: string;
  /** Resistors, capacitors and the like have pins "1" and "2". */
  look: "chip" | "resistor" | "capacitor" | "led" | "button" | "knob" | "buzzer" | "battery" | "switch" | "motor" | "fuse" | "mosfet" | "diode";
  left: string[];
  right?: string[];
  value?: number;
  values?: number[];
  note?: string;
}
export interface Wiring { nets: Record<string, string>; values: Record<string, number> }
export interface NetsExercise {
  kind: "nets";
  title: string;
  goal: string;
  figure?: FigureName;
  parts: NetPart[];
  /** Names on offer, in the order shown. */
  nets: string[];
  start: Wiring;
  /** Pins the learner can't change, "U1.GND". */
  fixed?: string[];
  /** Pins that may stay empty. */
  spare?: string[];
  checks: { label: string; test(c: NetCtx): boolean; now?(c: NetCtx): string | undefined }[];
  hints: string[];
  solution: Wiring;
  after: string;
}
export const TWO = ["1", "2"];
export const pinsOf = (p: NetPart) => [...p.left, ...(p.right ?? [])];
/** `wire({ U1: "VCC=3V3 GND=GND" }, { R1: 4700 })` */
export function wire(parts: Record<string, string>, values: Record<string, number> = {}): Wiring {
  const nets: Record<string, string> = {};
  for (const [id, list] of Object.entries(parts)) for (const p of list.trim().split(/\s+/)) {
    const [pin, net] = p.split("=");
    if (!net) throw new Error(`no net for ${id}.${pin}`);
    nets[`${id}.${pin}`] = net;
  }
  return { nets, values };
}
export const NONE = "not connected";

export class NetCtx {
  constructor(readonly ex: Pick<NetsExercise, "parts" | "spare">, readonly w: Wiring) {}
  net(pin: string) { const n = this.w.nets[pin]; return n && n !== NONE ? n : undefined; }
  is(pins: Record<string, string>) { return Object.entries(pins).every(([p, n]) => this.net(p) === n); }
  /** One representative pin per independent node. Unassigned pins never count. */
  separate(pins: string[], forbidden: string[] = []) {
    const nets = pins.map(p => this.net(p));
    return nets.every(n => n && !forbidden.includes(n)) && new Set(nets).size === pins.length;
  }
  /** All on one net. */
  joined(...pins: string[]) { const n = this.net(pins[0]); return !!n && pins.every(p => this.net(p) === n); }
  value(id: string) { return this.w.values[id] ?? this.ex.parts.find(p => p.id === id)?.value ?? 0; }
  /** Parts of a kind whose two pins sit on these two nets, either way round. */
  between(look: NetPart["look"], a: string | undefined, b: string | undefined) {
    if (!a || !b || a === b) return [];
    return this.ex.parts.filter(p => p.look === look).filter(p => { const [x, y] = pinsOf(p).map(n => this.net(`${p.id}.${n}`)); return (x === a && y === b) || (x === b && y === a); });
  }
  /** Joined through a part of this kind. */
  through(look: NetPart["look"], pinA: string, pinB: string) { return this.between(look, this.net(pinA), this.net(pinB)); }
  pinsOn(net: string) { return Object.keys(this.w.nets).filter(k => this.w.nets[k] === net); }
  empty() { return this.ex.parts.flatMap(p => pinsOf(p).map(n => `${p.id}.${n}`)).filter(k => !this.net(k) && !this.ex.spare?.includes(k) && this.w.nets[k] !== NONE); }
}

export function reviewNets(ex: NetsExercise, c: NetCtx): { say: string; pins: string[] } {
  const name = (k: string) => { const [id, pin] = k.split("."); const p = ex.parts.find(p => p.id === id)!; return p.look === "chip" ? `${pin} on ${p.name}` : `${id} pin ${pin}`; };
  const list = (a: string[]) => a.slice(0, 3).map(name).join(", ") + (a.length > 3 ? ` and ${a.length - 3} more` : "");
  const loop = ex.parts.filter(p => p.look !== "chip" && pinsOf(p).length === 2 && c.joined(...pinsOf(p).map(n => `${p.id}.${n}`)));
  if (loop.length) return { say: `Both ends of ${loop.map(p => p.id).join(" and ")} are on the same net, so nothing can flow through.`, pins: loop.flatMap(p => pinsOf(p).map(n => `${p.id}.${n}`)) };
  const empty = c.empty();
  if (empty.length) return { say: `Not connected yet: ${list(empty)}.`, pins: empty };
  const lone = [...new Set(Object.values(c.w.nets))].filter(n => n !== NONE && c.pinsOn(n).length === 1).map(n => c.pinsOn(n)[0]);
  if (lone.length) return { say: `A name used only once connects to nothing. Look at ${list(lone)}.`, pins: lone };
  return { say: "Every pin has a partner, but something doesn't do what the goal asks. Compare each check with what's joined to that pin.", pins: [] };
}
