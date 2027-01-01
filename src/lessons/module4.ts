import { gpio, usb, pinNote, pins, pinWiring } from "./gadget";
import { board, part, wires, type Board, type Part } from "../engine/board";
import * as fmt from "../ui/format";
import { wire, type NetPart, type NetsExercise } from "../nets";
import { between, sayNum, type Ctx, type Demo, type Module, type TuneExercise } from "./types";

const lock = { locked: true, fixed: true };
const w = (path: string) => wires(path, { locked: true });

// ---- USB-C ----
const RCC = [1000, 5100, 10000, 56000];
const usbParts: NetPart[] = [
  { id: "J1", name: "USB-C (simplified)", look: "chip", left: ["VBUS", "GND", "CC1", "CC2"], right: ["D+", "D−"] },
  { id: "U1", name: "ESP32-S3", look: "chip", left: pins(usb), right: ["GND"], note: pinNote(usb) },
  { id: "R1", name: "", look: "resistor", left: ["1"], right: ["2"], value: 5100, values: RCC },
  { id: "R2", name: "", look: "resistor", left: ["1"], right: ["2"], value: 5100, values: RCC },
];
const usbChecks: NetsExercise["checks"] = [
  { label: "VBUS feeds the 5V net, and grounds are joined", test: c => c.is({ "J1.VBUS": "5V", "J1.GND": "GND", "U1.GND": "GND" }) },
  { label: "CC1 and CC2 each have their own 5.1 kΩ to ground", test: c => !!c.net("J1.CC1") && !!c.net("J1.CC2") && !c.joined("J1.CC1", "J1.CC2") && ["CC1", "CC2"].every(p => c.between("resistor", c.net(`J1.${p}`), "GND").some(r => c.value(r.id) === 5100)) },
  { label: "Keep both CC pins and both data lines separate from each other and the supplies", test: c => c.separate(["J1.CC1", "J1.CC2", "J1.D+", "J1.D−"], ["5V", "GND"]) },
  { label: "Data lines reach the right pins", test: c => c.joined("J1.D+", "U1." + gpio.USB_P) && c.joined("J1.D−", "U1." + gpio.USB_N) },
];
const usbDone = wire({ J1: "VBUS=5V GND=GND CC1=CC1 CC2=CC2 D+=USB_P D−=USB_N", U1: pinWiring(usb) + " GND=GND", R1: "1=CC1 2=GND", R2: "1=CC2 2=GND" }, { R1: 5100, R2: 5100 });

// ---- Regulator ----
const ldo = (vin: number, name: string, drop: number, caps: [number | null, number | null], o: Partial<Part> = {}): Board => board(5, 4, [
  part("battery", "0,2 0,1", vin, { ...lock, name }), w("0,1 0,0 1,0"), w("0,2 0,3 4,3"),
  part("ldo", "1,0 3,0", drop, o), wires("2,0 2,3", o), wires("3,0 4,0", o), part("resistor", "4,0 4,1", 33, { ...lock, id: "Load" }), w("4,1 4,3"),
  caps[0] ? [part("capacitor", "1,0 1,1", caps[0], o), ...wires("1,1 1,3", o)] : [], caps[1] ? [part("capacitor", "3,0 3,1", caps[1], o), ...wires("3,1 3,3", o)] : [],
], { gnd: [0, 3], rating: 1, time: { dt: 1e-4, speed: 0.02 } });
const near = (c: Ctx, v: () => number) => c.of("capacitor").some(p => p.value >= 0.99e-6 && Math.abs(c.across(p.id) - v()) < 0.05);
const ldoChecks = (vin: number) => [
  { label: "The load gets 3.2 to 3.4 V", test: (c: Ctx) => between(c.across("Load"), 3.2, 3.4), now: (c: Ctx) => sayNum(c.across("Load"), fmt.volts) },
  { label: "At least 1 µF from input to ground", test: (c: Ctx) => near(c, () => vin) },
  { label: "At least 1 µF from output to ground", test: (c: Ctx) => between(c.across("Load"), 3.2, 3.4) && near(c, () => c.across("Load")) },
];
const plainLdo = (vin: number, drop: number, load: number) => board(4, 4, [
  part("battery", "0,2 0,1", vin, { name: fmt.cell(vin) }), wires("0,1 0,0 1,0"), part("ldo", "1,0 3,0", drop), wires("2,0 2,3"), part("resistor", "3,0 3,1", load, { id: "Load" }), wires("3,1 3,3 0,3 0,2"),
], { gnd: [0, 3], rating: 2 });

