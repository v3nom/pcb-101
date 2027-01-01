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
      board: "When the ESP32 turns its radio on, it suddenly asks for several times more current. Tiny capacitors parked right next to it cover that sudden gulp until the power supply catches up.",
      read: [
        { p: "A **capacitor** is like a tiny water tank — or a stretchy balloon inside a pipe. Inside, it is just two metal plates with a thin blocking gap between them." },
        { p: "Charge cannot jump across the gap, so instead it piles up on the plates: extra electrons crowd onto one plate while electrons leave the other. Connect a battery and the tank fills until its voltage matches the battery. Unplug both sides, and an ideal capacitor holds onto that stored charge." },
        { demo: charging },
        { p: "Watch the demo carefully. The two resistors divide 3.3 V down to 3.0 V. As the capacitor fills toward 3.0 V, the flow into it slows down to zero. Open the switch, and the stored charge empties back out through the 10 kΩ resistor." },
        { p: "That shows a capacitor's main trick: once it is full, it **blocks steady current**, and only lets **changes** pass through." },
        { p: "How much charge a tank can hold is its **capacitance**, measured in **farads (F)**. One farad holds 1 coulomb for each volt. That is huge — like a giant swimming pool — so real parts use tiny slices of a farad: microfarads (µF), **nanofarads (nF)** (a thousand times smaller), and **picofarads (pF)** (a thousand times smaller again)." },
        { formula: "Q = C × V", say: "Q is stored charge in coulombs, C is capacitance in farads, and V is voltage." },
        { h: "What it does on your board" },
        { p: "Chips don't drink current smoothly. They take sudden gulps that last just a few billionths of a second — way too fast for a regulator sitting a few centimetres away to keep up." },
        { p: "Think of keeping a water bottle right on your desk so you don't have to run to the kitchen sink for every quick sip. A **decoupling capacitor** (usually 100 nF) sits right next to each chip's power pin to cover those quick gulps, while a bigger tank (10 µF or more) handles slower dips for the whole board." },
        { warn: "Big can-shaped capacitors (called electrolytics) have a **+** and **−** side. Wire one backwards and it gets hot and can pop! The tiny tan ceramic ones you'll mostly use work either way round." },
      ],
      predict: [
        { ask: "A capacitor is in line with a lamp. You switch on and wait a few seconds. What does the lamp do?",
          options: ["It stays lit", "It flashes, then goes dark", "It never lights"], answer: 1,
          why: "Water only flows while the empty tank is filling. Once the capacitor is full, it blocks steady flow and the lamp goes out.",
          show: { label: "A capacitor in series with a lamp", tip: "Tap the switch and watch the lamp.", make: () => board(4, 4, [supply(3, "3 V"), wires("0,1 0,0"), part("switch", "0,0 1,0"), part("capacitor", "1,0 2,0", 4.7e-3), wires("2,0 3,0 3,1"), part("lamp", "3,1 3,2", 100), wires("3,2 3,3 0,3 0,2")], { time: { dt: 2e-3, speed: 1 } }),
            readouts: s => [{ label: "Current", value: fmt.amps(s.amps.get("LA1")!) }] } },
        { ask: "Two equal capacitors sit side by side, in parallel. Together they act like one capacitor that is…",
          options: ["Half as big", "The same size", "Twice as big"], answer: 2,
          why: "Setting two buckets side by side doubles how much water you can store at the same level. Capacitors add in parallel — the exact opposite of resistors, which add in series.",
          show: { label: "Two capacitors in parallel", make: () => board(4, 4, [supply(3.3, "3.3 V"), wires("0,1 0,0 1,0"), part("resistor", "1,0 2,0", 1000), wires("2,0 3,0 3,1"), wires("2,0 2,1"), part("capacitor", "2,1 2,2", 4.7e-4), part("capacitor", "3,1 3,2", 4.7e-4), wires("2,2 2,3"), wires("3,2 3,3 0,3 0,2")], { gnd: [0, 3], time: { dt: 2e-3, speed: 1 } }), scope: { pads: [{ at: [2, 1], label: "Both" }], seconds: 6, volts: 3.3 } } },
      ],
      build: {
        title: "Ride through the gap", goal: "A loose contact cuts the supply for **10 ms** at a time. The load needs 30 mA. Keep it above **3.0 V** through each gap. Tap the contact to try it.",
        start: gap([]), kit: [{ type: "wire" }, { type: "capacitor", values: [1e-6, 1e-5, 1e-4, 1e-3] }],
        scope: { pads: [{ at: [3, 1], label: "Load" }], seconds: 0.2, volts: 3.3 }, checks: gapChecks,
        hints: ["The capacitor has to feed the load while the contact is open, so it goes in parallel with the load. How much charge is 30 mA for 10 ms?",
          "30 mA × 10 ms = 0.0003 C. The voltage may fall by 0.3 V, so C = Q ÷ V = 0.0003 ÷ 0.3 = 0.001 F, which is 1000 µF. Put it in the third column, from top to bottom."],
        solution: good(),
        after: "It took a big 1000 µF capacitor just to cover a 10 ms blink! That is why capacitors cover quick dips and gulps, while batteries handle minutes and hours.",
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
        after: "Power capacitors always sit **across** the supply — from + down to ground, like a backup water tank next to the pipe. Put one in series and it blocks the pipe shut.",
      },
      recap: ["A capacitor acts like a tiny charge tank: Q = C × V.", "It lets sudden changes through, but blocks steady current once full.", "Put a 100 nF decoupling capacitor right next to every chip's power pin."],
      book: [{ section: "2.23", title: "Capacitors" }, { section: "3.6", title: "Capacitors" }],
    },
    {
      id: "rc", title: "Making things wait", minutes: 13,
      board: "The ESP32 shouldn't wake up until its 3.3 V supply is completely steady. One resistor and one capacitor build a tiny timer that makes it wait (10 kΩ and 1 µF is the usual pair).",
      read: [
        { p: "Picture filling a bucket through a garden hose. Pinch the hose tighter (more resistance) and the stream gets thinner. Grab a bigger bucket (more capacitance) and it takes longer to fill. Multiply the two together and you get a built-in delay:" },
        { formula: "τ = R × C", say: "τ is the Greek letter tau. With ohms and farads, the answer is in seconds. Shortcut: kilohms × microfarads = milliseconds." },
        { p: "That number is called the **time constant**. Notice the curve isn't a straight line: as the capacitor fills up, its voltage gets closer to the battery's, so there is less push left to move charge in. It starts fast, then slows to a crawl." },
        { p: "Here is an easy pattern to remember: after **1 time constant**, it is **63%** full. After **3**, it hits **95%**. After **5**, it is almost completely full." },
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
        { p: "A digital input switches to HIGH around 2.5 V — about three-quarters of 3.3 V — and a charging capacitor crosses that line after about **1.4 time constants**." },
        { h: "When the chip may start" },
        { p: "On the ESP32, **EN** stands for enable — think of it as the chip's on/off switch. While EN is LOW, the chip stays off; once EN reaches HIGH, it wakes up and runs." },
        { p: "Put a resistor from 3.3 V to EN and a capacitor from EN to ground. When power turns on, the empty capacitor briefly holds EN near 0 V while the resistor slowly fills it up. After a few milliseconds — once power is rock-steady — EN crosses HIGH and the chip starts cleanly. Wire a button across the capacitor to empty it right away to 0 V, and you have a reset button!" },
        { p: "The same trick also calms jumpy buttons. When you press a real button, its metal contacts physically **bounce** for a few milliseconds, making one press look like five fast clicks. A small capacitor smooths out those bounces (or your code can simply wait a moment before checking again)." },
      ],
      predict: [
        { ask: "You swap the resistor for one twice as big. How long does charging take now?",
          options: ["Half as long", "The same", "Twice as long"], answer: 2, why: "A hose twice as narrow fills the same bucket half as fast, so it takes twice as long. By τ = R × C, double R means double the time.",
          show: { label: "Resistor and capacitor", tip: "Choose a resistor, then turn Power off and on to replay from empty.", controls: [{ kind: "choice", id: "r", label: "Resistor", options: ["10 kΩ", "20 kΩ"], start: 0 }], make: v => rc([10000, 20000][v.r], 1e-6, false, true), scope: { pads: [{ at: [3, 1], label: "EN" }], seconds: 0.1, volts: 3.3 } } },
        { ask: "What's the time constant of 10 kΩ and 1 µF?",
          options: ["0.1 ms", "10 ms", "1 s"], answer: 1, why: "Use the shortcut: kilohms × microfarads = milliseconds, so 10 × 1 = 10 ms (0.01 s).",
          show: { label: "10 kΩ and 1 µF", tip: "Turn Power off and on to replay from empty.", make: () => rc(10000, 1e-6, false, true), scope: { pads: [{ at: [3, 1], label: "EN" }], seconds: 0.06, volts: 3.3 } } },
      ],
      build: {
        title: "Wait for it", goal: "Hold EN LOW at power-on, then let it go HIGH **5 to 50 ms** later. Closing Power starts a fresh test with an empty capacitor.",
        start: board(4, 4, [supply(3.3, "3.3 V"), w("0,1 0,0"), part("switch", "0,0 1,0", 0, { ...lock, name: "Power" }), w("1,0 2,0"), w("2,3 0,3 0,2")], { gnd: [0, 3], pins: [{ id: "EN", at: [3, 1], kind: "digital" }], time: { ...slow, restartOnClose: "SW1" } }),
        kit: [{ type: "wire" }, { type: "resistor", values: [1000, 10000, 100000] }, { type: "capacitor", values: [1e-8, 1e-7, 1e-6, 1e-5] }],
        scope: { pads: [{ at: [3, 1], label: "EN" }], seconds: 0.1, volts: 3.3 }, checks: rcChecks,
        hints: ["It's a pull-up again, but with a capacitor where the button was.", "10 kΩ from the top to the middle pad, 1 µF from there to ground, and a wire to EN. That gives 10 ms × 1.4 = 14 ms."],
        solution: rc(10000, 1e-6),
        after: "You'll see this exact 10 kΩ + 1 µF pair on almost every ESP32 board in the world. Put a button across the capacitor and you get a reset button.",
      },
      debug: {
        title: "Starts, then dies", goal: "This ESP32 starts for a moment at power-on, then switches off for good. The same two parts are there, so what's wrong?",
        start: rc(10000, 1e-6, true), kit: [{ type: "wire" }, { type: "resistor", values: [10000] }, { type: "capacitor", values: [1e-6] }],
        scope: { pads: [{ at: [3, 1], label: "EN" }], seconds: 0.1, volts: 3.3 }, checks: rcChecks,
        hints: ["Which part should hold EN up in the long run? Which one should only slow it down?", "They've swapped places. The capacitor passes the first jump, then blocks, and the resistor pulls EN down. Put the resistor on top and the capacitor below."],
        solution: rc(10000, 1e-6),
        after: "Same two parts, flipped upside down, opposite result! With the capacitor on top, it lets the first jump to 3.3 V pass through, then fills up and blocks — letting the bottom resistor pull EN right back to 0 V.",
      },
      recap: ["τ = R × C. Shortcut: kilohms × microfarads = milliseconds.", "63% full after 1 τ, HIGH around 1.4 τ, almost full after 5 τ.", "10 kΩ up and 1 µF down on EN gives the supply time to settle before the chip starts."],
      book: [{ section: "2.23", title: "Capacitors" }, { section: "10.1", title: "RC Relaxation Oscillators" }],
    },
    {
      id: "led", title: "Diodes and LEDs", minutes: 14,
      board: "Your gadget has a glowing status light. It also uses hidden one-way valves to stop current from sneaking backward and hurting parts.",
      read: [
        { p: "A **diode** is a one-way flap for electricity. Current can go forward from its **anode** (+) to its **cathode** (−) — the exact way the arrow in its symbol points — and gets blocked going backward. On a real diode, a printed stripe marks the cathode end." },
        { p: "Think of a one-way door with a stiff spring on it: you have to push past a minimum voltage before the door swings open. That cost is its **forward voltage**. An ordinary diode needs about 0.7 V, while a low-loss **Schottky** diode only needs about 0.3 V. Below that voltage, almost nothing gets through; past it, the door swings wide open." },
        { p: "An **LED** (light-emitting diode) is simply a diode that glows when current flows through it. A red LED needs about 1.8 V, while blue and white ones need about 3 V, and just a few milliamps makes it bright. Always check the maker's limits for max current and backward voltage, since every part is a bit different." },
        { demo: {
          label: "A red LED and its resistor", tip: "Make the resistor smaller, but watch the current.",
          controls: [{ kind: "slider", id: "r", label: "Resistor", min: 50, max: 2000, step: 10, start: 1000, show: fmt.ohms }],
          make: v => ledLoop(v.r),
          bars: s => { const i = s.amps.get("LED1")!, vf = s.volts.get("2,1") ?? 0; return [{ label: "Current", value: i, max: 0.031, show: fmt.amps(i), tone: "coral" }, { label: "Dropped by the LED", value: vf, max: 3.3, show: fmt.volts(vf), tone: "yellow" }]; },
        } },
        { p: "Watch the yellow bar as you move the slider: the LED's voltage barely moves! Once its door opens around 1.8 V, an LED hardly slows current down at all — like a wide open doorway with no one checking tickets. Without a resistor in line to hold the crowd back, current shoots up and burns the LED out." },
        { p: "To pick that resistor, take the LED's voltage away from your supply to see how many volts are left over for the resistor, then use Ohm's law:" },
        { formula: "R = (Vsupply − VLED) ÷ I", say: "Example: red LED at 5 mA from 3.3 V gives (3.3 − 1.8) ÷ 0.005 = 300 Ω." },
        { p: "Tip for real parts: on a brand-new LED with wire legs, the **longer leg** is the anode (the + side)." },
      ],
      predict: [
        { ask: "This LED allows up to 5 V in reverse. What happens if you connect it backwards on 3.3 V?",
          options: ["It burns out", "It stays dark, unharmed", "It lights, but dimmer"], answer: 1, why: "It's a one-way door! Wired backwards, it simply blocks the flow and stays dark (as long as 3.3 V stays below the LED's backward voltage limit).",
          show: { label: "A backwards LED", make: () => ledLoop(330, true), readouts: s => [{ label: "Current", value: fmt.amps(s.amps.get("LED1")!) }] } },
        { ask: "You connect a red LED straight to 3.3 V, with no resistor. What happens?",
          options: ["It's a bit brighter than usual", "It burns out", "Nothing"], answer: 1, why: "The LED opens wide around 1.8 V, and with no resistor to soak up the extra 1.5 V, a huge rush of current pours through until the LED burns out.",
          show: { label: "An LED with no resistor", make: () => ledLoop(null) } },
      ],
      build: {
        title: "Status light", goal: "Drive a red LED from GPIO5 at **4 to 7 mA**. Tap the purple tag to switch the pin HIGH or LOW.",
        start: board(4, 4, [supply(3.3, "3.3 V"), w("0,2 0,3 3,3")], { gnd: [0, 3], pins: [{ id: "GPIO5", at: [2, 1], kind: "output", level: 1 }] }),
        kit: [{ type: "wire" }, { type: "led" }, { type: "resistor", values: [100, 330, 1000, 10000] }], checks: ledChecks,
        hints: ["Current leaves the pin, goes through the resistor and the LED, and ends at ground. What value leaves 5 mA?", "(3.3 − 1.8) ÷ 5 mA = 300 Ω, so take 330 Ω. The LED's arrow has to point down, towards ground. If it stays dark, flip it."],
        solution: ledPin(330),
        after: "The purple tag is an output pin, meaning your code chooses whether it sits at 3.3 V or 0 V. And because the resistor and LED are in series, putting the resistor above or below the LED works the exact same way.",
      },
      debug: {
        title: "No light", goal: "GPIO5 is HIGH, but this LED stays dark. There are **two** faults. Aim for 4 to 7 mA.",
        start: ledPin(10000, true), kit: [{ type: "wire" }, { type: "led" }, { type: "resistor", values: [100, 330, 1000, 10000] }], checks: ledChecks,
        hints: ["Fix one and it still looks dark. Which way does the LED point? And how much current does 10 kΩ let through?", "Flip the LED, then change the resistor to 330 Ω. With 10 kΩ it gets only about 0.2 mA."],
        solution: ledPin(330),
        after: "Two bugs hiding behind each other are the hardest kind, because fixing only one still leaves the LED dark! Checking with a meter after each small change keeps you from going in circles.",
      },
      recap: ["A diode is a one-way valve with a voltage cost (0.3 V for Schottky, 0.7 V ordinary, 1.8–3 V for LEDs).", "An LED cannot limit its own current — always pair it with a resistor.", "Pick the resistor with R = (Vsupply − VLED) ÷ I."],
      book: [{ section: "4.2", title: "Diodes" }, { section: "5.3", title: "Light-Emitting Diodes" }],
    },
    {
      id: "npn", title: "A transistor is a switch", minutes: 15,
      board: "An ESP32 pin is weak — it can safely give only about 20 mA. Buzzers and motors want far more. This lesson's part lets a tiny signal from the pin switch a much bigger current.",
      read: [
        { p: "Think of a **transistor** as a power-assisted water valve with three pipes. Gently turning a tiny control tap — the **base** — opens a giant main pipe flowing from the **collector** down to the **emitter**. There are no moving parts, so it can flip on and off millions of times a second." },
        { p: "This classic type is called an **NPN** transistor (named after the layers inside). Its **gain** is usually around 100, meaning 1 mA going into the base opens the main pipe wide enough for up to 100 mA to flow from collector to emitter." },
        { demo: {
          label: "A pin switching a 5 V lamp", tip: "Tap the purple tag. Then try different base resistors.",
          controls: [{ kind: "choice", id: "r", label: "Base resistor", options: ["1 kΩ", "10 kΩ", "100 kΩ"], start: 0 }],
          make: v => npn([1000, 10000, 100000][v.r], 0),
          bars: s => [{ label: "Into the base", value: Math.abs(s.amps.get("R1")!), max: 0.06, show: fmt.amps(s.amps.get("R1")!), tone: "blue" }, { label: "Through the lamp", value: Math.abs(s.amps.get("LA1")!), max: 0.062, show: fmt.amps(s.amps.get("LA1")!), tone: "coral" }],
        } },
        { p: "Look at what happens with a 10 kΩ base resistor: the base only gets 0.26 mA, which opens the valve for 26 mA. Since the lamp wants 60 mA, the valve is only half open and the lamp looks dim." },
        { p: "When using a transistor as an on/off switch, you want the valve **opened all the way** — engineers call this **saturated**. Give the base several times more current than the bare minimum, and the lamp gets full power." },
        { p: "Inside the transistor, the path from base to emitter acts just like a diode: it drops about 0.7 V and cannot limit its own current, so the base needs a series resistor worked out just like an LED's:" },
        { formula: "Rbase = (3.3 − 0.7) ÷ Ibase", say: "Example: for 2.6 mA into the base from a 3.3 V pin, 2.6 V ÷ 2.6 mA = 1 kΩ." },
        { p: "Two good habits to keep: with an NPN, put the load **above the collector** (towards +) and tie the emitter straight to ground. And always check the leg order in the part's **datasheet** — the manual from its maker — because different transistor models put B, C, and E in different orders." },
      ],
      predict: [
        { ask: "GPIO5 is LOW. What does the lamp do?", options: ["Lights", "Stays dark", "Lights dimly"], answer: 1, why: "Zero flow into the base tap means the main valve stays shut tight. Even with 5 V waiting above the lamp, nothing moves.",
          show: { label: "The pin is LOW", tip: "Tap the purple tag to make it HIGH.", make: () => npn(1000, 0) } },
        { ask: "GPIO5 is HIGH, but the base resistor is 100 kΩ. The lamp needs 60 mA. What do you see?", options: ["Full brightness", "Next to nothing", "The transistor burns out"], answer: 1, why: "Only 2.6 V ÷ 100 kΩ = 0.026 mA trickles into the base. Times 100, the valve barely cracks open to 2.6 mA — way too little for a 60 mA lamp.",
          show: { label: "A 100 kΩ base resistor", make: () => npn(100000, 1), readouts: s => [{ label: "Through the lamp", value: fmt.amps(s.amps.get("LA1")!) }] } },
      ],
      build: {
        title: "Weak pin, strong lamp", goal: "Let GPIO5 switch a **60 mA** lamp that runs on **5 V**. The pin itself should give less than 5 mA. Tap the purple tag to test.",
        start: board(4, 4, [supply(5, "5 V"), w("0,1 0,0 3,0"), part("lamp", "3,0 3,1", 83, LAMP5), w("3,3 0,3 0,2")], { gnd: [0, 3], pins: [{ id: "GPIO5", at: [2, 2], kind: "output", level: 0 }] }),
        kit: [{ type: "wire" }, { type: "npn" }, { type: "resistor", values: [100, 1000, 10000, 100000] }], checks: npnChecks,
        hints: ["The transistor sits between the lamp and ground, with C at the top. What goes between the pin and B?", "Put the NPN in the two slots under the lamp. Then a 1 kΩ resistor from GPIO5 to its middle leg. 10 kΩ is too much, and 100 Ω draws 20 mA from the pin."],
        solution: npn(1000, 0),
        after: "Just 2.5 mA from a gentle 3.3 V pin is now switching 60 mA at 5 V — a voltage that would have fried the ESP32 pin on its own!",
      },
      debug: {
        title: "Barely glowing", goal: "The base resistor is right, but the lamp stays practically dark when GPIO5 is HIGH. What's wrong with this one?",
        start: npn(1000, 1, true), kit: [{ type: "wire" }, { type: "npn" }, { type: "resistor", values: [1000] }], checks: npnChecks,
        hints: ["Read the letters on the transistor's legs. Which one should be on ground?", "It's upside down: E is at the lamp and C is on ground. Select it and tap Flip."],
        solution: npn(1000, 0),
        after: "A backwards transistor doesn't fully die — it just loses almost all its gain (dropping from ~100 down to ~1), which makes it much sneakier to spot than a dead part.",
      },
      recap: ["A tiny base current opens a much larger collector-to-emitter current.", "When switching, push plenty of base current so the valve opens all the way.", "For an NPN: load above the collector, emitter on ground."],
      book: [{ section: "4.3", title: "Transistors" }],
    },
    {
      id: "mosfet", title: "MOSFETs, buzzers and kickback", minutes: 16,
      board: "By the end of this lesson you'll have built the exact buzzer driver for your gadget. The same setup works for small motors and relays too.",
      read: [
        { p: "A **MOSFET** is a modern kind of transistor switched by **voltage** instead of current. Picture a keycard door: you don't push a heavy handle, you just hold voltage at the reader and the door slides open. Its three legs are the **gate** (the reader), the **drain**, and the **source**." },
        { p: "In our circuit, the source sits on ground. Put 3.3 V on the gate and the switch closes, letting big current flow from drain to source. Because the gate is walled off from the rest of the part, it takes almost **zero steady current** — so it doesn't need a base resistor like an NPN did." },
        { figure: "symbols2" },
        { p: "MOSFETs come in two opposite types. An **N-type** sits below the load (just like an NPN) and turns on when its gate goes HIGH. A **P-type** sits above the load and works upside down: pull its gate LOW to turn it on. You'll use a P-type soon for battery switching." },
        { p: "Two real-life tips when buying a MOSFET. First, pick a **logic-level** part whose datasheet promises very low on-resistance at 3.3 V (the “threshold” number only tells you where it barely starts to turn on). Second, add a 10 kΩ or 100 kΩ pull-down resistor from gate to ground. While the ESP32 starts up, its pin floats briefly — without that pull-down, stray static could hold the gate HIGH and make the buzzer beep loudly every time you turn it on!" },
        { h: "The kick at switch-off" },
        { p: "Inside a magnetic buzzer, motor, or relay is a **coil** of wire. Flowing current builds a magnetic field around a coil, giving the current heavy forward push — just like fast-moving water rushing down a long pipe." },
        { p: "If you slam a valve shut on fast-moving water, you hear the pipes bang (“water hammer”) as the pressure shoots up. Cutting current to a coil suddenly does the exact same thing: the coil keeps shoving current into the shut switch, pushing the voltage to hundreds of volts until something breaks!" },
        { demo: {
          label: "Switching a buzzer off", tip: "Compare the spike with and without the diode.",
          controls: [{ kind: "choice", id: "d", label: "Diode across the buzzer", options: ["None", "Fitted"], start: 0 }],
          make: v => buzzer(v.d ? "right" : "none", 1),
          bars: (_s, _b, v) => { const k = seen(), x = v.d ? k.with : k.without; return [{ label: "Peak voltage at switch-off", value: x, max: k.without, show: `${Math.round(x)} V`, tone: "coral" }]; },
        } },
        { p: "The fix costs a penny: put a diode across the coil, pointing **up from the switch back to +**. While the buzzer runs normally, this one-way flap points the wrong way and stays shut. The moment you switch off and the coil kicks, the flap swings open and gives the rushing current a safe loop to slow down in. That helper is called a **flyback diode**." },
      ],
      predict: [
        { ask: "How much current does the MOSFET's gate take from the pin while the lamp is on?", options: ["Practically none", "About a hundredth of the lamp's", "The same as the lamp"], answer: 0, why: "The gate is walled off like a tiny capacitor plate. It takes a tiny quick sip while switching, then almost zero steady current to stay on.",
          show: { label: "A MOSFET switching a lamp", tip: "Tap the purple tag.", make: () => board(4, 4, [supply(5, "5 V"), wires("0,1 0,0 3,0"), part("lamp", "3,0 3,1", 83, { rated: 0.3 }), part("nmos", "3,1 3,3"), wires("2,2 3,2", { id: "Gate" }), wires("3,3 0,3 0,2")], { gnd: [0, 3], pins: [{ id: "GPIO5", at: [2, 2], kind: "output", level: 1 }] }), readouts: s => [{ label: "Through the lamp", value: fmt.amps(s.amps.get("LA1")!) }, { label: "Into the gate", value: fmt.amps(s.amps.get("Gate")!) }] } },
        { ask: "This buzzer has no diode, and GPIO5 goes LOW. How high does the voltage at the MOSFET's drain jump?", options: ["It drops to 0 V", "To 5 V", "Far above 5 V"], answer: 2, why: "Just like water hammer in a pipe, the coil's rush slams into the shut switch and pushes the voltage to hundreds of volts for a split second — easily ruining a 20–60 V MOSFET.",
          show: { label: "A buzzer with no diode", make: () => buzzer("none", 1), readouts: () => [{ label: "Peak at switch-off", value: `${Math.round(seen().without)} V` }] } },
      ],
      build: {
        title: "Buzzer driver", goal: "Let GPIO5 switch the **5 V buzzer**, and protect the MOSFET from the coil's kick.",
        start: board(4, 4, [supply(5, "5 V"), w("0,1 0,0 3,0"), part("coil", "3,0 3,1", 40, lock), w("3,3 0,3 0,2")], { gnd: [0, 3], pins: [{ id: "GPIO5", at: [2, 2], kind: "output", level: 0 }], time: { dt: 1e-4, speed: 0.05 } }),
        kit: [{ type: "wire" }, { type: "nmos" }, { type: "diode" }], checks: buzzerChecks,
        hints: ["The MOSFET goes under the buzzer with D at the top, and GPIO5 goes to G. Then the diode: which two pads does it need to bridge?", "Put the diode in the third column's top slot, with its arrow pointing up. Join its lower end to the pad under the buzzer. If you see a short circuit, flip it."],
        solution: buzzer("right", 0),
        after: "You just built your gadget's real buzzer driver! On the final board you'll power a 3.3 V buzzer from 3V3, control it from GPIO21, and add a 100 kΩ pull-down from gate to ground so it stays quiet during startup.",
      },
      debug: {
        title: "Dies when it beeps", goal: "Everything is fine until GPIO5 goes HIGH. Then the supply collapses. Tap the tag to see it, then find the fault.",
        start: buzzer("wrong", 0), kit: [{ type: "wire" }, { type: "nmos" }, { type: "diode" }], checks: buzzerChecks,
        hints: ["When the MOSFET opens, is there a way from 5 V to ground that skips the buzzer?", "The diode points down, so with the MOSFET open the current goes straight through both. Flip the diode so it points up to 5 V."],
        solution: buzzer("right", 0),
        after: "A flyback diode always looks backwards at first glance — pointing back up towards +. If it points down, turning on the MOSFET creates a straight short circuit.",
      },
      recap: ["A MOSFET switches by voltage and draws almost zero steady gate current.", "Coils have forward push and kick with a huge voltage spike when switched off.", "Always put a flyback diode across a coil, pointing back up towards +."],
      book: [{ section: "2.24", title: "Inductors" }, { section: "4.3", title: "Transistors" }, { section: "16.11", title: "Audible-Signal Devices" }],
    },
  ],
};
