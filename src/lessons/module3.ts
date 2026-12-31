import { board, part, wires, withParts, type Board, type Part, type Pt } from "../engine/board";
import { record } from "../engine/engine";
import * as fmt from "../ui/format";
import { between, sayNum, type Ctx, type Demo, type Module } from "./types";

const lock = { locked: true, fixed: true };
const supply = (v: number, name: string, at = "0,2 0,1") => part("battery", at, v, { ...lock, name });
const w = (path: string) => wires(path, { locked: true });

// ---- Capacitors ----
const LOAD = 110;
const slow = { dt: 1e-4, speed: 0.02 };
const gap = (cap: Part | Part[], more: Partial<Board> = {}): Board => board(4, 4, [
  supply(3.3, "3.3 V"), w("0,1 0,0"), part("switch", "0,0 1,0", 0, { ...lock, closed: true, name: "Contact" }), w("1,0 2,0"), w("2,0 3,0 3,1"),
  part("lamp", "3,1 3,2", LOAD, { ...lock, name: "Load", rated: 0.099 }), w("3,2 3,3 0,3 0,2"), cap,
], { time: slow, ...more });
const good = (c = 1e-3) => gap([...wires("2,0 2,1"), part("capacitor", "2,1 2,2", c), ...wires("2,2 2,3")]);
const across = (s: { volts(p: Pt): number }) => s.volts([3, 1]) - s.volts([3, 2]);
/** Lowest load voltage while the contact opens for 10 ms. */
function dip(c: Ctx) {
  let low = 9;
  const ok = c.allClosed(true).run({ seconds: 0.07, dt: 2e-4, events: [[0.05, b => withParts(b, { SW1: { closed: false } })], [0.06, b => withParts(b, { SW1: { closed: true } })]] },
    s => { if (s.t > 0.045) low = Math.min(low, across(s)); });
  return ok ? low : 0;
}
const gapChecks = [
  { label: "The load gets a steady 3.3 V", test: (c: Ctx) => { let v = 0; return c.of("capacitor").length > 0 && c.allClosed(false).across("LA1") < 0.1 && c.allClosed(true).run({ seconds: 1.5, dt: 2e-3 }, s => { v = across(s); }) && v > 3.2; },
    now: (c: Ctx) => { let v = NaN; if (c.allClosed(true).run({ seconds: 1.5, dt: 2e-3 }, s => { v = across(s); })) return sayNum(v, fmt.volts); return undefined; } },
  { label: "It stays above 3.0 V through a 10 ms gap", test: (c: Ctx) => c.allClosed(false).across("LA1") < 0.1 && dip(c) >= 3,
    now: (c: Ctx) => c.allClosed(false).across("LA1") < 0.1 ? sayNum(dip(c), fmt.volts) : undefined },
];

// ---- RC timing ----
const rc = (r: number, c: number, swap = false, on = false, o: Partial<Part> = {}): Board => board(4, 4, [
  supply(3.3, "3.3 V"), w("0,1 0,0"), part("switch", "0,0 1,0", 0, { ...lock, closed: on, name: "Power" }), w("1,0 2,0"),
  swap ? part("capacitor", "2,0 2,1", c, o) : part("resistor", "2,0 2,1", r, o), swap ? part("resistor", "2,1 2,2", r, o) : part("capacitor", "2,1 2,2", c, o),
  wires("2,2 2,3", o), w("2,3 0,3 0,2"), wires("2,1 3,1", o),
], { gnd: [0, 3], pins: [{ id: "EN", at: [3, 1], kind: "digital" }], time: { ...slow, restartOnClose: "SW1" } });
/** When the EN pin turns HIGH after power-up, and whether it stays there. */
function wakes(c: Ctx) {
  let at = NaN, end = 0;
  c.allClosed(false).run({ seconds: 0.4, dt: 2e-4, events: [[0.001, b => withParts(b, { SW1: { closed: true } })]] },
    s => { const v = s.volts([3, 1]); end = v; if (Number.isNaN(at) && v >= 2.475) at = s.t - 0.001; });
  return { at, end };
}
const rcChecks = [
  { label: "EN ends up HIGH and stays there", test: (c: Ctx) => wakes(c).end > 2.475,
    now: (c: Ctx) => sayNum(wakes(c).end, fmt.volts) },
  { label: "It gets there 5 to 50 ms after power-on", test: (c: Ctx) => { const x = wakes(c); return x.end > 2.475 && between(x.at, 0.005, 0.05); },
    now: (c: Ctx) => { const x = wakes(c); return Number.isFinite(x.at) ? fmt.seconds(x.at) : "never HIGH"; } },
];