// ---- Charging ----
const PROG = [2000, 4700, 10000, 47000];
const chargeParts: NetPart[] = [
  { id: "U2", name: "Charger", look: "chip", left: ["VDD", "VSS"], right: ["VBAT", "PROG"], note: "1000 V ÷ R" },
  { id: "BT1", name: "500 mAh cell", look: "battery", left: ["+"], right: ["−"] },
  { id: "R3", name: "", look: "resistor", left: ["1"], right: ["2"], value: 10000, values: PROG },
  { id: "C1", name: "", look: "capacitor", left: ["1"], right: ["2"], value: 4.7e-6 },
  { id: "C2", name: "", look: "capacitor", left: ["1"], right: ["2"], value: 4.7e-6 },
];
const chargeChecks: NetsExercise["checks"] = [
  { label: "Charger runs from 5V, with VSS on ground", test: c => c.is({ "U2.VDD": "5V", "U2.VSS": "GND" }) },
  { label: "The cell's + is on VBAT and its − on ground", test: c => c.is({ "U2.VBAT": "BAT", "BT1.+": "BAT", "BT1.−": "GND" }) },
  { label: "R3 sets a current of 100 to 250 mA", test: c => c.net("U2.PROG") === "PROG" && c.between("resistor", "PROG", "GND").some(r => between(1000 / c.value(r.id), 0.1, 0.25)),
    now: c => { const r = c.between("resistor", "PROG", "GND")[0]; return r ? fmt.amps(1000 / c.value(r.id)) : undefined; } },
  { label: "One capacitor on 5V and one on BAT, both to ground", test: c => c.between("capacitor", "5V", "GND").length === 1 && c.between("capacitor", "BAT", "GND").length === 1 },
];
const chargeDone = wire({ U2: "VDD=5V VSS=GND VBAT=BAT PROG=PROG", BT1: "+=BAT −=GND", R3: "1=PROG 2=GND", C1: "1=5V 2=GND", C2: "1=BAT 2=GND" }, { R3: 4700 });
const curve: Demo = {
  label: "Charging a lithium cell", tip: "Blue shows the fraction of initial current. Red shows volts. These example rates are for comparison only.",
  controls: [{ kind: "slider", id: "i", label: "Charging current", min: 50, max: 500, step: 10, start: 200, show: v => fmt.amps(v / 1000) }, { kind: "choice", id: "cap", label: "Cell", options: ["250 mAh", "500 mAh", "1000 mAh"], start: 1 }],
  plot: v => {
    const cap = [250, 500, 1000][v.cap], t1 = (0.8 * cap) / v.i, tau = (0.2 * cap) / v.i, max = 6;
    const at = (t: number) => (t < t1 ? { v: 3.4 + 0.8 * Math.pow(t / t1, 0.7), i: 1 } : { v: 4.2, i: Math.exp(-(t - t1) / tau) });
    const ts = [...Array(121)].map((_, k) => (k / 120) * max);
    return { title: "Voltage and current while charging", x: { max, label: "Hours", ticks: [[0, "0"], [2, "2 h"], [4, "4 h"], [6, "6 h"]] }, y: { max: 4.6, ticks: [[0, "0"], [1, "100%"], [3, "3 V"], [4.2, "4.2 V"]] },
      lines: [{ label: "Cell voltage", tone: "coral", pts: ts.map(t => [t, at(t).v]) }, { label: `Current fraction (1 = ${fmt.amps(v.i / 1000)})`, tone: "blue", pts: ts.map(t => [t, at(t).i]) }] };
  },
  readouts: (_s, _b, v) => { const cap = [250, 500, 1000][v.cap]; return [{ label: "Compared to its size", value: `${(v.i / cap).toFixed(1)}C` }, { label: "Full after about", value: `${((1.4 * cap) / v.i).toFixed(1)} h` }]; },
};

// ---- Power path ----
const path = (usb: boolean, fet: "right" | "wrong" | "none", o: Partial<Part> = {}): Board => board(5, 4, [
  part("battery", "0,3 0,2", 5, { ...lock, name: "5 V" }), part("switch", "0,2 0,1", 0, { ...lock, closed: usb, name: "USB plug" }), w("0,1 0,0"),
  part("diode", "0,0 1,0", 1, lock), w("1,0 4,0"), part("resistor", "4,0 4,1", 47, { ...lock, id: "Gadget" }), w("4,1 4,3"), w("0,3 4,3"),
  part("battery", "2,3 2,2", 3.7, { ...lock, name: "Cell 3.7 V" }),
  fet === "none" ? [] : [part("pmos", fet === "right" ? "2,0 2,2" : "2,2 2,0", 0, o), ...wires("0,1 1,1 2,1", o), part("resistor", "1,1 1,2", 100000, o), ...wires("1,2 1,3", o)],
], { gnd: [0, 3], rating: 1 });
const pathChecks = [
  { label: "USB plugged in: the gadget gets at least 4.4 V", test: (c: Ctx) => c.of("pmos").length > 0 && c.when({ SW1: { closed: true } }).across("Gadget") >= 4.4,
    now: (c: Ctx) => sayNum(c.when({ SW1: { closed: true } }).across("Gadget"), fmt.volts) },
  { label: "USB plugged in: nothing flows in or out of the cell", test: (c: Ctx) => c.of("pmos").length > 0 && c.when({ SW1: { closed: true } }).amps("BT2") < 0.001,
    now: (c: Ctx) => sayNum(c.when({ SW1: { closed: true } }).amps("BT2"), fmt.amps) },
  { label: "USB unplugged: the gadget gets at least 3.6 V", test: (c: Ctx) => c.when({ SW1: { closed: false } }).across("Gadget") >= 3.6,
    now: (c: Ctx) => sayNum(c.when({ SW1: { closed: false } }).across("Gadget"), fmt.volts) },
];

