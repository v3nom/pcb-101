import { board, part, wires, withParts, type Board, type Part } from "../engine/board";
import * as fmt from "../ui/format";
import { wire, type NetPart, type NetsExercise } from "../nets";
import { between, type Ctx, type Demo, type Module, type TuneExercise } from "./types";

const lock = { locked: true, fixed: true };
const w = (path: string) => wires(path, { locked: true });
const tune = (x: Omit<TuneExercise, "kind">): TuneExercise => ({ kind: "tune", ...x });
const two = (id: string, look: NetPart["look"], value?: number, values?: number[], name = ""): NetPart => ({ id, name, look, left: ["1"], right: ["2"], value, values });

// ---- Motors: a small gear motor, round numbers ----
const GEARS = [30, 50, 100, 150, 298];
const KG = 0.4, WHEEL = 0.02;
/** Two motors in a 400 g car with 4 cm wheels. */
function drive(volts: number, gear: number) {
  const top = ((30000 / gear) * (volts / 6) / 60) * 2 * Math.PI * WHEEL; // m/s with no load
  const push = 2 * 0.001 * gear * (volts / 6) / WHEEL;                   // newtons when held still
  const stall = 0.8 * (volts / 6);                                      // amps per motor when held still
  const ramp = KG * 9.81 * (Math.sin((20 * Math.PI) / 180) + 0.05), flat = KG * 9.81 * 0.05;
  const share = (f: number) => Math.min(1, f / push);
  return { flat: top * (1 - share(flat)), ramp: top * (1 - share(ramp)), rampShare: share(ramp), stall };
}
const motorDemo = (label: string, tip: string): Demo => ({
  label, tip,
  controls: [{ kind: "slider", id: "v", label: "Motor voltage", min: 2, max: 6, step: 0.5, start: 6, show: fmt.cell }, { kind: "choice", id: "g", label: "Gearbox", options: GEARS.map(g => `${g}:1`), start: 2 }],
  bars: (_s, _b, v) => { const d = drive(v.v, GEARS[v.g]); return [{ label: "Speed on the floor", value: d.flat, max: 2.2, show: `${d.flat.toFixed(2)} m/s`, tone: "blue" }, { label: "Speed up a 20° ramp", value: d.ramp, max: 2.2, show: `${d.ramp.toFixed(2)} m/s`, tone: "blue" }, { label: "Motor current on the ramp", value: d.stall * (0.08 + 0.92 * d.rampShare), max: 0.81, show: fmt.amps(d.stall * (0.08 + 0.92 * d.rampShare)), tone: "coral" }]; },
});
const twin = (flip: boolean): Board => board(4, 4, [
  part("battery", "0,2 0,1", 6, { ...lock, name: "6 V" }), w("0,1 0,0 3,0 3,1"), w("2,0 2,1"), part("motor", "2,1 2,2", 40, { ...lock, name: "Left" }), part("motor", flip ? "3,2 3,1" : "3,1 3,2", 40, { fixed: true, name: "Right" }), w("2,2 2,3"), w("3,2 3,3 0,3 0,2"),
]);

// ---- H-bridge ----
const bridge = (closed: string[], o: Partial<Part> = {}, bare = false): Board => {
  const b = board(4, 4, [
    part("battery", "0,2 0,1", 6, { ...lock, name: "6 V" }), w("0,1 0,0 3,0"), w("0,2 0,3 3,3"),
    part("motor", "1,1 2,1", 40, { ...lock, name: "" }), w("2,1 3,1"),
    bare ? [] : [part("switch", "1,1 1,0", 0, { ...o, id: "SW1" }), part("switch", "1,2 1,1", 0, { ...o, id: "SW2" }), part("switch", "3,1 3,0", 0, { ...o, id: "SW3" }), part("switch", "3,2 3,1", 0, { ...o, id: "SW4" }), ...wires("1,2 1,3", o), ...wires("3,2 3,3", o)],
  ]);
  return withParts(b, Object.fromEntries(closed.map(k => [k, { closed: true }])));
};
const comboCache = new WeakMap<Ctx, { fwd: boolean; back: boolean; off: boolean }>();
/** What the motor does for every combination of the switches. */
function combos(c: Ctx) {
  const hit = comboCache.get(c);
  if (hit) return hit;
  const sw = c.of("switch").map(p => p.id);
  const r = { fwd: false, back: false, off: false };
  if (sw.length >= 4 && sw.length <= 6) {
    for (let m = 0; m < 2 ** sw.length; m++) {
      const x = c.when(Object.fromEntries(sw.map((id, i) => [id, { closed: !!(m & (1 << i)) }])));
      const i = x.sol.short ? 0 : x.sol.amps.get("M1") ?? 0;
      if (i > 0.1) r.fwd = true;
      if (i < -0.1) r.back = true;
      if (m === 0 && !x.sol.short && Math.abs(i) < 1e-6) r.off = true;
    }
  }
  comboCache.set(c, r);
  return r;
}
const driverParts: NetPart[] = [
  { id: "U1", name: "ESP32", look: "chip", left: ["GPIO6", "GPIO7"], right: ["3V3", "GND"] },
  { id: "U8", name: "Motor driver", look: "chip", left: ["IN1", "IN2", "STBY"], right: ["VM", "VCC", "GND", "OUT1", "OUT2"], note: "STBY HIGH = awake" },
  { id: "M1", name: "Motor", look: "motor", left: ["1"], right: ["2"] }, two("C1", "capacitor", 1e-4),
];
const driverChecks: NetsExercise["checks"] = [
  { label: "Motor power from 5V, logic from 3V3, one shared ground", test: c => c.is({ "U8.VM": "5V", "U8.VCC": "3V3", "U8.GND": "GND", "U1.GND": "GND", "U1.3V3": "3V3" }) },
  { label: "The driver is awake", test: c => c.net("U8.STBY") === "3V3" },
  { label: "Two control lines, and the motor between the outputs", test: c => c.joined("U1.GPIO6", "U8.IN1") && c.joined("U1.GPIO7", "U8.IN2") && c.separate(["U8.IN1", "U8.IN2", "U8.OUT1", "U8.OUT2"], ["5V", "3V3", "GND"]) && c.between("motor", c.net("U8.OUT1"), c.net("U8.OUT2")).length === 1 },
  { label: "100 µF beside the motor supply", test: c => c.between("capacitor", "5V", "GND").length === 1 },
];

