import { describe, expect, it } from "vitest";
import { THREE, edgesOf, moves, type Board } from "../src/engine/board";
import { Live, solve } from "../src/engine/engine";
import { lessons } from "../src/lessons";
import { Ctx, type CircuitExercise, type Demo, type Exercise } from "../src/lessons/types";
import { NetCtx, NONE, pinsOf, type Wiring } from "../src/nets";
import { PcbCtx, type PcbState } from "../src/pcb";

/** Labels of the checks a state doesn't pass. */
function failing(e: Exercise, s: unknown): string[] {
  const left = <C>(checks: { label: string; test(c: C): boolean }[], c: C) => checks.filter(k => !k.test(c)).map(k => k.label);
  switch (e.kind) {
    case "nets": return left(e.checks, new NetCtx(e, s as Wiring));
    case "tune": return left(e.checks, s as Record<string, number>);
    case "pcb": return left(e.checks, new PcbCtx(e, s as PcbState));
    default: return left(e.checks, new Ctx(s as Board, solve(s as Board)));
  }
}

/** Everything in the solution has to be there at the start, or buildable. */
function reachable(e: Exercise) {
  if (e.kind === "nets") {
    const pins = new Set(e.parts.flatMap(p => pinsOf(p).map(n => `${p.id}.${n}`)));
    for (const w of [e.start, e.solution]) for (const [k, n] of Object.entries(w.nets)) {
      expect(pins.has(k), `${e.title}: no pin ${k}`).toBe(true);
      expect(n === NONE || e.nets.includes(n) || e.fixed?.includes(k), `${e.title}: ${n} isn't on offer`).toBe(true);
    }
    for (const k of e.fixed ?? []) expect(e.solution.nets[k], `${e.title}: ${k}`).toBe(e.start.nets[k]);
    for (const [id, v] of Object.entries(e.solution.values)) { const p = e.parts.find(p => p.id === id)!; expect(p.values?.includes(v) || p.value === v, `${e.title}: ${id}`).toBe(true); }
    for (const p of e.parts) if (p.values) expect(p.values).toContain(e.start.values[p.id] ?? p.value);
    return;
  }
  if (e.kind === "tune") {
    for (const c of e.demo.controls ?? []) for (const v of [e.start, e.solution]) {
      expect(v[c.id], `${e.title}: ${c.id}`).toBeTypeOf("number");
      if (c.kind === "slider") { expect(v[c.id]).toBeGreaterThanOrEqual(c.min); expect(v[c.id]).toBeLessThanOrEqual(c.max); expect(Math.abs((v[c.id] - c.min) / c.step - Math.round((v[c.id] - c.min) / c.step))).toBeLessThan(1e-6); }
      else expect(c.options[v[c.id]]).toBeTruthy();
    }
    return;
  }
  if (e.kind === "pcb") {
    const c = new PcbCtx(e, e.solution);
    expect(c.clashes(), `${e.title}: solution shorts`).toEqual([]);
    expect(c.overlaps(), `${e.title}: solution overlaps`).toEqual([]);
    for (const t of [...e.start.tracks, ...e.solution.tracks]) {
      expect(c.nets(), e.title).toContain(t.net);
      if (t.layer) expect(!!e.can.back || !!e.plane).toBe(true);
      if (t.wide) expect(e.can.wide).toBe(true);
    }
    if (!e.can.move) expect(e.solution.at).toEqual(e.start.at);
    for (const p of e.parts) if (p.locked) expect(e.solution.at[p.id]).toEqual(e.start.at[p.id]);
    return;
  }
  const like = (q: Board["parts"][number], p: Board["parts"][number]) => q.type === p.type && edgesOf(q).sort().join() === edgesOf(p).sort().join();
  for (const p of e.solution.parts) {
    const kept = e.start.parts.find(q => like(q, p) && q.value === p.value);
    if (kept) continue;
    const k = e.kit.find(k => k.type === p.type);
    expect(k, `${e.title}: no ${p.type} in the kit`).toBeTruthy();
    if (k!.values) expect(k!.values, `${e.title}: ${p.id}`).toContain(p.value);
  }
  for (const p of e.start.parts.filter(p => p.locked))
    expect(e.solution.parts.some(q => like(q, p)), `${e.title}: ${p.id} is locked but not in the solution`).toBe(true);
}