// ---- LEDs ----
const ledPin = (r: number, flip = false, level = 1, o: Partial<Part> = {}): Board => board(4, 4, [
  supply(3.3, "3.3 V"), w("0,2 0,3 3,3"), part("resistor", "2,1 2,2", r, o), part("led", flip ? "2,3 2,2" : "2,2 2,3", 0, o),
], { gnd: [0, 3], pins: [{ id: "GPIO5", at: [2, 1], kind: "output", level }] });
const ledAmps = (c: Ctx) => Math.max(0, ...c.of("led").map(p => c.sol.amps.get(p.id) ?? 0));
const ledChecks = [
  { label: "GPIO5 HIGH: the LED gets 4 to 7 mA", test: (c: Ctx) => between(ledAmps(c.pins({ GPIO5: 1 })), 0.004, 0.007),
    now: (c: Ctx) => c.of("led").length ? sayNum(ledAmps(c.pins({ GPIO5: 1 })), fmt.amps) : undefined },
  { label: "GPIO5 LOW: the LED is dark", test: (c: Ctx) => c.of("led").length > 0 && ledAmps(c.pins({ GPIO5: 0 })) < 1e-5 },
];
const ledLoop = (r: number | null, flip = false): Board => board(4, 4, [
  supply(3.3, "3.3 V"), wires("0,1 0,0 2,0"), r === null ? wires("2,0 2,1") : part("resistor", "2,0 2,1", r), part("led", flip ? "2,2 2,1" : "2,1 2,2"), wires("2,2 2,3 0,3 0,2"),
]);

// ---- Transistors ----
const LAMP5 = { ...lock, rated: 0.3 };
const npn = (rb: number, level: number, flip = false, o: Partial<Part> = {}): Board => board(4, 4, [
  supply(5, "5 V"), w("0,1 0,0 3,0"), part("lamp", "3,0 3,1", 83, LAMP5), part("npn", flip ? "3,3 3,1" : "3,1 3,3", 0, o), part("resistor", "2,2 3,2", rb, o), w("3,3 0,3 0,2"),
], { gnd: [0, 3], pins: [{ id: "GPIO5", at: [2, 2], kind: "output", level }] });
const pinAmps = (c: Ctx, at: Pt) => Math.abs((3.3 - c.volts(at)) / 30);
const npnChecks = [
  { label: "GPIO5 HIGH: the lamp gets at least 4.5 V", test: (c: Ctx) => c.pins({ GPIO5: 1 }).across("LA1") >= 4.5,
    now: (c: Ctx) => sayNum(c.pins({ GPIO5: 1 }).across("LA1"), fmt.volts) },
  { label: "GPIO5 LOW: the lamp is dark", test: (c: Ctx) => c.of("npn").length > 0 && c.pins({ GPIO5: 0 }).across("LA1") < 0.2 },
  { label: "GPIO5 gives less than 5 mA", test: (c: Ctx) => c.of("npn").length > 0 && pinAmps(c.pins({ GPIO5: 1 }), [2, 2]) < 0.005,
    now: (c: Ctx) => c.of("npn").length ? sayNum(pinAmps(c.pins({ GPIO5: 1 }), [2, 2]), fmt.amps) : undefined },
];

const buzzer = (diode: "none" | "right" | "wrong", level: number, o: Partial<Part> = {}): Board => board(4, 4, [
  supply(5, "5 V"), w("0,1 0,0 3,0"), part("coil", "3,0 3,1", 40, lock), part("nmos", "3,1 3,3", 0, o), wires("2,2 3,2", o), w("3,3 0,3 0,2"),
  diode === "none" ? [] : [part("diode", diode === "right" ? "2,1 2,0" : "2,0 2,1", 0, o), ...wires("2,1 3,1", o)],
], { gnd: [0, 3], pins: [{ id: "GPIO5", at: [2, 2], kind: "output", level }], time: { dt: 1e-4, speed: 0.05 } });
/** Highest voltage at the switch when the buzzer is turned off, and the most the supply gave. */
function kick(b: Board) {
  let volts = 0, amps = 0;
  const ok = record(b, { seconds: 0.0045, dt: 5e-6, levels: { GPIO5: t => (t < 0.003 ? 1 : 0) } }, s => { volts = Math.max(volts, s.volts([3, 1])); amps = Math.max(amps, Math.abs(s.amps("BT1"))); });
  return ok ? { volts, amps } : { volts: Infinity, amps: Infinity };
}
let kicks: { without: number; with: number } | null = null;
const seen = () => (kicks ??= { without: kick(buzzer("none", 0)).volts, with: kick(buzzer("right", 0)).volts });
const buzzerChecks = [
  { label: "GPIO5 HIGH: the buzzer gets at least 4.5 V", test: (c: Ctx) => { const x = c.pins({ GPIO5: 1 }); return x.across("BZ1") >= 4.5 && x.amps("BT1") < 0.5; },
    now: (c: Ctx) => { const x = c.pins({ GPIO5: 1 }); return x.sol.short ? "short circuit" : sayNum(x.across("BZ1"), fmt.volts); } },
  { label: "GPIO5 LOW: the buzzer is silent", test: (c: Ctx) => c.of("nmos").length > 0 && c.pins({ GPIO5: 0 }).across("BZ1") < 0.2 },
  { label: "No spike above 10 V when it switches off", test: (c: Ctx) => { if (!c.of("nmos").length || c.sol.short) return false; const k = kick(c.board); return k.volts < 10 && k.amps < 0.5; },
    now: (c: Ctx) => { if (!c.of("nmos").length || c.sol.short) return undefined; const k = kick(c.board); return Number.isFinite(k.volts) ? `${Math.round(k.volts)} V spike` : undefined; } },
];