// ---- Steering ----
const BASE = 0.12, TOP = 0.6;
const mix = (v: Record<string, number>) => { const c = (x: number) => Math.max(-100, Math.min(100, x)); return { l: c(v.t + v.s), r: c(v.t - v.s) }; };
function way(v: Record<string, number>) {
  const { l, r } = mix(v);
  const vl = l * TOP / 100, vr = r * TOP / 100;
  const speed = (vl + vr) / 2, turnRate = (vl - vr) / BASE;
  // Exact constant-wheel-speed arc, measured clockwise from straight ahead.
  const pts: [number, number][] = [];
  for (let i = 0; i <= 120; i++) {
    const t = 2 * i / 120, a = turnRate * t;
    pts.push(turnRate === 0 ? [0, speed * t] :
      [speed / turnRate * (1 - Math.cos(a)), speed / turnRate * Math.sin(a)]);
  }
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const width = Math.max(...xs) - Math.min(...xs), height = Math.max(...ys) - Math.min(...ys);
  const side = Math.max(width, height, 0.25) * 1.3;
  const x = Math.min(...xs) - (side - width) / 2, y = Math.min(...ys) - (side - height) / 2;
  return { pts, x, y, side, degrees: 2 * turnRate * 180 / Math.PI };
}
const radius = (v: Record<string, number>) => { const { l, r } = mix(v); return l === r ? Infinity : ((BASE / 2) * (l + r)) / (l - r); };
const steer = (label: string, tip: string, start: { t: number; s: number }): Demo => ({
  label, tip,
  controls: [{ kind: "slider", id: "t", label: "Forward", min: -100, max: 100, step: 5, start: start.t, show: v => `${v}%` }, { kind: "slider", id: "s", label: "Right", min: -100, max: 100, step: 5, start: start.s, show: v => `${v}%` }],
  plot: v => {
    const { pts, x, y, side, degrees } = way(v);
    return {
      title: "Two seconds of driving, seen from above",
      x: { min: x, max: x + side, label: "Blue starts facing up. Orange shows the final heading." },
      y: { min: y, max: y + side, ticks: [[0, "0 m"], [y + side, (y + side).toFixed(2) + " m"], [y, y.toFixed(2) + " m"]] },
      lines: [{ label: "Path", tone: "coral", pts }], heading: degrees,
    };
  },
  readouts: (_s, _b, v) => { const m = mix(v); return [{ label: "Left motor", value: `${m.l}%` }, { label: "Right motor", value: `${m.r}%` }, { label: "Turn (+ right)", value: `${Math.round(way(v).degrees)}°` }]; },
});

// ---- Losing the signal ----
const lost: Demo = {
  label: "When the remote goes silent", tip: "The remote sends a message every few milliseconds. How long should the car wait for the next one?",
  controls: [{ kind: "slider", id: "gap", label: "A message every", min: 20, max: 200, step: 20, start: 200, show: v => `${v} ms` }, { kind: "slider", id: "wait", label: "Stop after silence of", min: 100, max: 3000, step: 100, start: 3000, show: v => fmt.seconds(v / 1000) }],
  bars: (_s, _b, v) => [{ label: "Lost messages it forgives", value: Math.max(0, Math.min(10, forgives(v))), max: 10, show: String(Math.max(0, forgives(v))), tone: "blue" }, { label: "Rolls on without control, at 1 m/s", value: v.wait / 1000 + 0.1, max: 3.1, show: `${(v.wait / 1000 + 0.1).toFixed(1)} m`, tone: "coral" }],
};
const forgives = (v: Record<string, number>) => Math.floor(v.wait / v.gap) - 1;