// ---- Runtime ----
const IDLE = [40, 2, 0.05];
function day(v: Record<string, number>) {
  const play = (40 / 60) * (45 + 0.35 * v.light), radio = ((24 * 60) / v.sync) * (5 / 3600) * 120, idle = (24 - 40 / 60) * IDLE[v.idle];
  return { play, radio, idle, total: play + radio + idle, days: (500 * 0.85) / (play + radio + idle) };
}
const runtime = (label: string, tip: string): Demo => ({
  label, tip,
  controls: [
    { kind: "slider", id: "light", label: "Screen brightness", min: 10, max: 100, step: 10, start: 60, show: v => `${v}%` },
    { kind: "slider", id: "sync", label: "Uses Wi-Fi every", min: 5, max: 240, step: 5, start: 60, show: v => (v < 60 ? `${v} min` : `${+(v / 60).toFixed(1)} h`) },
    { kind: "choice", id: "idle", label: "Between uses", options: ["Stays awake", "Light sleep", "Deep sleep"], start: 0 },
  ],
  bars: (_s, _b, v) => { const d = day(v), max = Math.max(d.play, d.radio, d.idle); return [{ label: "Playing, 40 min a day", value: d.play, max, show: `${d.play.toFixed(0)} mAh`, tone: "coral" }, { label: "Wi-Fi", value: d.radio, max, show: `${d.radio.toFixed(0)} mAh`, tone: "blue" }, { label: "Doing nothing", value: d.idle, max, show: `${d.idle.toFixed(d.idle < 10 ? 1 : 0)} mAh`, tone: "yellow" }]; },
  readouts: (_s, _b, v) => [{ label: "500 mAh lasts", value: day(v).days < 1.5 ? `${(day(v).days * 24).toFixed(0)} h` : `${day(v).days.toFixed(1)} days` }],
});
const tune = (x: Omit<TuneExercise, "kind">): TuneExercise => ({ kind: "tune", ...x });