const charging: Demo = {
  label: "Filling a capacitor", tip: "Close the switch and watch it fill. Then open it again.",
  make: () => board(4, 4, [supply(3.3, "3.3 V"), wires("0,1 0,0"), part("switch", "0,0 1,0"), part("resistor", "1,0 2,0", 1000), wires("2,0 2,1"), part("capacitor", "2,1 2,2", 1e-3), wires("2,2 2,3"),
    wires("2,0 3,0 3,1"), part("resistor", "3,1 3,2", 10000), wires("3,2 3,3 0,3 0,2")], { gnd: [0, 3], time: { dt: 2e-3, speed: 1 } }),
  scope: { pads: [{ at: [2, 1], label: "Capacitor" }], seconds: 8, volts: 3.3 },
  readouts: s => [{ label: "Into the capacitor", value: fmt.amps(s.amps.get("C1")!) }],
};

export const module3: Module = {
  id: "parts", title: "Capacitors, LEDs and transistors", tone: "coral",
  lessons: [
    {
      id: "capacitor", title: "A capacitor stores charge", minutes: 15,
      board: "When the ESP32 turns its radio on, it suddenly wants several times more current. Small capacitors next to it cover the gap until the supply catches up.",
      read: [
        { p: "A **capacitor** is two metal plates with a thin insulator between them. Charge can't cross the gap, but it can pile up: extra electrons on one plate, too few on the other. Connect a battery and it fills until its voltage matches the battery's. Disconnect both plates and an ideal capacitor keeps its charge." },
        { demo: charging },
        { p: "The two resistors here divide 3.3 V down to 3.0 V. As the capacitor approaches 3.0 V, current into it fades to zero. Open the switch and it discharges through the 10 kΩ resistor. So a full capacitor **blocks steady current** and only lets **changes** through." },
        { p: "How much it holds is its **capacitance**, measured in **farads (F)**. One farad holds 1 coulomb for every volt. That's enormous, so real parts are in microfarads (µF), **nanofarads (nF)**, which are a thousand times smaller, and **picofarads (pF)**, a thousand times smaller again." },
        { formula: "Q = C × V", say: "Q is the charge in coulombs, C is the capacitance in farads, and V is the voltage." },
        { h: "What it does on your board" },
        { p: "Chips don't draw current smoothly. They take it in gulps lasting a few billionths of a second, too fast for a regulator a few centimetres away. A **decoupling capacitor**, usually 100 nF, sits right beside each chip's power pin and supplies those gulps. A bigger one, 10 µF or more, covers slower dips for the whole board." },
        { warn: "Large can-shaped capacitors, called electrolytics, have a + and a − side. Connected backwards they heat up and can burst. The tiny ceramic ones you'll mostly use have no direction." },
      ],
      predict: [
        { ask: "A capacitor is in line with a lamp. You switch on and wait a few seconds. What does the lamp do?",
          options: ["It stays lit", "It flashes, then goes dark", "It never lights"], answer: 1,
          why: "Current flows only while the capacitor fills. Once it's full, nothing moves.",
          show: { label: "A capacitor in series with a lamp", tip: "Tap the switch and watch the lamp.", make: () => board(4, 4, [supply(3, "3 V"), wires("0,1 0,0"), part("switch", "0,0 1,0"), part("capacitor", "1,0 2,0", 4.7e-3), wires("2,0 3,0 3,1"), part("lamp", "3,1 3,2", 100), wires("3,2 3,3 0,3 0,2")], { time: { dt: 2e-3, speed: 1 } }),
            readouts: s => [{ label: "Current", value: fmt.amps(s.amps.get("LA1")!) }] } },
        { ask: "Two equal capacitors sit side by side, in parallel. Together they act like one capacitor that is…",
          options: ["Half as big", "The same size", "Twice as big"], answer: 2,
          why: "Both fill to the same voltage and each stores its own charge, so the amounts add. It's the opposite of resistors, which add in series.",
          show: { label: "Two capacitors in parallel", make: () => board(4, 4, [supply(3.3, "3.3 V"), wires("0,1 0,0 1,0"), part("resistor", "1,0 2,0", 1000), wires("2,0 3,0 3,1"), wires("2,0 2,1"), part("capacitor", "2,1 2,2", 4.7e-4), part("capacitor", "3,1 3,2", 4.7e-4), wires("2,2 2,3"), wires("3,2 3,3 0,3 0,2")], { gnd: [0, 3], time: { dt: 2e-3, speed: 1 } }), scope: { pads: [{ at: [2, 1], label: "Both" }], seconds: 6, volts: 3.3 } } },
      ],
      build: {
        title: "Ride through the gap", goal: "A loose contact cuts the supply for **10 ms** at a time. The load needs 30 mA. Keep it above **3.0 V** through each gap. Tap the contact to try it.",
        start: gap([]), kit: [{ type: "wire" }, { type: "capacitor", values: [1e-6, 1e-5, 1e-4, 1e-3] }],
        scope: { pads: [{ at: [3, 1], label: "Load" }], seconds: 0.2, volts: 3.3 }, checks: gapChecks,
        hints: ["The capacitor has to feed the load while the contact is open, so it goes in parallel with the load. How much charge is 30 mA for 10 ms?",
          "30 mA × 10 ms = 0.0003 C. The voltage may fall by 0.3 V, so C = Q ÷ V = 0.0003 ÷ 0.3 = 0.001 F, which is 1000 µF. Put it in the third column, from top to bottom."],
        solution: good(),
        after: "That's a big capacitor for a small gap. It shows why capacitors only cover short dips, and why longer ones need a battery.",
      },
      debug: {
        title: "Lights out", goal: "Someone added a capacitor to steady the supply. Now the load gets a short burst of power at switch-on, and then **nothing**. Fix it, and keep the protection against 10 ms gaps.",
        start: board(4, 4, [
          supply(3.3, "3.3 V"), w("0,1 0,0"), part("switch", "0,0 1,0", 0, { ...lock, closed: true, name: "Contact" }), w("1,0 2,0"), part("capacitor", "2,0 3,0", 1e-3), w("3,0 3,1"),
          part("lamp", "3,1 3,2", LOAD, { ...lock, name: "Load", rated: 0.099 }), w("3,2 3,3 0,3 0,2")], { time: slow }),
        kit: [{ type: "wire" }, { type: "capacitor", values: [1e-3] }],
        scope: { pads: [{ at: [3, 1], label: "Load" }], seconds: 0.5, volts: 3.3 }, checks: gapChecks,
        hints: ["Trace the path from the supply to the load. What does a full capacitor do to steady current?", "It's in series, so it blocks the load. Replace it with a wire, and put a capacitor from the top to the bottom instead, side by side with the load."],
        solution: board(4, 4, [supply(3.3, "3.3 V"), w("0,1 0,0"), part("switch", "0,0 1,0", 0, { ...lock, closed: true, name: "Contact" }), w("1,0 2,0"), wires("2,0 3,0"), w("3,0 3,1"),
          part("lamp", "3,1 3,2", LOAD, { ...lock, name: "Load", rated: 0.099 }), w("3,2 3,3 0,3 0,2"), wires("2,0 2,1"), part("capacitor", "2,1 2,2", 1e-3), wires("2,2 2,3")], { time: slow }),
        after: "Supply capacitors always go **across** the supply, from + to ground. In series they'd block it.",
      },
      recap: ["A capacitor stores charge: Q = C × V.", "It passes changes and blocks steady current.", "Put 100 nF right beside every chip's power pin."],
      book: [{ section: "2.23", title: "Capacitors" }, { section: "3.6", title: "Capacitors" }],
    },
    {
      id: "rc", title: "Making things wait", minutes: 13,
      board: "The ESP32 has to stay off until its supply is steady. One resistor and one capacitor make it wait. Its maker suggests 10 kΩ and 1 µF.",
      read: [
        { p: "Fill a capacitor through a resistor and it takes time. More resistance means a thinner stream. More capacitance means a bigger bucket. Multiply the two and you get a time:" },
        { formula: "τ = R × C", say: "τ is the Greek letter tau. With ohms and farads, the answer is in seconds." },
        { p: "This time is called the **time constant**. After one of them the capacitor is 63% full. After three it's at 95%, and after five you can call it full. It never fills at a steady rate: the fuller it gets, the slower it goes." },
        { demo: {
          label: "How fast does it fill?", tip: "Change R and C. The band shows where a pin reads HIGH.",
          controls: [{ kind: "slider", id: "r", label: "Resistor", min: 1000, max: 50000, step: 1000, start: 10000, show: fmt.ohms }, { kind: "choice", id: "c", label: "Capacitor", options: ["0.1 µF", "1 µF", "10 µF"], start: 1 }],
          plot: v => {
            const tau = v.r * [1e-7, 1e-6, 1e-5][v.c];
            return { title: "Voltage on the capacitor", x: { max: 0.1, label: "Time since power-on", ticks: [[0, "0"], [0.05, "50 ms"], [0.1, "100 ms"]] }, y: { max: 3.6, ticks: [[0, "0 V"], [3.3, "3.3 V"]] },
              bands: [{ from: 2.475, to: 3.6, label: "HIGH", tone: "mint" }], lines: [{ label: `τ = ${fmt.seconds(tau)}`, tone: "coral", pts: [...Array(101)].map((_, i) => [i / 1000, 3.3 * (1 - Math.exp(-i / 1000 / tau))]) }] };
          },
          readouts: (_s, _b, v) => [{ label: "Reads HIGH after", value: fmt.seconds(1.386 * v.r * [1e-7, 1e-6, 1e-5][v.c]) }],
        } },
        { p: "An input pin reads HIGH at about 2.5 V, which is three quarters of 3.3 V. The capacitor gets there after about **1.4 time constants**." },
        { h: "When the chip may start" },
        { p: "**EN** stands for enable. While it's LOW the ESP32 is off, and when it goes HIGH the chip starts. The resistor pulls it up, and the capacitor holds it down for a few milliseconds first. A button across the capacitor empties it at once, and that's your reset button." },
        { p: "The same trick calms down buttons. Their metal contacts **bounce** for a few milliseconds, so one press can look like five. A capacitor smooths that out, or your code can simply wait a moment." },
      ],
      predict: [
        { ask: "You swap the resistor for one twice as big. How long does charging take now?",
          options: ["Half as long", "The same", "Twice as long"], answer: 2, why: "τ = R × C. Double R and you double the time.",
          show: { label: "Resistor and capacitor", tip: "Choose a resistor, then turn Power off and on to replay from empty.", controls: [{ kind: "choice", id: "r", label: "Resistor", options: ["10 kΩ", "20 kΩ"], start: 0 }], make: v => rc([10000, 20000][v.r], 1e-6, false, true), scope: { pads: [{ at: [3, 1], label: "EN" }], seconds: 0.1, volts: 3.3 } } },
        { ask: "What's the time constant of 10 kΩ and 1 µF?",
          options: ["0.1 ms", "10 ms", "1 s"], answer: 1, why: "10,000 × 0.000001 = 0.01 s, or 10 ms. Shortcut: kilohms × microfarads = milliseconds.",
          show: { label: "10 kΩ and 1 µF", tip: "Turn Power off and on to replay from empty.", make: () => rc(10000, 1e-6, false, true), scope: { pads: [{ at: [3, 1], label: "EN" }], seconds: 0.06, volts: 3.3 } } },
      ],
      build: {
        title: "Wait for it", goal: "Hold EN LOW at power-on, then let it go HIGH **5 to 50 ms** later. Closing Power starts a fresh test with an empty capacitor.",
        start: board(4, 4, [supply(3.3, "3.3 V"), w("0,1 0,0"), part("switch", "0,0 1,0", 0, { ...lock, name: "Power" }), w("1,0 2,0"), w("2,3 0,3 0,2")], { gnd: [0, 3], pins: [{ id: "EN", at: [3, 1], kind: "digital" }], time: { ...slow, restartOnClose: "SW1" } }),
        kit: [{ type: "wire" }, { type: "resistor", values: [1000, 10000, 100000] }, { type: "capacitor", values: [1e-8, 1e-7, 1e-6, 1e-5] }],
        scope: { pads: [{ at: [3, 1], label: "EN" }], seconds: 0.1, volts: 3.3 }, checks: rcChecks,
        hints: ["It's a pull-up again, but with a capacitor where the button was.", "10 kΩ from the top to the middle pad, 1 µF from there to ground, and a wire to EN. That gives 10 ms × 1.4 = 14 ms."],
        solution: rc(10000, 1e-6),
        after: "This exact pair is on nearly every ESP32 board. Add a button across the capacitor and you've got reset.",
      },
      debug: {
        title: "Starts, then dies", goal: "This ESP32 starts for a moment at power-on, then switches off for good. The same two parts are there, so what's wrong?",
        start: rc(10000, 1e-6, true), kit: [{ type: "wire" }, { type: "resistor", values: [10000] }, { type: "capacitor", values: [1e-6] }],
        scope: { pads: [{ at: [3, 1], label: "EN" }], seconds: 0.1, volts: 3.3 }, checks: rcChecks,
        hints: ["Which part should hold EN up in the long run? Which one should only slow it down?", "They've swapped places. The capacitor passes the first jump, then blocks, and the resistor pulls EN down. Put the resistor on top and the capacitor below."],
        solution: rc(10000, 1e-6),
        after: "Same parts, opposite behaviour. With the capacitor on top you get a short pulse at power-on, which is sometimes useful, but not here.",
      },
      recap: ["τ = R × C. Kilohms × microfarads = milliseconds.", "63% full after one τ, practically full after five.", "10 kΩ and 1 µF on EN give the supply time to settle."],
      book: [{ section: "2.23", title: "Capacitors" }, { section: "10.1", title: "RC Relaxation Oscillators" }],
    },
    {
      id: "led", title: "Diodes and LEDs", minutes: 14,
      board: "Your gadget has a status light. It also has a few hidden one-way valves that stop current from flowing where it would do harm.",
      read: [
        { p: "A **diode** is a one-way valve. Current flows from its **anode** to its **cathode**, the way the arrow in its symbol points, and not back. On the real part, a stripe marks the cathode." },
        { p: "The valve isn't free. A diode needs a certain voltage before it opens, its **forward voltage**: about 0.7 V for an ordinary one and about 0.3 V for a **Schottky** diode. Below that, almost nothing flows. Just above it, the current shoots up." },
        { p: "An **LED** is a diode that gives light. A red one drops about 1.8 V, and blue and white ones about 3 V. A few milliamps make it clearly visible. Check the maker's limits for continuous current and reverse voltage. They vary by part." },
        { demo: {
          label: "A red LED and its resistor", tip: "Make the resistor smaller, but watch the current.",
          controls: [{ kind: "slider", id: "r", label: "Resistor", min: 50, max: 2000, step: 10, start: 1000, show: fmt.ohms }],
          make: v => ledLoop(v.r),
          bars: s => { const i = s.amps.get("LED1")!, vf = s.volts.get("2,1") ?? 0; return [{ label: "Current", value: i, max: 0.031, show: fmt.amps(i), tone: "coral" }, { label: "Dropped by the LED", value: vf, max: 3.3, show: fmt.volts(vf), tone: "yellow" }]; },
        } },
        { p: "Look at the yellow bar: the LED's voltage barely moves. So the LED can't limit its own current, and that's the resistor's job. The resistor gets whatever voltage is left over:" },
        { formula: "R = (Vsupply − VLED) ÷ I", say: "For a red LED at 5 mA on 3.3 V: (3.3 − 1.8) ÷ 0.005 = 300 Ω." },
        { p: "On a new LED, the long leg is the anode, the side that goes towards +." },
      ],
      predict: [
        { ask: "This LED allows up to 5 V in reverse. What happens if you connect it backwards on 3.3 V?",
          options: ["It burns out", "It stays dark, unharmed", "It lights, but dimmer"], answer: 1, why: "Only tiny leakage flows. Here 3.3 V is below this LED's reverse limit. Check that limit before trying this with another part.",
          show: { label: "A backwards LED", make: () => ledLoop(330, true), readouts: s => [{ label: "Current", value: fmt.amps(s.amps.get("LED1")!) }] } },
        { ask: "You connect a red LED straight to 3.3 V, with no resistor. What happens?",
          options: ["It's a bit brighter than usual", "It burns out", "Nothing"], answer: 1, why: "It would like to drop 1.8 V, but it's forced to take 3.3 V. The current shoots up until something gives.",
          show: { label: "An LED with no resistor", make: () => ledLoop(null) } },
      ],
      build: {
        title: "Status light", goal: "Drive a red LED from GPIO5 at **4 to 7 mA**. Tap the purple tag to switch the pin HIGH or LOW.",
        start: board(4, 4, [supply(3.3, "3.3 V"), w("0,2 0,3 3,3")], { gnd: [0, 3], pins: [{ id: "GPIO5", at: [2, 1], kind: "output", level: 1 }] }),
        kit: [{ type: "wire" }, { type: "led" }, { type: "resistor", values: [100, 330, 1000, 10000] }], checks: ledChecks,
        hints: ["Current leaves the pin, goes through the resistor and the LED, and ends at ground. What value leaves 5 mA?", "(3.3 − 1.8) ÷ 5 mA = 300 Ω, so take 330 Ω. The LED's arrow has to point down, towards ground. If it stays dark, flip it."],
        solution: ledPin(330),
        after: "The purple tag is an output: your code decides whether it's at 3.3 V or 0 V. The resistor could also go below the LED. In series, the order doesn't matter.",
      },
      debug: {
        title: "No light", goal: "GPIO5 is HIGH, but this LED stays dark. There are **two** faults. Aim for 4 to 7 mA.",
        start: ledPin(10000, true), kit: [{ type: "wire" }, { type: "led" }, { type: "resistor", values: [100, 330, 1000, 10000] }], checks: ledChecks,
        hints: ["Fix one and it still looks dark. Which way does the LED point? And how much current does 10 kΩ let through?", "Flip the LED, then change the resistor to 330 Ω. With 10 kΩ it gets only about 0.2 mA."],
        solution: ledPin(330),
        after: "Two faults that hide each other are the nastiest kind. That's why you measure after every single change.",
      },
      recap: ["A diode lets current through one way, for a price of 0.3 to 0.7 V.", "An LED always needs something to limit its current.", "R = (supply − LED voltage) ÷ current."],
      book: [{ section: "4.2", title: "Diodes" }, { section: "5.3", title: "Light-Emitting Diodes" }],
    },
    {
      id: "npn", title: "A transistor is a switch", minutes: 15,
      board: "An ESP32 pin can safely give about 20 mA. A buzzer or motor wants far more. This lesson's part lets the weak pin control a strong current.",
      read: [
        { p: "A **transistor** has three legs. A small current into one of them, the **base**, opens the way for a much larger current from the **collector** to the **emitter**. No moving parts, and it can switch millions of times a second." },
        { p: "This kind is called **NPN**, after the layers inside. Its **gain** is around 100, so 1 mA into the base allows up to 100 mA through the collector." },
        { demo: {
          label: "A pin switching a 5 V lamp", tip: "Tap the purple tag. Then try different base resistors.",
          controls: [{ kind: "choice", id: "r", label: "Base resistor", options: ["1 kΩ", "10 kΩ", "100 kΩ"], start: 0 }],
          make: v => npn([1000, 10000, 100000][v.r], 0),
          bars: s => [{ label: "Into the base", value: Math.abs(s.amps.get("R1")!), max: 0.06, show: fmt.amps(s.amps.get("R1")!), tone: "blue" }, { label: "Through the lamp", value: Math.abs(s.amps.get("LA1")!), max: 0.062, show: fmt.amps(s.amps.get("LA1")!), tone: "coral" }],
        } },
        { p: "With 10 kΩ, the base gets 0.26 mA. That allows 26 mA, but the lamp wants 60 mA, so it's dim. As a switch you want the transistor **fully open**, which engineers call **saturated**. Give the base several times more than it strictly needs, and the lamp gets everything." },
        { p: "From base to emitter it's a diode, so it drops about 0.7 V, and it needs a resistor for the same reason an LED does:" },
        { formula: "Rbase = (3.3 − 0.7) ÷ Ibase", say: "For 2.6 mA into the base: 2.6 V ÷ 2.6 mA = 1 kΩ." },
        { p: "Two habits to keep. For an NPN, put the load **between + and the collector**, with the emitter on ground. And look up the leg order in the part's **datasheet**, the document its maker publishes about it, because it differs from one type to the next." },
      ],
      predict: [
        { ask: "GPIO5 is LOW. What does the lamp do?", options: ["Lights", "Stays dark", "Lights dimly"], answer: 1, why: "No base current, no collector current. The switch is open, even though 5 V is waiting above it.",
          show: { label: "The pin is LOW", tip: "Tap the purple tag to make it HIGH.", make: () => npn(1000, 0) } },
        { ask: "GPIO5 is HIGH, but the base resistor is 100 kΩ. The lamp needs 60 mA. What do you see?", options: ["Full brightness", "Next to nothing", "The transistor burns out"], answer: 1, why: "2.6 V ÷ 100 kΩ = 0.026 mA into the base. Times 100, that's 2.6 mA for a lamp that wants 60.",
          show: { label: "A 100 kΩ base resistor", make: () => npn(100000, 1), readouts: s => [{ label: "Through the lamp", value: fmt.amps(s.amps.get("LA1")!) }] } },
      ],
      build: {
        title: "Weak pin, strong lamp", goal: "Let GPIO5 switch a **60 mA** lamp that runs on **5 V**. The pin itself should give less than 5 mA. Tap the purple tag to test.",
        start: board(4, 4, [supply(5, "5 V"), w("0,1 0,0 3,0"), part("lamp", "3,0 3,1", 83, LAMP5), w("3,3 0,3 0,2")], { gnd: [0, 3], pins: [{ id: "GPIO5", at: [2, 2], kind: "output", level: 0 }] }),
        kit: [{ type: "wire" }, { type: "npn" }, { type: "resistor", values: [100, 1000, 10000, 100000] }], checks: npnChecks,
        hints: ["The transistor sits between the lamp and ground, with C at the top. What goes between the pin and B?", "Put the NPN in the two slots under the lamp. Then a 1 kΩ resistor from GPIO5 to its middle leg. 10 kΩ is too much, and 100 Ω draws 20 mA from the pin."],
        solution: npn(1000, 0),
        after: "2.5 mA from the pin controls 60 mA at a voltage the ESP32 could never survive on a pin.",
      },
      debug: {
        title: "Barely glowing", goal: "The base resistor is right, but the lamp stays practically dark when GPIO5 is HIGH. What's wrong with this one?",
        start: npn(1000, 1, true), kit: [{ type: "wire" }, { type: "npn" }, { type: "resistor", values: [1000] }], checks: npnChecks,
        hints: ["Read the letters on the transistor's legs. Which one should be on ground?", "It's upside down: E is at the lamp and C is on ground. Select it and tap Flip."],
        solution: npn(1000, 0),
        after: "A backwards transistor still works a little, with a gain of about 1. That makes it harder to spot than a dead one.",
      },
      recap: ["A small base current controls a large collector current.", "As a switch, give the base much more than it needs.", "Load above, emitter on ground."],
      book: [{ section: "4.3", title: "Transistors" }],
    },
    {
      id: "mosfet", title: "MOSFETs, buzzers and kickback", minutes: 16,
      board: "This lesson ends with the real buzzer driver for your gadget. The same circuit works for small motors and relays.",
      read: [
        { p: "A **MOSFET** is a transistor controlled by **voltage** instead of current. Its legs are the **gate**, the **drain** and the **source**. In this circuit the source is grounded and 3.3 V on the gate turns our N-type device on. The gate itself draws practically nothing, so it needs no base resistor." },
        { figure: "symbols2" },
        { p: "An **N-type** goes below the load, like the NPN did. A **P-type** goes above the load and works upside down: pull its gate LOW to switch it on. You'll use one for the battery." },
        { p: "Two things to check when you buy one. Choose a **logic-level** part whose datasheet specifies low on-resistance at a gate-to-source voltage your pin can supply. The threshold only tells you when it starts conducting. While the ESP32 starts, the pin may float, so add a 10 kΩ or 100 kΩ resistor from gate to ground. Otherwise the buzzer may shriek at every start." },
        { h: "The kick at switch-off" },
        { p: "Inside a magnetic buzzer, brushed motor or relay is a **coil** of wire. Current through a coil has a kind of momentum: the coil fights every change. Cut the current suddenly and it keeps pushing, driving the voltage up until something breaks." },
        { demo: {
          label: "Switching a buzzer off", tip: "Compare the spike with and without the diode.",
          controls: [{ kind: "choice", id: "d", label: "Diode across the buzzer", options: ["None", "Fitted"], start: 0 }],
          make: v => buzzer(v.d ? "right" : "none", 1),
          bars: (_s, _b, v) => { const k = seen(), x = v.d ? k.with : k.without; return [{ label: "Peak voltage at switch-off", value: x, max: k.without, show: `${Math.round(x)} V`, tone: "coral" }]; },
        } },
        { p: "The fix costs a cent: a diode across the coil, pointing **from the switch back up to +**. Normally it blocks and does nothing. When the coil kicks, the diode gives its current a safe loop to run down in. It's called a **flyback diode**." },
      ],
      predict: [
        { ask: "How much current does the MOSFET's gate take from the pin while the lamp is on?", options: ["Practically none", "About a hundredth of the lamp's", "The same as the lamp"], answer: 0, why: "The gate is insulated from the rest. It only takes a tiny gulp when it switches, like filling a very small capacitor.",
          show: { label: "A MOSFET switching a lamp", tip: "Tap the purple tag.", make: () => board(4, 4, [supply(5, "5 V"), wires("0,1 0,0 3,0"), part("lamp", "3,0 3,1", 83, { rated: 0.3 }), part("nmos", "3,1 3,3"), wires("2,2 3,2", { id: "Gate" }), wires("3,3 0,3 0,2")], { gnd: [0, 3], pins: [{ id: "GPIO5", at: [2, 2], kind: "output", level: 1 }] }), readouts: s => [{ label: "Through the lamp", value: fmt.amps(s.amps.get("LA1")!) }, { label: "Into the gate", value: fmt.amps(s.amps.get("Gate")!) }] } },
        { ask: "This buzzer has no diode, and GPIO5 goes LOW. How high does the voltage at the MOSFET's drain jump?", options: ["It drops to 0 V", "To 5 V", "Far above 5 V"], answer: 2, why: "The coil keeps pushing current into a switch that just closed the door. In this simulation it reaches hundreds of volts for a moment. Many small MOSFETs are only made for 20 to 60 V.",
          show: { label: "A buzzer with no diode", make: () => buzzer("none", 1), readouts: () => [{ label: "Peak at switch-off", value: `${Math.round(seen().without)} V` }] } },
      ],
      build: {
        title: "Buzzer driver", goal: "Let GPIO5 switch the **5 V buzzer**, and protect the MOSFET from the coil's kick.",
        start: board(4, 4, [supply(5, "5 V"), w("0,1 0,0 3,0"), part("coil", "3,0 3,1", 40, lock), w("3,3 0,3 0,2")], { gnd: [0, 3], pins: [{ id: "GPIO5", at: [2, 2], kind: "output", level: 0 }], time: { dt: 1e-4, speed: 0.05 } }),
        kit: [{ type: "wire" }, { type: "nmos" }, { type: "diode" }], checks: buzzerChecks,
        hints: ["The MOSFET goes under the buzzer with D at the top, and GPIO5 goes to G. Then the diode: which two pads does it need to bridge?", "Put the diode in the third column's top slot, with its arrow pointing up. Join its lower end to the pad under the buzzer. If you see a short circuit, flip it."],
        solution: buzzer("right", 0),
        after: "This is the driver circuit for your gadget's buzzer. On the final board you'll power a 3.3 V buzzer from 3V3, drive it from GPIO21, and add the 100 kΩ resistor from gate to ground so it stays quiet while the ESP32 starts.",
      },
      debug: {
        title: "Dies when it beeps", goal: "Everything is fine until GPIO5 goes HIGH. Then the supply collapses. Tap the tag to see it, then find the fault.",
        start: buzzer("wrong", 0), kit: [{ type: "wire" }, { type: "nmos" }, { type: "diode" }], checks: buzzerChecks,
        hints: ["When the MOSFET opens, is there a way from 5 V to ground that skips the buzzer?", "The diode points down, so with the MOSFET open the current goes straight through both. Flip the diode so it points up to 5 V."],
        solution: buzzer("right", 0),
        after: "A flyback diode always looks backwards. If it seems to point the “right” way, it's a short circuit waiting to happen.",
      },
      recap: ["A MOSFET is switched by voltage, and its gate draws practically no current.", "Coils push back when you switch them off.", "Always give a coil a flyback diode, pointing back to +."],
      book: [{ section: "2.24", title: "Inductors" }, { section: "4.3", title: "Transistors" }, { section: "16.11", title: "Audible-Signal Devices" }],
    },
  ],
};