// ---- Servo ----
const TRIM = 6;
const turn = (us: number) => (us - 1500) / 10 + TRIM;
const servoDemo: Demo = {
  label: "Set up the steering", tip: "The arm went on slightly crooked, as it always does. Fix it in code.",
  controls: [{ kind: "slider", id: "c", label: "Pulse for straight ahead", min: 1300, max: 1700, step: 10, start: 1500, show: v => `${v} µs` }, { kind: "slider", id: "d", label: "Longest pulse change", min: 50, max: 500, step: 10, start: 450, show: v => `± ${v} µs` }],
  bars: (_s, _b, v) => [["Full left", -turn(v.c - v.d)], ["Straight", Math.abs(turn(v.c))], ["Full right", turn(v.c + v.d)]].map(([label, a], i) => ({ label: label as string, value: Math.max(0, Math.min(75, a as number)), max: 75, show: i === 1 ? `off by ${(a as number).toFixed(0)}°` : `${(a as number).toFixed(0)}°`, tone: i === 1 ? "yellow" as const : "blue" as const })),
};
const servoParts: NetPart[] = [
  { id: "U1", name: "ESP32", look: "chip", left: ["GPIO15"], right: ["3V3", "GND"] }, { id: "M3", name: "Servo", look: "chip", left: ["signal"], right: ["+", "−"], note: "4.8 to 6 V, peaks 700 mA" }, two("C1", "capacitor", 4.7e-4),
];

// ---- Power ----
const carParts: NetPart[] = [
  { id: "BT1", name: "Inside pack", look: "chip", left: ["+", "middle", "−"], note: "2S model only" },
  { id: "F1", name: "Fuse", look: "fuse", left: ["1"], right: ["2"] },
  { id: "U6", name: "Protection", look: "chip", left: ["B+", "BM", "B−"], right: ["P+", "P−"] },
  { id: "Q1", name: "P-type", look: "mosfet", left: ["G"], right: ["S", "D"] }, two("R1", "resistor", 100000), two("SW1", "switch", undefined, undefined, "Switch"),
  { id: "U7", name: "Step-down", look: "chip", left: ["IN+", "IN−"], right: ["OUT+", "OUT−"], note: "to 5 V" },
  { id: "U1", name: "5 V board, driver, servo", look: "chip", left: ["5V", "GND"] },
];
const carNets = ["CELL+", "FUSED", "MIDDLE", "CELL−", "PACK+", "GATE", "SWITCHED", "5V", "GND"];
const carChecks: NetsExercise["checks"] = [
  { label: "Each pack and supply node has its own name", test: c => c.is({
    "BT1.+": "CELL+", "BT1.middle": "MIDDLE", "BT1.−": "CELL−", "U6.B+": "FUSED",
    "U6.P+": "PACK+", "Q1.G": "GATE", "Q1.D": "SWITCHED", "U7.OUT+": "5V", "U6.P−": "GND",
  }) },
  { label: "The fuse sits between the cells and the protection board", test: c => c.between("fuse", c.net("BT1.+"), c.net("U6.B+")).length === 1 },
  { label: "The protection board sees both cells", test: c => c.joined("BT1.middle", "U6.BM") && c.joined("BT1.−", "U6.B−") && !c.joined("U6.BM", "U6.B−") && !c.joined("U6.B−", "U6.P−") },
  { label: "The MOSFET switches the + side, and is off unless the switch says on", test: c => c.joined("Q1.S", "U6.P+") && c.between("resistor", c.net("Q1.G"), c.net("Q1.S")).length === 1 && c.between("switch", c.net("Q1.G"), "GND").length === 1 },
  { label: "The step-down makes 5V for everything", test: c => c.joined("Q1.D", "U7.IN+") && !c.joined("Q1.D", "Q1.S") && c.joined("U7.OUT+", "U1.5V") && c.net("U1.5V") === "5V" },
  { label: "All grounds go to P−, none to the cells directly", test: c => c.is({ "U6.P−": "GND", "U7.IN−": "GND", "U7.OUT−": "GND", "U1.GND": "GND" }) },
];
const carDone = wire({ BT1: "+=CELL+ middle=MIDDLE −=CELL−", F1: "1=CELL+ 2=FUSED", U6: "B+=FUSED BM=MIDDLE B−=CELL− P+=PACK+ P−=GND", Q1: "G=GATE S=PACK+ D=SWITCHED", R1: "1=GATE 2=PACK+", SW1: "1=GATE 2=GND", U7: "IN+=SWITCHED IN−=GND OUT+=5V OUT−=GND", U1: "5V=5V GND=GND" });

