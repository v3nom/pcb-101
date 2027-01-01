import { expect, it } from "vitest";
import { lessons } from "../src/lessons";
import { gpio } from "../src/lessons/gadget";
import { Ctx, type CircuitExercise } from "../src/lessons/types";
import { part, wires, withParts, withPins } from "../src/engine/board";
import { Live, record, solve, toCircuitJS } from "../src/engine/engine";
import { NetCtx } from "../src/nets";
import { PcbCtx, route, track, via } from "../src/pcb";
import { i2cWrite } from "../src/ui/figures";

const get = (id: string) => lessons.find(l => l.lesson.id === id)!.lesson;

// In each of these exercises the solution uses one name per distinct electrical node.
// Merging endpoints together preserves the local joins but introduces a short.
for (const id of ["usb-c", "spi", "inputs-outputs", "h-bridge", "servo", "car-power", "whole-schematic"]) {
  const { build, debug } = get(id);
  for (const e of [build, debug]) if (e.kind === "nets") {
    it(e.title + " rejects merged nodes even if both endpoints move", () => {
      const { nets, values } = e.solution;
      for (const from of new Set(Object.values(nets))) {
        const pins = Object.keys(nets).filter(pin => nets[pin] === from);
        if (pins.some(pin => e.fixed?.includes(pin))) continue;
        for (const to of e.nets) {
          if (from === to) continue;
          const changed = { ...nets };
          for (const pin of pins) changed[pin] = to;
          const c = new NetCtx(e, { nets: changed, values });
          expect(e.checks.every(k => k.test(c)), from + " joined to " + to).toBe(false);
        }
      }
    });
  }
}

it("allows a USB signal rename and a reversed CC resistor", () => {
  const e = get("usb-c").build;
  if (e.kind !== "nets") throw Error(e.title);
  const w = structuredClone(e.solution);
  for (const [k, n] of Object.entries(w.nets)) {
    if (n === "CC1") w.nets[k] = "CC2";
    if (n === "CC2") w.nets[k] = "CC1";
  }
  [w.nets["R1.1"], w.nets["R1.2"]] = [w.nets["R1.2"], w.nets["R1.1"]];
  const c = new NetCtx(e, w);
  expect(e.checks.every(k => k.test(c))).toBe(true);
});

it("reserves each gadget GPIO once and agrees with each component exercise", () => {
  const final = get("whole-schematic").build;
  if (final.kind !== "nets") throw Error(final.title);
  expect(new Set(Object.values(gpio)).size).toBe(Object.keys(gpio).length);
  for (const [net, pin] of Object.entries(gpio)) {
    expect(final.solution.nets["U1." + pin]).toBe(net);
    expect(new NetCtx(final, final.solution).pinsOn(net)).toHaveLength(2);
  }
  for (const e of [get("usb-c").build, get("i2c").build, get("spi").build, get("spi").debug, get("inputs-outputs").build]) {
    if (e.kind !== "nets") throw Error(e.title);
    for (const [pin, n] of Object.entries(e.solution.nets)) {
      if (pin.startsWith("U1.GPIO")) expect(final.solution.nets[pin]).toBe(n);
    }
  }
});

it("shows gate current separately from lamp current", () => {
  const d = get("mosfet").predict[0].show!, b = d.make!({}), s = solve(b);
  expect(s.amps.get("LA1")).toBeCloseTo(.060, 3);
  expect(Math.abs(s.amps.get("Gate")!)).toBeLessThan(1e-6);
  expect(d.readouts!(s, b, {})[1].value).toMatch(/^0\s*mA$/);
});

it("replays the EN ramp after a second power-up", () => {
  const b = get("rc").predict[1].show!.make!({}), live = new Live(b);
  for (let cycle = 0; cycle < 2; cycle++) {
    live.change(withParts(b, { SW1: { closed: true } }));
    expect(live.advance(.01).volts.get("3,1")).toBeLessThan(.825);
    for (let i = 0; i < 80; i++) live.advance(.05);
    expect(live.last.volts.get("3,1")).toBeGreaterThan(3.2);
    live.change(withParts(b, { SW1: { closed: false } }));
    live.advance(.04);
  }
});