export const module4: Module = {
  id: "power", title: "Power: USB-C, battery and 3.3 V", tone: "mint",
  lessons: [
    {
      id: "usb-c", title: "Getting 5 V from USB-C", minutes: 13,
      board: "One USB-C port handles three jobs on your gadget: powering it, charging the battery, and loading new code.",
      read: [
        { p: "A full USB-C socket has 24 tiny metal contacts, which can look crowded. Our simpler view groups pins that do the same job: **VBUS** brings in 5 V, **GND** is ground, **D+** and **D−** carry data, and two helper pins — **CC1** and **CC2** — handle the handshake." },
        { p: "Think of a USB-C charger like a polite waiter who won't pour your drink until you raise your hand. Plug in a blank board and the charger gives **0 V**. Your board raises its hand by putting a **5.1 kΩ resistor from each CC pin to ground**, which tells the charger: “I'm a device — please turn on 5 V!”" },
        { figure: "usbc" },
        { p: "Why two resistors? Because a USB-C plug fits either way up! Inside the cable, only one of the two CC wires runs through, and since your board can't guess which way you plugged it in, both CC1 and CC2 need a resistor." },
        { p: "Each pin also needs **its own** resistor — never share one between both, because smart cables have a chip inside that uses the spare CC pin, and tying both pins together breaks that handshake." },
        { p: "On plain USB 2.0, stay under 100 mA until the computer accepts your device, then stay within what it allows (up to 500 mA). Those 5.1 kΩ resistors only ask for 5 V — to safely pull more (like 1.5 A or 3 A), your hardware must read the charger's current signal on CC." },
        { h: "The data pair" },
        { p: "Because the plug fits both ways up, join both D+ socket pins together and both D− socket pins together (keeping the two groups apart). The ESP32-S3 speaks USB directly: **D−** goes to **GPIO19** and **D+** goes to **GPIO20**." },
        { p: "These two wires work as a **differential pair** — imagine two people walking side by side shouting exact opposite numbers. Any outside noise hits both wires equally, so when the chip compares the difference between them, the noise cancels right out! On the PCB, you run them side by side." },
        { p: "Your fingers can zap a plug with thousands of volts of static electricity. A tiny **ESD diode** (electrostatic discharge helper) sits right next to the socket like a lightning rod, sending static safely to ground before it reaches the chip. Espressif also suggests a 22 Ω or 33 Ω series resistor on each data line near the ESP32, which we leave out of this wiring puzzle." },
      ],
      predict: [
        { ask: "You leave out both CC resistors and plug the board into a USB-C charger with a USB-C cable. What does the board get?", options: ["5 V as usual", "Nothing", "20 V"], answer: 1, why: "Nobody raised a hand to ask for power, so the charger keeps VBUS off. Old USB-A chargers always push 5 V blindly, which is why people often miss this bug until they try a USB-C charger!", figure: "usbc" },
        { ask: "Could both CC pins share one 5.1 kΩ resistor to save a part?", options: ["Yes, it's the same thing", "No, some cables would stop working"], answer: 1, why: "Simple cables won't mind, but smart USB-C cables with chips inside get confused and shut off power. A famous small computer shipped with this exact mistake in 2019.", figure: "usbc" },
      ],
      build: {
        kind: "nets", title: "Wire the socket", goal: "Model the USB connections for **5 V** and data. Assume the load stays within the permitted USB current.",
        parts: usbParts, nets: ["5V", "GND", "CC1", "CC2", "USB_P", "USB_N"], start: { nets: {}, values: { R1: 1000, R2: 10000 } }, checks: usbChecks,
        hints: ["Start with 5V and GND. Then give CC1 and CC2 a name each, and hang one resistor on each name.", "R1 goes from CC1 to GND and R2 from CC2 to GND, both 5.1 kΩ. D+ and GPIO20 are USB_P. D− and GPIO19 are USB_N."],
        solution: usbDone,
        after: "You just wired using named nets — the exact same way KiCad works instead of dragging messy lines across a page. Before making a real board, remember to add ESD protection, the series data resistors, and check your socket's exact pin order.",
      },
      debug: {
        kind: "nets", title: "Works with some cables", goal: "This board starts with one cable but not with another, and the computer never sees it. There are **two** mistakes.",
        parts: usbParts, nets: ["5V", "GND", "CC1", "CC2", "USB_P", "USB_N"], checks: usbChecks,
        start: wire({ J1: "VBUS=5V GND=GND CC1=CC1 CC2=CC1 D+=USB_N D−=USB_P", U1: pinWiring(usb) + " GND=GND", R1: "1=CC1 2=GND", R2: "1=CC2 2=GND" }, { R1: 5100, R2: 5100 }),
        hints: ["How many CC names are in use? And follow D+ from the socket to the chip.", "CC2 is on the CC1 net, so both share R1 while R2 hangs loose. Move it to CC2. D+ and D− are swapped: D+ belongs on USB_P."],
        solution: usbDone,
        after: "Swapping D+ and D− is one of the most common first-board slip-ups. Nothing sparks or burns — the computer simply acts like nothing is plugged in.",
      },
      recap: ["Without CC resistors, a USB-C charger stays off.", "Give CC1 and CC2 their own separate 5.1 kΩ resistors to ground.", "On the ESP32-S3, D− connects to GPIO19 and D+ to GPIO20."],
      book: [{ section: "3.1", title: "Wires, Cables, and Connectors" }, { section: "4.5", title: "Transient Voltage Suppressors" }],
    },
    {
      id: "regulator", title: "A steady 3.3 V", minutes: 14,
      board: "USB gives 5 V and a lithium cell wanders from 4.2 V down to 3 V, yet the ESP32 wants a rock-steady 3.3 V. How do we hold it steady without wasting the battery?",
      read: [
        { p: "You met the regulator earlier: a chip that turns a higher, unsteady voltage into a calm lower one. The simplest kind is a **linear regulator**. Picture a smart finger pinching a garden hose, changing its grip thousands of times a second so the output pressure stays locked at 3.3 V." },
        { p: "Because it only pinches the flow, it can only **lower** voltage, never lift it up. It also needs a little spare room to work: the input voltage must stay above 3.3 V by at least its **dropout voltage**. Think of walking under a doorway — some regulators need lots of headroom, while an **LDO** (low-dropout regulator) needs very little." },
        { demo: {
          label: "Two regulators, one battery", tip: "Let the battery run down and compare.",
          controls: [{ kind: "slider", id: "v", label: "Input", min: 3, max: 5, step: 0.1, start: 5, show: fmt.volts }, { kind: "choice", id: "d", label: "Dropout voltage", options: ["1.1 V", "0.25 V"], start: 0 }],
          make: v => plainLdo(v.v, [1.1, 0.25][v.d], 33),
          bars: s => { const o = s.volts.get("3,0") ?? 0, h = s.watts.get("U1")!; return [{ label: "Output", value: o, max: 3.4, show: fmt.volts(o), tone: "coral" }, { label: "Heat in the regulator", value: Math.max(0, h), max: 0.2, show: fmt.watts(h), tone: "yellow" }]; },
        } },
        { p: "Compare the two in the demo. A 1.1 V dropout regulator needs at least 4.4 V in to give 3.3 V out — fine on USB, useless on a 4.2 V battery! A 0.25 V LDO holds a steady 3.3 V all the way down to 3.55 V. Below that, the output slides down with the battery, hitting the ESP32's 3.0 V lower limit around 3.25 V (keep in mind small extra losses in wires and switches too)." },
        { p: "An LDO also needs **a capacitor at its input and another at its output**, placed close to its legs. Without them, its fast self-adjusting loop can start wobbling up and down on its own — called **oscillating**. Datasheets usually ask for 1 µF to 10 µF." },
        { h: "How much current?" },
        { p: "The ESP32's radio takes sudden gulps, so Espressif asks for a 3.3 V supply that can give **at least 500 mA** — plus extra room for your screen and buzzer." },
        { p: "Remember that a linear regulator turns every extra volt into heat, like riding bike brakes downhill. A **buck converter** is a **switching regulator** that works smarter: it flips a switch on and off very fast — like pulsing a tap into a bucket — and uses a coil and capacitors to smooth the pulses into 3.3 V with far less heat. A **buck-boost converter** can even lift voltage up when the battery dips below 3.3 V. We use a simple LDO here to keep your first board clean and easy." },
        { demo: {
          label: "Buck converter vs. LDO heat (3.3 V out)", tip: "Raise the input voltage and compare how much heat each one wastes.",
          controls: [
            { kind: "slider", id: "vin", label: "Input voltage", min: 3.7, max: 12, step: 0.1, start: 5, show: fmt.volts },
            { kind: "slider", id: "ma", label: "Load current", min: 50, max: 500, step: 50, start: 300, show: v => `${v} mA` },
          ],
          plot: v => {
            const on = Math.min(1, 3.3 / v.vin);
            const pts: [number, number][] = [];
            for (let k = 0; k < 5; k++) {
              pts.push([k, v.vin], [k + on, v.vin], [k + on, 0], [k + 1, 0]);
            }
            return {
              title: "Buck switch waveform smoothed to 3.3 V",
              x: { max: 5, label: "Switching cycles", ticks: [[0, "0"], [2.5, "2.5"], [5, "5"]] },
              y: { max: 12.5, ticks: [[0, "0 V"], [3.3, "3.3 V"], [12, "12 V"]] },
              lines: [
                { label: "Chopped input", tone: "blue", pts },
                { label: "Smoothed 3.3 V", tone: "coral", dash: true, pts: [[0, 3.3], [5, 3.3]] },
              ],
            };
          },
          bars: (_s, _b, v) => {
            const amps = v.ma / 1000;
            const ldoW = Math.max(0, (v.vin - 3.3) * amps);
            const buckW = (3.3 * amps) * (1 / 0.88 - 1);
            return [
              { label: "LDO wasted heat", value: ldoW, max: 4.5, show: fmt.watts(ldoW), tone: "coral" },
              { label: "Buck wasted heat (~88% eff.)", value: buckW, max: 4.5, show: fmt.watts(buckW), tone: "yellow" },
            ];
          },
          readouts: (_s, _b, v) => [
            { label: "Switch on-time", value: `${Math.round((3.3 / v.vin) * 100)}%` },
            { label: "LDO efficiency", value: `${Math.round((3.3 / v.vin) * 100)}%` },
          ],
        } },
      ],
      predict: [
        { ask: "The cell is down to 3.6 V. The regulator needs 1.1 V of dropout. What comes out?", options: ["3.3 V", "About 2.5 V", "Nothing"], answer: 1, why: "It always loses at least its 1.1 V headroom: 3.6 − 1.1 = 2.5 V, which is way too low to keep an ESP32 awake.",
          show: { label: "3.6 V into a 1.1 V-dropout regulator", make: () => plainLdo(3.6, 1.1, 33), readouts: s => [{ label: "Output", value: fmt.volts(s.volts.get("3,0") ?? 0) }] } },
        { ask: "Same load, same 3.3 V output. When does the regulator run hotter?", options: ["On USB, at 5 V", "On the cell, at 3.7 V", "No difference"], answer: 0, why: "It burns off the extra volts as heat. On USB it has to drop 1.7 V (170 mW at 100 mA), while on a 3.7 V cell it only drops 0.4 V (40 mW).",
          show: { label: "The same load from two inputs", controls: [{ kind: "choice", id: "v", label: "Input", options: ["Cell, 3.7 V", "USB, 5 V"], start: 0 }], make: v => plainLdo([3.7, 5][v.v], 0.25, 33), readouts: s => [{ label: "Heat", value: fmt.watts(s.watts.get("U1")!) }] } },
      ],
      build: {
        title: "Your 3.3 V supply", goal: "Turn 5 V into a steady **3.3 V** for the load, with at least **1 µF** at both input and output.",
        start: board(5, 4, [part("battery", "0,2 0,1", 5, { ...lock, name: "5 V" }), w("0,1 0,0 1,0"), w("0,2 0,3 4,3"), part("resistor", "4,0 4,1", 33, { ...lock, id: "Load" }), w("4,1 4,3")], { gnd: [0, 3], rating: 1, time: { dt: 1e-4, speed: 0.02 } }),
        kit: [{ type: "wire" }, { type: "ldo", values: [0.25] }, { type: "capacitor", values: [1e-8, 1e-7, 1e-6, 1e-5] }], checks: ldoChecks(5),
        hints: ["The regulator goes along the top: IN on the 5 V side, OUT towards the load. Its middle leg goes down to ground.", "Place it from the second to the fourth pad of the top row. Then one capacitor from IN to ground and one from OUT to ground, 1 µF or more. If IN is on the right, flip it."],
        solution: ldo(5, "5 V", 0.25, [1e-6, 1e-6]),
        after: "IN, GND, OUT, plus two capacitors — this is probably the most copied circuit in electronics, and it goes straight onto your board.",
      },
      debug: {
        title: "Fine on USB, dead on battery", goal: "On 5 V this supply worked. On a cell at **3.6 V** the ESP32 won't start. There's also a part missing. Fix both.",
        start: ldo(3.6, "Cell 3.6 V", 1.1, [1e-6, null]), kit: [{ type: "wire" }, { type: "ldo", values: [0.25, 1.1] }, { type: "capacitor", values: [1e-8, 1e-7, 1e-6, 1e-5] }], checks: ldoChecks(3.6),
        hints: ["Tap the regulator. How much extra voltage does it need?", "Change the regulator to the one that needs only 0.25 V. Then add a 1 µF capacitor from its output down to ground."],
        solution: ldo(3.6, "Cell 3.6 V", 0.25, [1e-6, 1e-6]),
        after: "Running out of dropout headroom is a classic reason boards work fine on USB and die on battery. Always check that your lowest input stays above output plus dropout.",
      },
      recap: ["Input voltage must stay above output plus dropout headroom.", "Always place input and output capacitors right next to the regulator.", "Size the 3.3 V supply for at least 500 mA for an ESP32."],
      book: [{ section: "11.1", title: "Voltage-Regulator ICs" }, { section: "11.8", title: "Switching Regulator Supplies (Switchers)" }],
    },
    {
      id: "charging", title: "Lithium cells and charging", minutes: 15,
      board: "Our gadget uses a protected single-cell lithium-ion pack made for 4.20 V charging. Always match the charger to the exact battery pack before building.",
      read: [
        { p: "A lithium cell packs huge energy into a tiny pouch. The label usually says “3.7 V”, which is just its halfway voltage: it sits at **4.2 V when full** and drops to around **3.0 V when empty**. Treat those as example numbers and always check your pack's allowed voltage, current, and temperature limits." },
        { warn: "Lithium packs store serious energy. Never short, poke, crush, or overheat one, and never charge a puffy or swollen cell. Always buy a pack with a **built-in protection board** (for overcharge, over-discharge, and shorts). Follow its charging rules, keep an eye on it while charging, and in anything for kids keep the battery inside a closed case that needs a tool to open." },
        { p: "To talk about charging speed fairly across battery sizes, engineers use **C-rate** — how many full tanks per hour. Charging a 500 mAh cell at 500 mA is **1C** (roughly one hour), and at 250 mA it is **0.5C** (about two hours). Suppose our example pack allows up to 250 mA — never guess a safe speed from size alone; check the pack's own rules." },
        { p: "Think of filling a water bottle from a tap: you don't blast full pressure right to the rim or it splashes everywhere! A lithium charger uses two main steps (after a gentle wake-up trickle if the cell is super empty): first **constant current** (filling steadily while voltage climbs), then **constant voltage** at 4.2 V (holding the top voltage while the flow naturally slows to a trickle until the charger clicks off)." },
        { demo: curve },
        { p: "A small **charger chip** handles all of this for you. For a 4.20 V cell, pick the **4.20 V version** of the MCP73831 (other versions charge higher and would overcharge this pack!). One resistor on its **PROG** pin tells it how much charging current to allow:" },
        { formula: "I = 1000 V ÷ R", say: "10 kΩ sets 100 mA, 4.7 kΩ sets 213 mA, and 2 kΩ sets 500 mA (its max)." },
        { p: "Give it a 4.7 µF capacitor at both its input and the battery pin. One catch to know: this tiny chip protects itself from overheating, but it cannot feel the battery's temperature. For real builds, use a charger setup that also watches the pack's temperature limits." },
      ],
      predict: [
        { ask: "A 250 mAh cell is charged at 500 mA. How fast is that?", options: ["0.5C", "1C", "2C"], answer: 2, why: "500 mA is double its 250 mAh size, so that's 2C — trying to fill two tanks per hour! Only charge that fast if the pack clearly allows it.", figure: "chargeRate" },
        { ask: "Near the end of charging, the current gets smaller and smaller. Why?", options: ["The charger is overheating", "The cell has reached 4.2 V, so only a trickle fits in", "The USB port gives up"], answer: 1, why: "The charger holds the tap steady at 4.2 V. As the cell's own voltage climbs right up to 4.2 V, there is almost no pressure difference left to push charge in — just like a nearly full capacitor.", show: { label: "A cell fills like a big capacitor", tip: "Watch the current fade.", make: () => board(4, 4, [part("battery", "0,2 0,1", 4.2, { name: "Charger 4.2 V" }), wires("0,1 0,0"), part("switch", "0,0 1,0", 0, { closed: true }), part("resistor", "1,0 2,0", 1000), wires("2,0 2,1"), part("capacitor", "2,1 2,2", 1e-3), wires("2,2 2,3 0,3 0,2")], { gnd: [0, 3], time: { dt: 2e-3, speed: 1 } }), scope: { pads: [{ at: [2, 1], label: "Cell" }], seconds: 8, volts: 4.2 }, readouts: s => [{ label: "Current", value: fmt.amps(s.amps.get("R1")!) }] } },
      ],
      build: {
        kind: "nets", title: "Charger block", goal: "Assume a 5 V source rated for this load. Wire the 4.20 V charger for our **500 mAh** pack and choose R3 so it charges at **100 to 250 mA**.",
        parts: chargeParts, nets: ["5V", "GND", "BAT", "PROG"], start: { nets: {}, values: { R3: 2000 } }, checks: chargeChecks,
        hints: ["VDD is the supply input and VSS is another name for ground. The current is 1000 V ÷ R3.", "VBAT and the cell's + share the BAT net. R3 goes from PROG to GND, 4.7 kΩ or 10 kΩ. C1 goes from 5V to GND and C2 from BAT to GND."],
        solution: chargeDone,
        after: "4.7 kΩ sets 213 mA (~0.4C), and 10 kΩ sets 100 mA (0.2C). Remember to count this charging current in your total USB power budget.",
      },
      debug: {
        kind: "nets", title: "Stop before you plug it in", goal: "You're checking this schematic before ordering. **Three** things are wrong, and one of them is dangerous. Find them on paper.",
        parts: chargeParts, nets: ["5V", "GND", "BAT", "PROG"], checks: chargeChecks,
        start: wire({ U2: "VDD=5V VSS=GND VBAT=BAT PROG=PROG", BT1: "+=GND −=BAT", R3: "1=PROG 2=GND", C1: "1=5V 2=GND", C2: "1=5V 2=GND" }, { R3: 2000 }),
        hints: ["Check the cell's direction first. Then work out the charging current. Then count the capacitors on each net.", "The cell is backwards: + belongs on BAT. R3 = 2 kΩ means 500 mA, too much for this cell, so use 4.7 kΩ. And C2 should be on BAT, not 5V."],
        solution: chargeDone,
        after: "Plugging a lithium cell in backwards can fry the charger and get very hot in seconds. Different battery sellers wire the exact same plastic plug with + and − swapped, so always check with a multimeter before plugging in!",
      },
      recap: ["Match the charger's voltage and stop cutoff to the exact battery pack.", "Follow the pack's charging current and temperature limits.", "Use protected packs and always check + and − with a multimeter first."],
      book: [{ section: "3.2", title: "Batteries" }, { section: "2.15", title: "Combining Batteries" }],
    },
    {
      id: "power-path", title: "USB or battery?", minutes: 15,
      board: "Plug in USB and your gadget should run off the cable while the battery charges quietly. Unplug it, and the battery must take over right away without resetting the chip.",
      read: [
        { p: "You might wonder: why not just tie the gadget, battery, and charger together in one spot? The problem is that the charger waits for the current to drop low so it knows the battery is full — if your running gadget keeps drinking current, it fools the charger into never shutting off!" },
        { p: "Instead, we add an automatic traffic guard called **power sharing** or a **power path**. It lets USB run the gadget directly when plugged in, and hands over to the battery the instant you pull the cord." },
        { figure: "power" },
        { p: "On the USB side, we use a **Schottky diode** — a one-way door letting 5 V flow into the gadget while stopping battery power from leaking back out the USB plug. It costs about 0.3 V, leaving 4.7 V, which is still plenty." },
        { p: "On the battery side, we can't afford to lose 0.3 V because every tenth of a volt counts as battery life. So we use a **P-type MOSFET** instead: it turns on when its gate is LOW, and drops almost zero volts." },
        { p: "Now here is the clever trick: wire that MOSFET's **gate straight to USB 5 V**, with a 100 kΩ pull-down resistor to ground. When USB is plugged in, 5 V pushes the gate HIGH and **locks the battery door shut**, so the cell charges safely on its own. Pull out the USB plug, and the 100 kΩ spring immediately pulls the gate LOW, swinging the battery door wide open! (Because switching takes a tiny moment, check on real hardware that the regulator input stays high enough during the handoff.)" },
        { demo: {
          label: "The whole power path", tip: "Tap the USB plug in and out.", make: () => path(true, "right"),
          readouts: s => [{ label: "Gadget gets", value: fmt.volts(s.volts.get("4,0") ?? 0) }, { label: "From the cell", value: fmt.amps(s.amps.get("BT2")!) }],
        } },
        { p: "Watch out for one hidden trap! Every MOSFET has a built-in one-way side door inside called its **body diode**, which stays active even when the MOSFET is off. In a P-type, it lets current sneak from **drain to source** (and in an N-type, from source to drain)." },
        { p: "That means which way you face it really matters: point the **source (S) toward the gadget** and the **drain (D) toward the battery**. Put it in backwards, and the body diode points straight into the cell — blasting uncontrolled USB power right into your lithium battery!" },
      ],
      predict: [
        { ask: "USB is plugged in. Is the MOSFET between the cell and the gadget on or off?", options: ["On", "Off"], answer: 1, why: "USB holds the gate up at 5 V. A P-type only turns on when its gate is well below its source, so the battery door stays locked shut while USB runs the gadget.", show: { label: "USB plugged in", tip: "Then unplug it.", make: () => path(true, "right"), readouts: s => [{ label: "From the cell", value: fmt.amps(s.amps.get("BT2")!) }] } },
        { ask: "You pull the USB plug. What pulls the gate LOW?", options: ["The ESP32", "The 100 kΩ resistor to ground", "The cell"], answer: 1, why: "Once USB unplugs, the wire would float at 5 V without that 100 kΩ pull-down spring pulling it to ground so the battery can take over.", show: { label: "USB unplugged", make: () => path(false, "right"), readouts: s => [{ label: "Gate", value: fmt.volts(s.volts.get("2,1") ?? 0) }, { label: "Gadget gets", value: fmt.volts(s.volts.get("4,0") ?? 0) }] } },
      ],
      build: {
        title: "Automatic switch-over", goal: "Add the MOSFET so the cell feeds the gadget **only when USB is unplugged**. Tap the USB plug to test both cases.",
        start: path(true, "none"), kit: [{ type: "wire" }, { type: "pmos" }, { type: "resistor", values: [100000] }], checks: pathChecks,
        hints: ["The MOSFET goes between the cell's + and the top line. Where must S point? And what should its gate watch?", "Put it in the third column with S at the top. Wire its middle leg left to the USB side, just above the plug. Then 100 kΩ from that wire down to ground."],
        solution: path(true, "right"),
        after: "That handles both steady states cleanly. When you build the real board, check the voltage dip while unplugging under full load to make sure the ESP32 doesn't blink and reset.",
      },
      debug: {
        title: "The cell gets warm", goal: "On USB, this board pushes a big uncontrolled current **into the cell**. Tap the cell with USB plugged in, compare with USB unplugged, and fix it before something burns.",
        start: path(true, "wrong"), kit: [{ type: "wire" }, { type: "pmos" }, { type: "resistor", values: [100000] }], checks: pathChecks,
        hints: ["Tap the cell with USB plugged in. Current is flowing the wrong way. What's between the top line and the cell?", "The MOSFET is upside down, so its body diode points at the cell. Select it and flip it, with S at the top."],
        solution: path(true, "right"),
        after: "Because the body diode is hidden inside the part, a backwards MOSFET looks fine from outside while quietly pushing power backward into the battery. Always double-check which side S and D face.",
      },
      recap: ["USB feeds the gadget through a Schottky diode; the battery uses a P-type MOSFET.", "Tie the gate to USB 5 V with a 100 kΩ pull-down to ground so the battery takes over on its own.", "Watch the hidden body diode: Source (S) faces the gadget, Drain (D) faces the cell."],
      book: [{ section: "4.3", title: "Transistors" }, { section: "4.2", title: "Diodes" }],
    },
    {
      id: "runtime", title: "How long will it last?", minutes: 11,
      board: "Whether your gadget dies by bedtime or lasts two weeks depends far more on what it does while sitting idle than on buying a giant battery.",
      read: [
        { p: "Planning battery life is just like budgeting money: skipping one fancy coffee won't save you if a forgotten bill takes money out of your account every hour of the day!" },
        { p: "To guess how long a battery will last, list each thing your gadget does (playing, using Wi-Fi, sitting idle). Multiply each one's current (mA) by its hours per day, add them up, and divide your battery's mAh by that daily total." },
        { p: "Look at the huge gap between modes on an ESP32-S3: sitting awake doing nothing still burns about 40 mA. In **light sleep**, it drops to 1–2 mA. In **deep sleep**, almost the whole chip shuts off — a careful board sips under 0.1 mA while waiting for a timer or button press to wake it up." },
        { demo: runtime("A day in the life of your gadget", "Start with what it does between uses.") },
        { p: "Treat this number as a rough guide. We only count 85% of the battery's label because the very last bit of charge sits too low for the regulator to use." },
        { h: "Watch the quiet drains" },
        { p: "Once your chip goes into deep sleep, tiny round-the-clock leaks matter most — an always-on LED, a low-value battery divider, or a thirsty regulator burning 5 mA just to stay on. When shopping for a regulator, check its **quiescent current** (the small current it uses just to run itself). Good low-power ones need only a few microamps." },
      ],
      predict: [
        { ask: "A gadget draws 40 mA all the time from a 500 mAh cell. How long does it last?", options: ["About half a day", "About 5 days", "About 2 weeks"], answer: 0, why: "500 mAh ÷ 40 mA = 12.5 hours — barely half a day! Keeping the chip awake burns through a small battery fast.", show: { label: "A steady 40 mA load", make: () => board(4, 4, [part("battery", "0,2 0,1", 3.7, { name: "500 mAh cell" }), wires("0,1 0,0 3,0 3,1"), part("resistor", "3,1 3,2", 92.5, { id: "Gadget" }), wires("3,2 3,3 0,3 0,2")], { rating: 1 }), readouts: s => [{ label: "Draws", value: fmt.amps(s.amps.get("BT1")!) }, { label: "Lasts about", value: `${(500 / (s.amps.get("BT1")! * 1000)).toFixed(1)} h` }] } },
        { ask: "It now sleeps 23 hours a day at 0.05 mA, and draws 60 mA for the other hour. What uses most of the cell?", options: ["The long sleep", "The one hour awake"], answer: 1, why: "23 hours × 0.05 mA = just 1.15 mAh all day, while 1 hour × 60 mA = 60 mAh. Once sleep is tiny, your next savings come from trimming awake power.", figure: "power" },
      ],
      build: tune({
        title: "Make it last a week", goal: "Get at least **7 days** from the 500 mAh cell, with the screen at **50% or brighter** and fresh data at least **every 2 hours**.",
        demo: runtime("Your settings", "40 minutes of play a day is fixed."), start: { light: 100, sync: 15, idle: 0 },
        checks: [
          { label: "Lasts at least 7 days", test: v => day(v).days >= 7, now: v => `${day(v).days.toFixed(1)} days` },
          { label: "Screen at 50% or more", test: v => v.light >= 50, now: v => `${v.light}%` },
          { label: "Wi-Fi at least every 2 hours", test: v => v.sync <= 120, now: v => (v.sync < 60 ? `${v.sync} min` : `${+(v.sync / 60).toFixed(1)} h`) },
        ],
        hints: ["Which bar is the longest? Deal with that one first.", "Choose deep sleep. Then use Wi-Fi every hour or so, and set the screen to around 60%."],
        solution: { light: 60, sync: 60, idle: 2 },
        after: "Deep sleep alone turned hours into days. Only after plugging that leak do screen brightness and Wi-Fi gaps start to matter.",
      }),
      debug: tune({
        title: "Empty every other morning", goal: "This gadget already uses sleep, but it needs charging every few days. You want **at least 7 days**, without touching the screen, which must stay at **80%**.",
        demo: runtime("As delivered", "Read the bars before you change anything."), start: { light: 80, sync: 5, idle: 1 },
        checks: [
          { label: "Lasts at least 7 days", test: v => day(v).days >= 7, now: v => `${day(v).days.toFixed(1)} days` },
          { label: "Screen stays at 80%", test: v => v.light === 80, now: v => `${v.light}%` },
        ],
        hints: ["Two bars are longer than they need to be.", "Wi-Fi every 5 minutes costs as much as all the playing. Make it once an hour or less often, and go from light to deep sleep."],
        solution: { light: 80, sync: 90, idle: 2 },
        after: "2 mA in light sleep sounds tiny, until you multiply it by 23 hours a day (46 mAh!). Small leaks running nonstop add up fast.",
      }),
      recap: ["Battery life = battery mAh ÷ daily mAh used across all modes.", "Put the chip into deep sleep whenever nothing is happening.", "Hunt down quiet 24/7 leaks: thirsty regulators, small dividers, and always-on LEDs."],
      book: [{ section: "3.2", title: "Batteries" }],
    },
  ],
};