export const module8: Module = {
  id: "rc-car", title: "Side project: how an RC car works", tone: "rose",
  lessons: [
    {
      id: "motor", title: "What a motor really does", minutes: 13,
      board: "Build a tiny remote-controlled car in your head: two motors, an ESP32, and two lithium cells — either tank-style with tracks, or steered front wheels. Let's break it down piece by piece.",
      read: [
        { p: "A brushed **DC motor** (DC means direct current, the steady flow from a battery) is a spinning wire coil tucked between permanent magnets. Send current through the coil and it turns into a magnet that pushes against the outer magnets, spinning the shaft. Tiny metal brushes flip the current every half-turn so it keeps spinning in a circle. Swap + and −, and it spins backwards!" },
        { p: "Two simple rules explain almost everything a motor does: **voltage sets the speed, and load sets the current.** Spinning freely in mid-air, it barely works and sips tiny current. Climbing a hill, it pushes harder and draws more. Pin the wheels completely still and it draws its highest possible current — the **stall current**, often ten times its normal current!" },
        { p: "Why does a stuck motor drink so much? Because any spinning motor secretly acts like a generator at the same time — making its own reverse voltage that pushes back against the battery, called **back-EMF**. Think of a tailwind vs a headwind: the faster the motor spins, the stronger its own pushback, keeping current calm. Pin the shaft still, the pushback drops to zero, and full current slams straight through the coil's tiny wire resistance. That is how jammed motors burn out!" },
        { p: "Bare hobby motors spin super fast (around 30,000 RPM) yet have almost no muscle — you can stop them with two fingers. A **gearbox** works just like bicycle gears: shifting into a low gear (say, `100:1`) makes the wheel turn 100 times slower while pushing nearly 100 times harder (minus a bit of friction)." },
        { demo: motorDemo("One car, five gearboxes", "Watch the floor speed and the ramp at the same time.") },
        { p: "These numbers model a typical tiny 12 mm gear motor. Real parts vary a little, yet the speed-versus-strength trade-off is always the same." },
      ],
      predict: [
        { ask: "The car drives into a wall and the wheels stop, but the motor stays on. What happens to its current?", options: ["It drops to zero", "It rises to the maximum", "It stays the same"], answer: 1, why: "With the shaft jammed still, back-EMF drops to zero! Current leaps to the stall maximum, heating the motor and driver fast — smart code notices and backs off.",
          show: { label: "A motor on 6 V", tip: "This drawing uses different resistances to roughly show running and stalled current. The shaft animation only shows current direction.", controls: [{ kind: "choice", id: "r", label: "The wheel is", options: ["Turning freely", "Held still"], start: 0 }], make: v => board(4, 4, [part("battery", "0,2 0,1", 6, { name: "6 V" }), wires("0,1 0,0 3,0 3,1"), part("motor", "3,1 3,2", [90, 7.5][v.r], { name: "Motor" }), wires("3,2 3,3 0,3 0,2")]), readouts: s => [{ label: "Current", value: fmt.amps(s.amps.get("M1")!) }] } },
        { ask: "You swap a 50:1 gearbox for a 150:1. What does the car do?", options: ["Goes faster, climbs worse", "Goes slower, climbs better", "Just makes more noise"], answer: 1, why: "Just like dropping into a lower bicycle gear: three times slower top speed, and roughly three times more hill-climbing push!",
          show: { label: "Two motors on one supply", make: () => twin(false) } },
      ],
      build: tune({
        title: "Pick the gearbox", goal: "The car should do **0.4 to 0.7 m/s** on the floor, which is safe indoors. And it should climb a 20° ramp using **less than 250 mA** per motor.",
        demo: motorDemo("Your car", "400 g, 4 cm wheels, two motors."), start: { v: 6, g: 0 },
        checks: [
          { label: "0.4 to 0.7 m/s on the floor", test: v => between(drive(v.v, GEARS[v.g]).flat, 0.4, 0.7), now: v => `${drive(v.v, GEARS[v.g]).flat.toFixed(2)} m/s` },
          { label: "Under 250 mA per motor on the ramp", test: v => { const d = drive(v.v, GEARS[v.g]); return d.stall * (0.08 + 0.92 * d.rampShare) < 0.25; }, now: v => { const d = drive(v.v, GEARS[v.g]); return fmt.amps(d.stall * (0.08 + 0.92 * d.rampShare)); } },
        ],
        hints: ["You can slow it down with less voltage or with more gears. Which one keeps its strength?", "100:1 at 6 V does about 0.6 m/s and climbs easily."], solution: { v: 6, g: 2 },
        after: "Lowering voltage makes a car both slow and weak, while adding gears makes it slow and strong! When a toy car stalls on thick carpet, it usually needs a higher gear ratio, not a bigger battery.",
      }),
      debug: {
        title: "Drives in circles", goal: "Both motors get power, but the car spins on the spot. Watch the shafts. Make both turn **the same way**.",
        start: twin(true), kit: [{ type: "wire" }], checks: [{ label: "Both motors run", test: c => c.amps("M1") > 0.1 && c.amps("M2") > 0.1 }, { label: "Both turn the same way", test: c => (c.sol.amps.get("M1") ?? 0) * (c.sol.amps.get("M2") ?? 0) > 0.01 }],
        hints: ["What decides the direction of a DC motor?", "The right motor has its two wires swapped. Select it and flip it."],
        solution: twin(false), after: "Fun real-world twist: on a real car, left and right motors are bolted facing opposite ways — so to roll straight ahead, their shafts actually spin opposite ways! Swap one motor's two wires (or flip a sign in code) to match.",
      },
      recap: ["Voltage sets motor speed; the load on the wheels sets motor current.", "A stalled motor loses back-EMF, draws maximum current, and overheats fast.", "A gearbox trades extra speed for climbing strength."],
      book: [{ section: "15.1", title: "DC Continuous Motors" }],
    },
    {
      id: "h-bridge", title: "Forwards and backwards", minutes: 14,
      board: "A motor driver chip sits between the ESP32 and the wheels. Inside live eight MOSFETs — four for each motor — letting your code spin both wheels forwards, backwards, or brake.",
      read: [
        { p: "You already know an ESP32 pin can't power a motor directly: way too much current, plus coil kickback. One MOSFET lets you spin a motor in **one** direction — like a car with no reverse gear. To reverse, you need to swap + and − electronically while driving." },
        { p: "Four switches arranged in the shape of the letter H do the trick — called an **H-bridge**. Picture a waterwheel sitting on the crossbar of the H, with two gates on the left and two gates on the right steering water either left-to-right or right-to-left!" },
        { demo: { label: "An H-bridge from four switches", tip: "Close SW1 and SW4. Then open both, and close SW3 and SW2.", make: () => bridge([]), readouts: s => [{ label: "Through the motor", value: s.short ? "short circuit" : `${(s.amps.get("M1") ?? 0) < -1e-4 ? "← " : (s.amps.get("M1") ?? 0) > 1e-4 ? "→ " : ""}${fmt.amps(s.amps.get("M1")!)}` }] } },
        { p: "Close the diagonal pair (top-left + bottom-right) and current flows left-to-right. Flip to the other diagonal (top-right + bottom-left) and current reverses! Close both bottom switches together and the spinning motor shorts onto itself, using its own back-EMF as a strong brake. Open all four and it coasts freely." },
        { warn: "Never close both switches on the **same side**! That dumps + straight to ground — skipping the motor completely in a nasty short called **shoot-through**. Pick a real motor-driver chip with built-in shoot-through protection, and check its control chart and switching timing. (Our simple simulator models the motor like a resistor, so it can't show braking versus coasting.)" },
        { p: "A modern driver chip replaces all four switches with two tiny control inputs per motor: **IN1** and **IN2**. Set one HIGH and one LOW to pick direction, and feed PWM to set speed. Power the motors through **VM**, the chip's brain through **VCC** (3V3), and hold **STBY** (standby) HIGH to wake it up. Our example driver also handles coil kickback on its own — always check your driver's datasheet." },
      ],
      predict: [
        { ask: "SW1 (top left) and SW4 (bottom right) are closed. Which way does current flow through the motor?", options: ["Left to right", "Right to left", "Not at all"], answer: 0, why: "Current drops down through SW1 into the left side of the motor, pushes across left-to-right, and exits through SW4 to ground.", show: { label: "SW1 and SW4 closed", make: () => bridge(["SW1", "SW4"]) } },
        { ask: "SW1 and SW2 are closed, both on the left. What happens?", options: ["The motor brakes", "The motor runs", "A short circuit"], answer: 2, why: "Both gates on the left side are wide open, letting current blast straight from + to − without even touching the motor! That is shoot-through.", show: { label: "Both left switches closed", make: () => bridge(["SW1", "SW2"]) } },
      ],
      build: {
        title: "Build the H", goal: "Add four switches so the motor can turn **both ways**. Then try it, and mind the short circuits.",
        start: bridge([], {}, true), kit: [{ type: "wire" }, { type: "switch" }],
        checks: [{ label: "Some switches make it turn one way", test: c => combos(c).fwd }, { label: "Others make it turn the other way", test: c => combos(c).back }, { label: "With all of them open, it stops", test: c => combos(c).off }],
        hints: ["Each side of the motor needs a way up to + and a way down to −.", "On the left: a switch from the top line to the motor, and one from the motor down. The same on the right. Then wire the two bottom ends to the bottom line."],
        solution: bridge([]), after: "Out of 16 switch settings, only two drive, two brake, one coasts — and seven cause instant shorts! No wonder everyone buys a single chip to handle it safely." },
      debug: {
        kind: "nets", title: "The driver does nothing", goal: "The motor won't move, and now and then the ESP32 restarts. Find **three** mistakes around the motor driver.",
        parts: driverParts, nets: ["5V", "3V3", "GND", "IN1", "IN2", "MOTOR_A", "MOTOR_B"], checks: driverChecks,
        start: wire({ U1: "GPIO6=IN1 GPIO7=IN2 3V3=3V3 GND=GND", U8: "IN1=IN1 IN2=IN2 STBY=GND VM=3V3 VCC=3V3 GND=GND OUT1=MOTOR_A OUT2=MOTOR_B", M1: "1=MOTOR_A 2=MOTOR_B", C1: "1=3V3 2=GND" }),
        hints: ["Is the driver awake? And which supply is feeding the motor?", "STBY goes to 3V3. VM goes to 5V, because motor current on 3V3 drags the ESP32 down with it. And C1 belongs on 5V, next to VM."],
        solution: wire({ U1: "GPIO6=IN1 GPIO7=IN2 3V3=3V3 GND=GND", U8: "IN1=IN1 IN2=IN2 STBY=3V3 VM=5V VCC=3V3 GND=GND OUT1=MOTOR_A OUT2=MOTOR_B", M1: "1=MOTOR_A 2=MOTOR_B", C1: "1=5V 2=GND" }),
        after: "Golden rule of robotics: keep noisy motor power (VM) separate from sensitive brain power (3V3), join their grounds together, and park a big capacitor right beside the motor supply.",
      },
      recap: ["An H-bridge uses four switches to reverse current through a motor.", "Never close both switches on the same side (shoot-through).", "Separate motor supply and chip supply, but always share one ground."],
      book: [{ section: "15.3", title: "Directional Control of DC Motors" }],
    },
    {
      id: "steering", title: "Speed and steering with two motors", minutes: 13,
      board: "A tracked car needs zero steering hardware — it turns like a rowboat or a tank, simply spinning one side slower (or backwards) than the other.",
      read: [
        { p: "Controlling speed is PWM all over again: feed PWM into the motor driver so 50% duty gives roughly half the average voltage. Real speed also depends on floor load and driver mode (check your chip's PWM frequency limits). Pushing PWM up around **20 kHz** sits above human hearing so the motors don't whine!" },
        { p: "One real-world quirk: tiny duty cycles (like 5% or 10%) won't even budge the wheels because gear friction wins. Most car code skips straight to 20–30% as the “crawl” speed and stretches the rest of the joystick nicely above it." },
        { figure: "mixing" },
        { p: "Think of rowing a boat with two oars: push the left oar harder than the right and the nose swings right! Your thumb joystick gives you **forward** and **right**, while the hardware wants **left motor** and **right motor**. Turning joystick numbers into wheel speeds is called **mixing**, and it takes just two tiny formulas: `left = forward + right`, `right = forward − right`." },
        { demo: steer("Drive it", "Move both sliders and watch the path.", { t: 60, s: 0 }) },
        { p: "Finally, add the single most important safety rule in all RC code. Radio signals drop, remote batteries die, and kids walk into another room. Think of the safety handle on a lawnmower: the instant radio messages stop arriving for a moment, the car must **shut its motors off by itself**. That automatic cutoff is called a **failsafe**, and no radio-controlled machine should ever run without one." },
      ],
      predict: [
        { ask: "Left motor 100%, right motor −100%. What does the car do?", options: ["Drives straight", "Turns right on the spot", "Turns left on the spot"], answer: 1, why: "Left side drives forward while right side pulls backward — like pulling one oar and pushing the other, spinning the car right in place!", figure: "mixing" },
        { ask: "Forward is at 80% and right at 40%. The mixing gives left = 120%. What should the program do?", options: ["Send 120%", "Limit it to 100%", "Stop"], answer: 1, why: "Motors can't run past 100% duty! Capping it at 100% is the quick fix (though turns get slightly wider at top speed; fancier code shrinks both sides down evenly).", figure: "mixing" },
      ],
      build: tune({
        title: "Around the table leg", goal: "Drive forward in a gentle **right-hand** curve with a radius of **25 to 50 cm**, both motors running forwards, the faster one at 80% or more.",
        demo: steer("Your thumb", "Forward and right, as on a joystick.", { t: 60, s: 0 }), start: { t: 60, s: 0 },
        checks: [
          { label: "Curves to the right, radius 25 to 50 cm", test: v => between(radius(v), 0.25, 0.5), now: v => { const r = radius(v); return !Number.isFinite(r) ? "straight" : r < 0 ? `${Math.round(-r * 100)} cm left` : `${Math.round(r * 100)} cm right`; } },
          { label: "Both motors run forwards", test: v => mix(v).l > 0 && mix(v).r > 0, now: v => `L ${mix(v).l}% / R ${mix(v).r}%` },
          { label: "The faster motor gets at least 80%", test: v => Math.max(mix(v).l, mix(v).r) >= 80, now: v => `${Math.max(mix(v).l, mix(v).r)}%` },
        ],
        hints: ["For a right turn, which motor has to be faster?", "Try forward 80% and right 15%. That's 95% on the left and 65% on the right."], solution: { t: 80, s: 15 },
        after: "Just a small nudge between left and right wheels already draws a tight curve — that's why good RC remotes make the middle of the steering stick gentle and smooth.",
      }),
      debug: tune({
        title: "The runaway", goal: "The remote was switched off, and the car drove on for three seconds, straight into the cat's bowl. Choose settings that forgive **at least 4** lost messages, but stop the car within **0.6 m**.",
        demo: lost, start: { gap: 200, wait: 3000 },
        checks: [
          { label: "Forgives at least 4 lost messages", test: v => forgives(v) >= 4, now: v => `${Math.max(0, forgives(v))} lost` },
          { label: "Stops within 0.6 m", test: v => v.wait / 1000 + 0.1 <= 0.6001, now: v => `${(v.wait / 1000 + 0.1).toFixed(1)} m` },
        ],
        hints: ["Waiting less makes it safer, but then every hiccup stops the car. What else can you change?", "Send a message every 100 ms or faster, and stop after half a second of silence."], solution: { gap: 60, wait: 500 },
        after: "Half a second is a great indoor failsafe wait time. Always test it safely first: hold the car off the ground, spin the wheels, and switch the remote off!",
      }),
      recap: ["Use PWM around 20 kHz for smooth, quiet motor speed control.", "Tank mixing: left = forward + right, right = forward − right.", "Always add a failsafe that stops the motors after ~0.5 s of radio silence."],
      book: [{ section: "15.2", title: "Speed Control of DC Motors" }],
    },
    {
      id: "servo", title: "Steering with a servo", minutes: 12,
      board: "If your car uses regular front wheels instead of tank tracks, a tiny three-euro box turns the axle to the exact angle your code asks for.",
      read: [
        { p: "Think of a **servo** as cruise control for an angle. Inside one tiny plastic box sit a motor, a gearbox, a potentiometer (acting like a built-in ruler), and a control circuit. Tell it “point to 30°,” and the circuit reads the ruler, spins the motor until it hits 30°, and stops — always checking and fixing itself in a loop called **feedback**." },
        { p: "A servo has three wires: ground, +, and signal. You talk to it by sending a short pulse 50 times every second. The **exact length** of each pulse chooses the angle: **1.5 ms** centres the arm, **1.0 ms** swings it all the way one way, and **2.0 ms** swings it the other way." },
        { figure: "servo" },
        { p: "This looks like PWM, except the servo ignores the average voltage and only measures the stopwatch length of each pulse. Near centre, changing the pulse by just 10 µs nudges the steering arm by roughly 1°." },
        { p: "Watch its appetite! A small servo pulls ~200 mA while turning and up to 700 mA if blocked — easily crashing the ESP32 if they share 3.3 V. Power servos from **5 V, never from 3V3**, while sharing one common ground with the ESP32 (our servo accepts a 3.3 V signal wire; check input limits on your own servo)." },
        { p: "Never let a servo push past a hard stop! It will buzz loudly, pull full stall current, and chew up its tiny plastic gears. If your front wheels stop turning at 20° each way, cap your code at 20°." },
      ],
      predict: [
        { ask: "You send 1.5 ms pulses, but the wheels point slightly to the left. What's the simplest fix?", options: ["Bend the steering rod", "Send a slightly different pulse for “straight”", "Buy a better servo"], answer: 1, why: "The toothed plastic arm only snaps onto the shaft in big 15–20° steps, so it almost never lands dead-straight by hand. Adjusting the centre pulse in code (“trim”) dials it in easily.", figure: "servo" },
        { ask: "What does the servo do if the pulses stop coming?", options: ["Goes back to the middle", "Usually goes limp and can be turned by hand", "Turns all the way to one side"], answer: 1, why: "Most basic analog servos simply stop powering their motor and go limp (some digital ones freeze in place). That's why your failsafe must always cut the drive motors!", figure: "servo" },
      ],
      build: tune({
        title: "Trim and limit", goal: "Make the wheels point **straight** in the middle, and turn **17 to 20 degrees** to each side, but no further.",
        demo: servoDemo, start: { c: 1500, d: 450 },
        checks: [
          { label: "Straight to within 1 degree", test: v => Math.abs(turn(v.c)) <= 1.001, now: v => `off by ${Math.abs(turn(v.c)).toFixed(0)}°` },
          { label: "17 to 20 degrees to each side", test: v => between(-turn(v.c - v.d), 17, 20.01) && between(turn(v.c + v.d), 17, 20.01), now: v => `L ${(-turn(v.c - v.d)).toFixed(0)}° / R ${turn(v.c + v.d).toFixed(0)}°` },
        ],
        hints: ["Fix the middle first. It's 6 degrees off, and 10 µs is one degree.", "1440 µs is straight. Then 190 µs to each side gives 19 degrees."], solution: { c: 1440, d: 190 },
        after: "Store your trim number in the ESP32's saved memory so you never have to re-center the wheels after uploading new code.",
      }),
      debug: {
        kind: "nets", title: "Twitching wheels", goal: "The servo twitches, and the ESP32 restarts every time it moves. **Three** things are wrong.",
        parts: servoParts, nets: ["5V", "3V3", "GND", "STEER"], start: wire({ U1: "GPIO15=STEER 3V3=3V3 GND=GND", M3: "signal=STEER +=3V3", C1: "1=3V3 2=GND" }),
        checks: [{ label: "5V for the servo and 3V3 for the ESP32", test: c => c.is({ "M3.+": "5V", "U1.3V3": "3V3" }) }, { label: "Servo and ESP32 share ground", test: c => c.joined("M3.−", "U1.GND") && c.net("U1.GND") === "GND" }, { label: "The signal arrives", test: c => c.joined("U1.GPIO15", "M3.signal") && !["5V", "3V3", "GND"].includes(c.net("M3.signal")!) }, { label: "The big capacitor sits on the servo's supply", test: c => c.between("capacitor", "5V", "GND").length === 1 }],
        hints: ["Read the note on the servo. And what does a signal need besides its own wire?", "+ goes to 5V. − goes to GND, or the signal has nothing to be measured against. And C1 moves to 5V."],
        solution: wire({ U1: "GPIO15=STEER 3V3=3V3 GND=GND", M3: "signal=STEER +=5V −=GND", C1: "1=5V 2=GND" }),
        after: "Lesson 2 strikes again — “voltage is a difference!” Without a shared 0 V ground between ESP32 and servo, the signal wire has no floor to measure against, so the servo just twitches wildly.",
      },
      recap: ["Servo angle depends on pulse width: 1.5 ms is centre, ~1–2 ms are the ends.", "Power the servo from 5 V with a big capacitor, and share ground with the ESP32.", "Trim straight-ahead and limit max steering angle in code to protect the gears."],
      book: [{ section: "15.4", title: "RC Servos" }],
    },
    {
      id: "car-power", title: "Powering the car", minutes: 15,
      board: "A shorted two-cell lithium pack can dump enough current to melt wires and start a fire. Here we peek inside a protected pack safely in the simulator only.",
      read: [
        { p: "Stack two lithium cells in series and their voltages add up: **7.4 V** average, **8.4 V** full. Battery makers call two cells in series **2S** (2 in Series). That gives motors plenty of punch, while being way too high for the ESP32 — so we step it down cleanly." },
        { figure: "carpower" },
        { p: "**1. The fuse** stands guard right at the vault door — as close to the battery cells as possible. If too much steady current tries to rush out, the fuse melts open on purpose to save the wiring. (Note: it can't protect the tiny bit of wire before the fuse or every fault at the cell midpoint.)" },
        { p: "**2. The protection board** acts like a babysitter watching **each twin cell separately** — that's why a middle wire (`BM`) connects to the spot between the two cells. If either cell dips too low, climbs too high, or gives out too much current, the babysitter shuts the pack off by opening the **ground exit** between `B−` and `P−`." },
        { warn: "Because the shutoff sits on the ground side, every single ground wire in the car MUST connect to **P−**, never directly to `B−`! Sneaking a wire back to `B−` walks right around the babysitter and defeats protection. (Internal pack wiring is shown here only to help you understand how it works.)" },
        { p: "**3. The power switch.** A tiny toy slide switch would melt if full motor current ran through it. Instead, we place a heavy-duty **P-type MOSFET** in the main + wire and let the tiny slide switch control only its gate! A 100 kΩ pull-up resistor from gate to source holds the MOSFET off when the switch is open; flip the switch to pull the gate to ground, and the car powers right up." },
        { p: "**4. The step-down converter** is a cool-running switching regulator turning 7.4 V into a steady 5 V for the ESP32 dev board (make sure your board accepts 5 V input; a bare ESP32-S3 module needs 3.3 V), the motor driver, and the servo — all sharing ground. Always check the converter's output voltage with a meter before plugging in your electronics." },
        { warn: "In real life, always buy a factory-sealed, protected 2S battery pack with its matching charger — never build packs from loose cells or wire internal balance taps yourself. Unplug the battery pack before connecting USB unless your board clearly supports both at once." },
      ],
      predict: [
        { ask: "Two full cells are in series, each at 4.2 V. What reaches the step-down?", options: ["4.2 V", "8.4 V", "2.1 V"], answer: 1, why: "Cells stacked in series add their voltages like two ski lifts stacked one on top of the other: 4.2 + 4.2 = 8.4 V (while capacity in mAh stays the same as one cell).", show: { label: "Two cells in series", tip: "Measure one cell, then both.", make: () => board(4, 4, [part("battery", "0,3 0,2", 4.2), part("battery", "0,2 0,1", 4.2), wires("0,1 0,0 3,0 3,1"), part("resistor", "3,1 3,2", 1000, { id: "Load" }), wires("3,2 3,3 0,3")], { gnd: [0, 3] }), meter: { red: [0, 1], black: [0, 3] } } },
        { ask: "The switch is open, so nothing drives the MOSFET's gate. What keeps the car off?", options: ["The fuse", "The 100 kΩ resistor from gate to source", "Nothing, it's on"], answer: 1, why: "The 100 kΩ spring ties the gate right up to the source voltage. For a P-type MOSFET, gate = source means tightly OFF — stopping the car from waking up randomly in the toy box!",
          show: { label: "A tiny switch controls the big current", tip: "Tap the switch.", make: () => board(4, 4, [part("battery", "0,2 0,1", 7.4, { name: "7.4 V" }), wires("0,1 0,0 1,0"), part("pmos", "1,0 3,0"), wires("3,0 3,1"), part("lamp", "3,1 3,2", 120, { name: "The car", rated: 0.45 }), wires("3,2 3,3 0,3 0,2"), wires("1,0 1,1"), part("resistor", "1,1 2,1", 100000), wires("2,0 2,1"), part("switch", "2,1 2,2"), wires("2,2 2,3")], { gnd: [0, 3] }), readouts: s => [{ label: "Through the switch", value: fmt.amps(s.amps.get("SW1")!) }, { label: "To the car", value: fmt.amps(s.amps.get("LA1")!) }] } },
      ],
      build: {
        kind: "nets", title: "Wire the car", goal: "In this model only, trace the internal pack connections and connect the 5 V loads. Take it in the order the current flows, and think about where each **ground** belongs.",
        parts: carParts, nets: carNets, start: { nets: {}, values: {} }, checks: carChecks,
        hints: ["Start at the cells: + goes through the fuse to B+, the middle to BM, and − to B−. What comes out of the protection board are P+ and P−.", "CELL+ → fuse → FUSED → B+. P+ is PACK+ and P− is GND. Q1: S on PACK+, D on SWITCHED, G on GATE. R1 from GATE to PACK+, SW1 from GATE to GND. The step-down takes SWITCHED and GND, and gives 5V."],
        solution: carDone, after: "You just traced the entire power chain: fuse, protection board, MOSFET switch, and step-down converter! Remember that this simulator cannot test real pack safety or part ratings — always use a sealed protected pack and get a design review before building.",
      },
      debug: {
        kind: "nets", title: "It never turns off", goal: "This car stays on whatever the switch does. Worse, one mistake lets the cells run completely flat. Find **three** faults.",
        parts: carParts, nets: carNets, checks: carChecks, start: { nets: { ...carDone.nets, "U7.IN−": "CELL−", "R1.2": "GND", "U6.BM": "CELL−" }, values: {} },
        hints: ["What should pull the gate, and towards which side, when the switch is open? And follow every ground.", "R1 pulls the gate to ground, so the MOSFET is always on: move its end to PACK+. The step-down's IN− goes around the protection: move it to GND. And BM must see the point between the cells: MIDDLE."],
        solution: carDone, after: "Going around the protection board using B− is a sneaky trap: the car seems to drive totally fine — until someone leaves it switched on overnight and ruins the cells for good.",
      },
      recap: ["Put the fuse first, right next to the cells.", "Connect every ground to P−, never directly to B−.", "Let a tiny slide switch control a P-type MOSFET that carries the heavy motor current."],
      book: [{ section: "3.9", title: "Fuses and Circuit Breakers" }, { section: "3.2", title: "Batteries" }, { section: "11.8", title: "Switching Regulator Supplies (Switchers)" }],
    },
  ],
};