it("limits every step of first power-up and recovers when the bridge is removed", () => {
  const e = get("order").debug as CircuitExercise;
  let end = 0;
  const ok = record(e.start, { dt: .0001, seconds: .02, events: [[.01, () => e.solution]] }, s => {
    const i = s.amps("BT1");
    end = s.volts([3, 0]);
    expect(i).toBeGreaterThanOrEqual(0);
    expect(i).toBeLessThanOrEqual(.100001);
    expect(end).toBeGreaterThanOrEqual(-1e-6);
    expect(end).toBeLessThanOrEqual(3.3);
    if (s.t <= .01) expect(i).toBeCloseTo(.1, 5);
  });
  expect(ok).toBe(true);
  expect(end).toBeCloseTo(3.25, 2);
});

it("clocks out 0x6A, write and ACK, with only START and STOP changing SDA while SCL is high", () => {
  const { sda, scl } = i2cWrite(0x6a);
  let bits = "", transitions = "";
  for (let i = 1; i < scl.length; i++) {
    if (scl[i] === "1" && scl[i-1] === "0") bits += sda[i];
    if (sda[i] !== sda[i-1] && scl[i] === "1") transitions += sda[i];
  }
  expect(bits.slice(0, 9)).toBe("110101000");
  expect(transitions).toBe("01");
});

it("starts with a Standard-mode pull-up and fixes Fast-mode timing", () => {
  const e = get("i2c").debug;
  if (e.kind !== "tune") throw Error(e.title);
  const rise = (r: number) => e.demo.readouts!(null as never, null as never, {r})[0].value;
  expect(rise(e.start.r)).toMatch(/^398\s*ns$/);
  expect(rise(e.solution.r)).toMatch(/^186\s*ns$/);
});

it("uses the same 200 Hz threshold for PWM grading and feedback", () => {
  const e = get("pwm").debug;
  if (e.kind !== "tune") throw Error(e.title);
  for (const f of [100, 180, 200, 220]) {
    const v = { f, d: 20 };
    expect(e.demo.readouts!(null as never, null as never, v)[1].value).toBe(f >= 200 ? "meets target" : "below target");
    expect(e.checks.every(k => k.test(v))).toBe(f >= 200);
  }
});

it("keeps the boot mode sampled at reset after BOOT is released", () => {
  const d = get("boot").predict[1].show!;
  for (const boot of [0, 1]) {
    const b = withParts(d.make!({boot}), { SW1: {closed:false} });
    expect(d.readouts!(solve(b), b, {boot})[0].value).toBe(boot ? "run" : "download");
  }
});

it("retains the full reverse path and shows rotation in place", () => {
  const e = get("steering").build;
  if (e.kind !== "tune") throw Error(e.title);
  const plot = e.demo.plot!({t:-100,s:0});
  expect(plot.lines[0].pts.at(-1)![1]).toBeCloseTo(-1.2);
  expect(plot.y.min).toBeLessThan(-1.2);
  const spin = e.demo.plot!({t:0,s:100});
  expect(spin.heading).toBeGreaterThan(0);
  expect(spin.lines[0].pts.every(([x,y]) => x === 0 && y === 0)).toBe(true);
});

it("requires a real back connection instead of a disconnected via pair", () => {
  const e = get("layers").build;
  if (e.kind !== "pcb") throw Error(e.title);
  const s = structuredClone(e.start);
  for (const net of ["SCL", "MOTION", "SDA"]) {
    const [a,b] = new PcbCtx(e, s).pads().filter(p => p.net === net);
    s.tracks.push({net, layer:0, wide:false, path:route(e, s, net, 0, [a.x,a.y], [b.x,b.y])!});
  }
  s.vias.push(via("SDA", 6, 2), via("SDA", 8, 2));
  s.tracks.push(track("SDA", 1, "6,2 8,2"));
  const c = new PcbCtx(e, s);
  expect(c.allRouted()).toBe(true);
  expect(c.clashes()).toEqual([]);
  expect(e.checks.every(k => k.test(c))).toBe(false);
});

