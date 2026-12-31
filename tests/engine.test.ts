import { describe, expect, it } from "vitest";
import { board, part, wires } from "../src/engine/board";
import { solve } from "../src/engine/engine";

const loop = (...parts: any[]) => board(4, 4, parts);

describe("engine", () => {
  it("follows Ohm's law, and wires carry the same current", () => {
    const s = solve(loop(part("battery", "0,1 0,0", 5), part("resistor", "0,0 1,0", 500), wires("1,0 1,1 0,1")));
    expect(s.amps.get("R1")).toBeCloseTo(0.01, 9);
    expect(s.amps.get("BT1")).toBeCloseTo(0.01, 9);
    expect(s.amps.get("W1")).toBeCloseTo(0.01, 9);
    expect(s.watts.get("R1")).toBeCloseTo(0.05, 9);
    expect(s.volts.get("0,0")).toBeCloseTo(5, 9);
    expect(s.volts.get("1,1")).toBeCloseTo(0, 9);
  });
  it("no loop, no current", () => {
    const s = solve(loop(part("battery", "0,1 0,0", 5), part("resistor", "0,0 1,0", 500), wires("1,0 1,1")));
    expect(Math.abs(s.amps.get("R1")!)).toBeLessThan(1e-6);
  });
  it("spots shorts, including through a closed switch", () => {
    const s = solve(loop(part("battery", "0,1 0,0"), wires("0,0 1,0"), part("switch", "1,0 1,1", 0, { closed: true }), wires("1,1 0,1")));
    expect(s.short).toBe(true);
    expect(s.shortPath.sort()).toEqual(["BT1", "SW1", "W1", "W2"]);
  });
  it("calls unequal cells side by side a short", () => {
    const s = solve(loop(part("battery", "0,1 0,0", 3), part("battery", "1,1 1,0", 1.5), wires("0,0 1,0"), wires("0,1 1,1")));
    expect(s.short).toBe(true);
  });
  it("lets equal cells sit side by side", () => {
    const s = solve(loop(part("battery", "0,1 0,0", 3), part("battery", "1,1 1,0", 3), wires("0,0 1,0 2,0"), wires("0,1 1,1 2,1"), part("resistor", "2,0 2,1", 1000)));
    expect(s.short).toBe(false);
    expect(s.amps.get("R1")).toBeCloseTo(0.003, 9);
  });
  it("copes with a ring of wires", () => {
    const s = solve(loop(part("battery", "0,1 0,0", 5), wires("0,0 1,0 2,0 2,1 1,1"), wires("1,0 1,1"), part("resistor", "1,1 1,2", 1000), wires("1,2 0,2 0,1")));
    expect(s.amps.get("R1")).toBeCloseTo(0.005, 9);
  });
  it("splits current in parallel branches", () => {
    const s = solve(loop(part("battery", "0,1 0,0", 3), wires("0,0 1,0 2,0"), part("resistor", "1,0 1,1", 1000), part("resistor", "2,0 2,1", 3000), wires("2,1 1,1 0,1")));
    expect(s.amps.get("BT1")).toBeCloseTo(0.004, 9);
    expect(Math.abs(s.amps.get("W1")!)).toBeCloseTo(0.004, 9);
    expect(Math.abs(s.amps.get("W2")!)).toBeCloseTo(0.001, 9);
  });
  it("reads a meter both ways round, and 0 on loose pads", () => {
    const b = loop(part("battery", "0,1 0,0", 1.5));
    expect(solve(b, { red: [0, 0], black: [0, 1] }).meter).toBeCloseTo(1.5, 6);
    expect(solve(b, { red: [0, 1], black: [0, 0] }).meter).toBeCloseTo(-1.5, 6);
    expect(solve(b, { red: [3, 3], black: [0, 1] }).meter).toBeCloseTo(0, 6);
  });
  it("reads pins as high, low, in between and floating", () => {
    const pin = (parts: any[]) => solve(board(4, 4, [part("battery", "0,2 0,1", 3.3), ...parts], { gnd: [0, 2], pins: [{ id: "GPIO4", at: [2, 1], kind: "digital" }] })).pins.get("GPIO4")!;
    expect(pin([part("resistor", "0,1 1,1", 10000), wires("1,1 2,1")]).state).toBe("HIGH");
    expect(pin([wires("0,2 1,2 2,2 2,1")]).state).toBe("LOW");
    expect(pin([wires("2,1 2,0")]).state).toBe("floating");
    expect(pin([part("resistor", "0,1 1,1", 10000), wires("1,1 2,1"), part("resistor", "2,1 2,2", 10000), wires("2,2 1,2 0,2")]).state).toBe("between");
  });
  it("turns a pot from end to end", () => {
    const v = (turn: number) => solve(board(4, 4, [part("battery", "0,2 0,1", 3.3), wires("0,1 0,0 1,0 2,0"), part("pot", "2,2 2,0", 10000, { turn }), wires("2,2 1,2 0,2")])).volts.get("2,1");
    expect(v(0)).toBeCloseTo(0, 6);
    expect(v(0.5)).toBeCloseTo(1.65, 6);
    expect(v(1)).toBeCloseTo(3.3, 6);
  });
});