const settings = (d: Demo) => {
  const cs = d.controls ?? [];
  const sets = cs.map(c => (c.kind === "slider" ? [c.min, c.start, c.max] : c.options.map((_, i) => i)));
  let all: Record<string, number>[] = [{}];
  cs.forEach((c, i) => { all = all.flatMap(v => sets[i].map(x => ({ ...v, [c.id]: x }))); });
  return all;
};
function tryDemo(d: Demo, allowShort = false) {
  for (const v of settings(d)) {
    const where = `${d.label} ${JSON.stringify(v)}`;
    if (d.plot) { const p = d.plot(v); for (const l of p.lines) { expect(l.pts.length, where).toBeGreaterThan(1); for (const [x, y] of l.pts) { expect(Number.isFinite(x) && Number.isFinite(y), where).toBe(true); expect(x, where).toBeLessThanOrEqual(p.x.max * 1.001); } } }
    if (!d.make) {
      for (const bar of d.bars?.(null as never, null as never, v) ?? []) {
        expect(bar.value, where).toBeGreaterThanOrEqual(-1e-9);
        expect(bar.value, `${where}: ${bar.label}`).toBeLessThanOrEqual(bar.max * 1.001);
      }
      d.readouts?.(null as never, null as never, v);
      continue;
    }
    const b = d.make(v), s = moves(b) ? new Live(b).advance(0.03) : solve(b, d.meter);
    if (!allowShort) expect(s.short, where).toBe(false);
    for (const bar of d.bars?.(s, b, v) ?? []) { expect(bar.value, where).toBeGreaterThanOrEqual(-1e-9); expect(bar.value, `${where}: ${bar.label}`).toBeLessThanOrEqual(bar.max * 1.001); }
    d.readouts?.(s, b, v);
  }
}

for (const { lesson } of lessons) describe(lesson.title, () => {
  for (const kind of ["build", "debug"] as const) {
    const e = lesson[kind];
    it(`${kind}: starts unsolved, and the solution passes`, () => {
      expect(failing(e, e.start), "should fail at the start").not.toEqual([]);
      expect(failing(e, e.solution)).toEqual([]);
      reachable(e);
      if (e.kind === "tune") tryDemo(e.demo);
    });
  }
  it("demos run at every setting, and fill their bars", () => {
    for (const b of lesson.read) if ("demo" in b) tryDemo(b.demo);
    for (const q of lesson.predict) if (q.show) tryDemo(q.show, true);
  });
  it("every question has a picture and a valid answer", () => {
    for (const q of lesson.predict) { expect(q.options[q.answer]).toBeTruthy(); expect(!!q.show?.make || !!q.figure, q.ask).toBe(true); }
  });
  it("parts with three legs fit on the board", () => {
    for (const e of [lesson.build, lesson.debug]) if (!e.kind || e.kind === "circuit") for (const p of (e as CircuitExercise).solution.parts)
      if (THREE.includes(p.type)) expect(Math.abs(p.a[0] - p.b[0]) + Math.abs(p.a[1] - p.b[1])).toBe(2);
  });
});

describe("numbers quoted in the text", () => {
  const by = (id: string) => lessons.find(l => l.lesson.id === id)!.lesson as unknown as Record<"build" | "debug", CircuitExercise>;
  const at = (b: Board) => new Ctx(b, solve(b));
  it("match the simulator", () => {
    expect(at(by("ohm").build.solution).amps("BT1")).toBeCloseTo(0.0106, 4);
    expect(at(by("ohm").debug.start).amps("BT1")).toBeCloseTo(0.022, 4);
    expect(at(by("power").debug.solution).amps("LA1")).toBeCloseTo(0.03, 4);
    expect(at(by("divider").debug.start).pin("GPIO1")!.volts).toBeCloseTo(1.79, 2);
    expect(at(by("divider").debug.solution).pin("GPIO1")!.volts).toBeCloseTo(3.21, 2);
    expect(at(by("divider").build.solution).amps("BT1")).toBeCloseTo(21e-6, 7);
    expect(at(by("loading").debug.start).pin("GPIO2")!.volts).toBeCloseTo(0.47, 2);
    expect(at(by("schematic").debug.start).pin("GPIO1")!.volts).toBeCloseTo(2.2, 2);
    expect(at(by("voltage").debug.start).across("LA1")).toBeCloseTo(1.5, 3);
    expect(at(by("series-parallel").debug.start).across("LA1")).toBeCloseTo(1.5, 3);
    expect(at(by("pull-up").debug.start).pin("GPIO4")!.state).toBe("LOW");
  });
  it("accept other sensible answers, and reject near misses", () => {
    const e = by("power").debug;
    const one220 = { ...e.start, parts: e.start.parts.map(p => (p.type === "resistor" ? { ...p, value: 220 } : p)) };
    expect(failing(e, one220)).toEqual(["Every resistor stays under 125 mW"]);
    const d = by("divider").build;
    const small = { ...d.solution, parts: d.solution.parts.map(p => (p.type === "resistor" ? { ...p, value: 10000 } : p)) };
    expect(failing(d, small)).toEqual(["Battery gives less than 50 µA"]);
    const alt = { ...d.solution, parts: d.solution.parts.map(p => (p.type === "resistor" ? { ...p, value: 47000 } : p)) };
    expect(failing(d, alt)).toEqual([]);
  });
});

it("every board exports to a CircuitJS file", async () => {
  const { toCircuitJS } = await import("../src/engine/engine");
  for (const { lesson } of lessons) for (const e of [lesson.build, lesson.debug]) {
    if (e.kind && e.kind !== "circuit") continue;
    const t = toCircuitJS(e.solution);
    expect(t).not.toMatch(/NaN|undefined/);
    expect(t.trim().split("\n").length).toBeGreaterThan(e.solution.parts.length);
  }
});