it("measures copper steps to a ground via, including split tracks", () => {
  const e = get("ground").build;
  if (e.kind !== "pcb") throw Error(e.title);
  const s = structuredClone(e.solution);
  s.vias.pop();
  s.tracks.push(track("GND", 0, "4,3 4,2"));
  s.vias.push(via("GND", 4, 2));
  const c = new PcbCtx(e, s);
  expect(c.groundReturns(2)).toBe(true);
  s.vias.pop();
  s.tracks.push(track("GND", 0, "4,2 5,2"));
  s.vias.push(via("GND", 5, 2));
  expect(c.allRouted()).toBe(true);
  expect(c.clashes()).toEqual([]);
  expect(e.checks.every(k => k.test(c))).toBe(false);
});

it("rejects bypassing the loose contact in the capacitor holdup exercise", () => {
  const e = get("capacitor").build as CircuitExercise;
  const cheated = {
    ...e.start,
    parts: [
      ...e.start.parts,
      ...wires("0,1 1,1 1,0").map((w, i) => ({ ...w, id: `WC${i}` })),
      part("capacitor", "2,1 2,2", 1e-6, { id: "C1" }),
    ],
  };
  const c = new Ctx(cheated, solve(cheated));
  expect(e.checks.every(k => k.test(c))).toBe(false);
});

it("starts the buzzer debug exercise healthy until GPIO5 goes HIGH", () => {
  const e = get("mosfet").debug as CircuitExercise;
  expect(e.start.pins?.find(p => p.id === "GPIO5")?.level).toBe(0);
  expect(solve(e.start).short).toBe(false);
  expect(solve(withPins(e.start, { GPIO5: 1 })).short).toBe(true);
});

it("exports enhancement-mode PMOS with drain on post 1 and source on post 2", () => {
  const e = get("power-path").build as CircuitExercise;
  const lines = toCircuitJS(e.solution).trim().split("\n");
  const idx = lines.findIndex(l => l.startsWith("f ") && l.includes(" 33 "));
  expect(idx).toBeGreaterThan(-1);
  expect(lines[idx]).toMatch(/ 33 1\.2 4$/);
  // In power-path, PMOS is at a=2,0 (Source, 288 96) to b=2,2 (Drain, 288 288).
  // CircuitJS PMOS post 1 is Drain (q1 -> p.b) and post 2 is Source (q2 -> p.a).
  expect(lines[idx + 1]).toMatch(/288 288 0$/);
  expect(lines[idx + 2]).toMatch(/288 96 0$/);
});

it("rejects a 1 kΩ pull-up in the schematic exercise", () => {
  const e = get("schematic").build as CircuitExercise;
  const tooLow = {
    ...e.solution,
    parts: e.solution.parts.map(p => (p.id === "R3" ? { ...p, value: 1000 } : p)),
  };
  const c = new Ctx(tooLow, solve(tooLow));
  expect(e.checks.every(k => k.test(c))).toBe(false);
});


it("counts the H-bridge's 16 switch settings as the lesson does", () => {
  const { lesson } = lessons.find(l => l.lesson.id === "h-bridge")!;
  const demo = lesson.read.flatMap(b => "demo" in b ? [b.demo] : [])[0];
  const count = { drive: 0, brake: 0, coast: 0, short: 0 };
  for (let setting = 0; setting < 16; setting++) {
    const board = demo.make!({});
    const switches = board.parts.filter(p => p.type === "switch");
    expect(switches).toHaveLength(4);
    switches.forEach((p, i) => { p.closed = !!(setting >> i & 1); });
    const on = switches.filter(p => p.closed).map(p => p.id).join();
    const s = solve(board);
    if (s.short) count.short++;
    else if (Math.abs(s.amps.get("M1") ?? 0) > 1e-3) count.drive++;
    else if (on === "SW1,SW3" || on === "SW2,SW4") count.brake++;
    else count.coast++;
  }
  expect(count).toEqual({ drive: 2, brake: 2, coast: 5, short: 7 });
  expect(lesson.build.after).toContain("two drive, two brake, five coast and seven short");
});

it("names earlier lessons by topic, not by number", () => {
  expect(JSON.stringify(lessons.map(l => l.lesson))).not.toMatch(/\bLesson \d/);
});
