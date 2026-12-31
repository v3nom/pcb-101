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
      board: "One socket does three jobs on your gadget: it powers it, charges it, and loads new code.",
      read: [
        { p: "A full-featured USB-C socket has 24 contacts. This simplified drawing groups the ones that do the same job. **VBUS** carries 5 V. **GND** is ground. **D+** and **D−** carry data. And two small ones, **CC1** and **CC2**, do the talking." },
        { p: "A USB-C charger gives **nothing** until something asks. Your board asks with a resistor of **5.1 kΩ from each CC pin to ground**. That tells the charger: I'm a device, and I'd like 5 V." },
        { figure: "usbc" },
        { p: "Why two? The plug fits either way up, and its cable joins only one of the two CC pins. Your board can't know which, so both need a resistor. Each needs **its own**: some cables have a chip inside that uses the other pin, and a shared resistor confuses the charger." },
        { p: "On default USB 2.0 power, stay within 100 mA until the computer accepts your configuration, then within what it grants, up to 500 mA. The resistors identify your board. To draw more, hardware must detect and respect a higher current advertised on CC, such as 1.5 A or 3 A." },
        { h: "The data pair" },
        { p: "On a reversible USB 2.0 socket join both D+ contacts together and both D− contacts together. Keep the two groups separate. The ESP32-S3 speaks USB by itself. **D−** goes to **GPIO19** and **D+** to **GPIO20**. The two wires carry opposite signals, so noise that hits both cancels out. That's called a **differential pair**, and on the PCB they run side by side." },
        { p: "Fingers carry static electricity, thousands of volts of it. A tiny **ESD diode** at the socket leads it to ground before it reaches a chip. ESD stands for electrostatic discharge. Use protection rated for USB data. Espressif also recommends a 22 or 33 Ω series resistor in each data line close to the ESP32. We leave these parts out of the wiring puzzle." },
      ],
      predict: [
        { ask: "You leave out both CC resistors and plug the board into a USB-C charger with a USB-C cable. What does the board get?", options: ["5 V as usual", "Nothing", "20 V"], answer: 1, why: "Nothing asked for power, so the charger stays off. With an old USB-A charger it would work, which makes this mistake easy to miss.", figure: "usbc" },
        { ask: "Could both CC pins share one 5.1 kΩ resistor to save a part?", options: ["Yes, it's the same thing", "No, some cables would stop working"], answer: 1, why: "It works with simple cables, then fails with better ones. A well-known small computer shipped with exactly this mistake in 2019.", figure: "usbc" },
      ],
      build: {
        kind: "nets", title: "Wire the socket", goal: "Model the USB connections for **5 V** and data. Assume the load stays within the permitted USB current.",
        parts: usbParts, nets: ["5V", "GND", "CC1", "CC2", "USB_P", "USB_N"], start: { nets: {}, values: { R1: 1000, R2: 10000 } }, checks: usbChecks,
        hints: ["Start with 5V and GND. Then give CC1 and CC2 a name each, and hang one resistor on each name.", "R1 goes from CC1 to GND and R2 from CC2 to GND, both 5.1 kΩ. D+ and GPIO20 are USB_P. D− and GPIO19 are USB_N."],
        solution: usbDone,
        after: "You've just worked the way KiCad does: no long lines, just matching names. Before layout, add the protection and series resistors and check the actual socket pinout.",
      },
      debug: {
        kind: "nets", title: "Works with some cables", goal: "This board starts with one cable but not with another, and the computer never sees it. There are **two** mistakes.",
        parts: usbParts, nets: ["5V", "GND", "CC1", "CC2", "USB_P", "USB_N"], checks: usbChecks,
        start: wire({ J1: "VBUS=5V GND=GND CC1=CC1 CC2=CC1 D+=USB_N D−=USB_P", U1: pinWiring(usb) + " GND=GND", R1: "1=CC1 2=GND", R2: "1=CC2 2=GND" }, { R1: 5100, R2: 5100 }),
        hints: ["How many CC names are in use? And follow D+ from the socket to the chip.", "CC2 is on the CC1 net, so both share R1 while R2 hangs loose. Move it to CC2. D+ and D− are swapped: D+ belongs on USB_P."],
        solution: usbDone,
        after: "Swapped data lines are one of the most common first-board mistakes. Nothing breaks, the computer just stays silent.",
      },
      recap: ["No CC resistors, no power from USB-C.", "Each CC pin needs its own 5.1 kΩ to ground.", "On the ESP32-S3, D− is GPIO19 and D+ is GPIO20."],
      book: [{ section: "3.1", title: "Wires, Cables, and Connectors" }, { section: "4.5", title: "Transient Voltage Suppressors" }],
    },
    {
      id: "regulator", title: "A steady 3.3 V", minutes: 14,
      board: "USB gives 5 V and the cell anything from 3 to 4.2 V, and the ESP32 normally runs on 3.3 V. How much of the cell can we use?",
      read: [
        { p: "You met the regulator earlier: a chip that turns a higher voltage into a steady lower one. The simple kind is a **linear regulator**. It works like a resistor that adjusts itself many times a second, so its output stays at 3.3 V within its operating limits." },
        { p: "It can only take voltage away. And it needs some to work with: the input must stay above the output by at least the **dropout voltage**. A type that needs only a little is called an **LDO**, for low dropout." },
        { demo: {
          label: "Two regulators, one battery", tip: "Let the battery run down and compare.",
          controls: [{ kind: "slider", id: "v", label: "Input", min: 3, max: 5, step: 0.1, start: 5, show: fmt.volts }, { kind: "choice", id: "d", label: "Dropout voltage", options: ["1.1 V", "0.25 V"], start: 0 }],
          make: v => plainLdo(v.v, [1.1, 0.25][v.d], 33),
          bars: s => { const o = s.volts.get("3,0") ?? 0, h = s.watts.get("U1")!; return [{ label: "Output", value: o, max: 3.4, show: fmt.volts(o), tone: "coral" }, { label: "Heat in the regulator", value: Math.max(0, h), max: 0.2, show: fmt.watts(h), tone: "yellow" }]; },
        } },
        { p: "With 1.1 V dropout, 3.3 V needs an input of at least 4.4 V. That's fine on USB, but a lithium cell never gets there. With 0.25 V dropout, it works down to about 3.55 V. Below that the output follows the input down. In this model, at about 3.25 V in you reach 3.0 V out, the lower operating limit. Allow for voltage lost in the wiring and switch too." },
        { p: "Our regulator needs a **capacitor at its input and its output**, close to its pins. Without them it can start to swing up and down by itself, which is called **oscillating**. The datasheet says how big. 1 µF to 10 µF is typical." },
        { h: "How much current?" },
        { p: "Espressif, the maker of the ESP32, asks for a 3.3 V supply that can give **at least 500 mA**, because of the radio's short bursts. Add your screen and buzzer on top." },
        { p: "A linear regulator wastes the difference as heat. A **buck converter** is a **switching regulator** that steps voltage down. It chops the input quickly and smooths it with a coil and capacitors. Efficiency varies with load. To maintain 3.3 V across the full 3.0 to 4.2 V cell range, a **buck-boost converter** can step voltage up as well as down. Our LDO trades that last bit of battery life for simplicity." },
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
        { ask: "The cell is down to 3.6 V. The regulator needs 1.1 V of dropout. What comes out?", options: ["3.3 V", "About 2.5 V", "Nothing"], answer: 1, why: "It takes away at least 1.1 V: 3.6 − 1.1 = 2.5 V. Too low for an ESP32.",
          show: { label: "3.6 V into a 1.1 V-dropout regulator", make: () => plainLdo(3.6, 1.1, 33), readouts: s => [{ label: "Output", value: fmt.volts(s.volts.get("3,0") ?? 0) }] } },
        { ask: "Same load, same 3.3 V output. When does the regulator run hotter?", options: ["On USB, at 5 V", "On the cell, at 3.7 V", "No difference"], answer: 0, why: "It burns the difference: 1.7 V × 100 mA = 170 mW on USB, but only 0.4 V × 100 mA = 40 mW on the cell.",
          show: { label: "The same load from two inputs", controls: [{ kind: "choice", id: "v", label: "Input", options: ["Cell, 3.7 V", "USB, 5 V"], start: 0 }], make: v => plainLdo([3.7, 5][v.v], 0.25, 33), readouts: s => [{ label: "Heat", value: fmt.watts(s.watts.get("U1")!) }] } },
      ],
      build: {
        title: "Your 3.3 V supply", goal: "Turn 5 V into a steady **3.3 V** for the load, with at least **1 µF** at both input and output.",
        start: board(5, 4, [part("battery", "0,2 0,1", 5, { ...lock, name: "5 V" }), w("0,1 0,0 1,0"), w("0,2 0,3 4,3"), part("resistor", "4,0 4,1", 33, { ...lock, id: "Load" }), w("4,1 4,3")], { gnd: [0, 3], rating: 1, time: { dt: 1e-4, speed: 0.02 } }),
        kit: [{ type: "wire" }, { type: "ldo", values: [0.25] }, { type: "capacitor", values: [1e-8, 1e-7, 1e-6, 1e-5] }], checks: ldoChecks(5),
        hints: ["The regulator goes along the top: IN on the 5 V side, OUT towards the load. Its middle leg goes down to ground.", "Place it from the second to the fourth pad of the top row. Then one capacitor from IN to ground and one from OUT to ground, 1 µF or more. If IN is on the right, flip it."],
        solution: ldo(5, "5 V", 0.25, [1e-6, 1e-6]),
        after: "IN, GND, OUT and two capacitors: this is the most copied circuit in electronics. It's going straight onto your board.",
      },
      debug: {
        title: "Fine on USB, dead on battery", goal: "On 5 V this supply worked. On a cell at **3.6 V** the ESP32 won't start. There's also a part missing. Fix both.",
        start: ldo(3.6, "Cell 3.6 V", 1.1, [1e-6, null]), kit: [{ type: "wire" }, { type: "ldo", values: [0.25, 1.1] }, { type: "capacitor", values: [1e-8, 1e-7, 1e-6, 1e-5] }], checks: ldoChecks(3.6),
        hints: ["Tap the regulator. How much extra voltage does it need?", "Change the regulator to the one that needs only 0.25 V. Then add a 1 µF capacitor from its output down to ground."],
        solution: ldo(3.6, "Cell 3.6 V", 0.25, [1e-6, 1e-6]),
        after: "Dropout is one cause of a board failing on battery. Always compare the lowest input with output plus dropout.",
      },
      recap: ["Input must stay above output plus dropout.", "Capacitors at input and output, right at the pins.", "Plan for at least 500 mA with an ESP32."],
      book: [{ section: "11.1", title: "Voltage-Regulator ICs" }, { section: "11.8", title: "Switching Regulator Supplies (Switchers)" }],
    },
    {
      id: "charging", title: "Lithium cells and charging", minutes: 15,
      board: "This example uses a protected single-cell lithium-ion pack rated for 4.20 V charging. Check the pack and charger together before building.",
      read: [
        { p: "A lithium cell holds a lot of energy in little space. It's called a 3.7 V cell, but that's the average: **4.2 V when full, about 3.0 V when empty**. These are example values. Check the pack's specified charge voltage, discharge cutoff, current limits and allowed temperatures." },
        { warn: "Never short, puncture, crush or overheat a lithium cell, and never charge a swollen one. Use a pack **with a built-in protection circuit** for overvoltage, undervoltage and shorts. Follow its charging instructions, supervise charging, and in anything for children the cell must sit in a closed case that needs a tool to open." },
        { p: "Charging current is compared to the cell's size. Charging a 500 mAh cell at 500 mA is **1C**. At 250 mA it's **0.5C**. Assume our example pack allows at most 250 mA. Capacity alone cannot tell you the safe charging current." },
        { p: "After any low-voltage precharge, there are two main phases. First **constant current**: a steady stream while the voltage climbs. At 4.2 V the charger holds that voltage, **constant voltage**, and the current fades away by itself. The charger stops at its specified current threshold." },
        { demo: curve },
        { p: "A small **charger chip** does all this. For this pack choose the **4.20 V** version of the MCP73831. Other versions charge to higher voltages. A resistor on **PROG** sets the current limit." },
        { formula: "I = 1000 V ÷ R", say: "10 kΩ gives 100 mA, 4.7 kΩ gives 213 mA, and 2 kΩ gives 500 mA, its maximum." },
        { p: "It also wants 4.7 µF at its input and at the cell. Its thermal regulation protects the chip. It cannot measure cell temperature. Use a charging system that enforces the temperature limits specified for the pack." },
      ],
      predict: [
        { ask: "A 250 mAh cell is charged at 500 mA. How fast is that?", options: ["0.5C", "1C", "2C"], answer: 2, why: "500 ÷ 250 = 2, so the rate is 2C. Only use that rate if the pack explicitly permits it.", figure: "chargeRate" },
        { ask: "Near the end of charging, the current gets smaller and smaller. Why?", options: ["The charger is overheating", "The cell has reached 4.2 V, so only a trickle fits in", "The USB port gives up"], answer: 1, why: "The charger holds 4.2 V. As the cell fills up to that voltage, there's less difference left to push current. It's like the capacitor filling through a resistor.", show: { label: "A cell fills like a big capacitor", tip: "Watch the current fade.", make: () => board(4, 4, [part("battery", "0,2 0,1", 4.2, { name: "Charger 4.2 V" }), wires("0,1 0,0"), part("switch", "0,0 1,0", 0, { closed: true }), part("resistor", "1,0 2,0", 1000), wires("2,0 2,1"), part("capacitor", "2,1 2,2", 1e-3), wires("2,2 2,3 0,3 0,2")], { gnd: [0, 3], time: { dt: 2e-3, speed: 1 } }), scope: { pads: [{ at: [2, 1], label: "Cell" }], seconds: 8, volts: 4.2 }, readouts: s => [{ label: "Current", value: fmt.amps(s.amps.get("R1")!) }] } },
      ],
      build: {
        kind: "nets", title: "Charger block", goal: "Assume a 5 V source rated for this load. Wire the 4.20 V charger for our **500 mAh** pack and choose R3 so it charges at **100 to 250 mA**.",
        parts: chargeParts, nets: ["5V", "GND", "BAT", "PROG"], start: { nets: {}, values: { R3: 2000 } }, checks: chargeChecks,
        hints: ["VDD is the supply input and VSS is another name for ground. The current is 1000 V ÷ R3.", "VBAT and the cell's + share the BAT net. R3 goes from PROG to GND, 4.7 kΩ or 10 kΩ. C1 goes from 5V to GND and C2 from BAT to GND."],
        solution: chargeDone,
        after: "With 4.7 kΩ the limit is 213 mA, about 0.4C. With 10 kΩ it is 100 mA, or 0.2C. Include charging in your USB current budget.",
      },
      debug: {
        kind: "nets", title: "Stop before you plug it in", goal: "You're checking this schematic before ordering. **Three** things are wrong, and one of them is dangerous. Find them on paper.",
        parts: chargeParts, nets: ["5V", "GND", "BAT", "PROG"], checks: chargeChecks,
        start: wire({ U2: "VDD=5V VSS=GND VBAT=BAT PROG=PROG", BT1: "+=GND −=BAT", R3: "1=PROG 2=GND", C1: "1=5V 2=GND", C2: "1=5V 2=GND" }, { R3: 2000 }),
        hints: ["Check the cell's direction first. Then work out the charging current. Then count the capacitors on each net.", "The cell is backwards: + belongs on BAT. R3 = 2 kΩ means 500 mA, too much for this cell, so use 4.7 kΩ. And C2 should be on BAT, not 5V."],
        solution: chargeDone,
        after: "A backwards lithium cell can destroy the charger and heat up fast. Battery connectors aren't wired the same by every seller, so measure with a multimeter before you plug one in.",
      },
      recap: ["Match charge voltage and cutoff to the pack.", "Respect the pack’s charge current and temperature limits.", "Use protected cells and check polarity with a meter."],
      book: [{ section: "3.2", title: "Batteries" }, { section: "2.15", title: "Combining Batteries" }],
    },
    {
      id: "power-path", title: "USB or battery?", minutes: 15,
      board: "Plug in the cable and the gadget should run from USB, leaving the cell alone to charge. Pull it out, and the cell must take over without resetting the gadget.",
      read: [
        { p: "The simplest idea is to join the gadget, the cell and the charger in one place. But then the gadget steals charging current, and a load above the stop threshold can keep the charger running after the cell is full. So the two sources need a traffic rule, called **power sharing** or a **power path**." },
        { figure: "power" },
        { p: "From USB, a **Schottky diode** leads to the gadget. Current can flow in from USB, but never back out. It costs about 0.3 V, and with 5 V we can afford that." },
        { p: "From the cell we can't, because every tenth of a volt counts. So there we use a **P-type MOSFET**. It's on when its gate is LOW, and drops almost nothing." },
        { p: "Now the clever part: connect its **gate to the USB 5 V**. With USB plugged in, the gate is HIGH and the cell is cut off. Pull the plug, and a 100 kΩ resistor pulls the gate LOW, so the cell takes over. The transfer takes time. Check that the input to the regulator stays high enough throughout." },
        { demo: {
          label: "The whole power path", tip: "Tap the USB plug in and out.", make: () => path(true, "right"),
          readouts: s => [{ label: "Gadget gets", value: fmt.volts(s.volts.get("4,0") ?? 0) }, { label: "From the cell", value: fmt.amps(s.amps.get("BT2")!) }],
        } },
        { p: "One trap. Every MOSFET has a hidden diode inside, the **body diode**. In a P-type it lets current through from drain to source, even when the MOSFET is off. (In an N-type it's from source to drain.) That's why the direction matters: here the **source (S) goes to the gadget** and the **drain (D) to the cell**. Turned around, the body diode would push USB power into the cell with nothing limiting it." },
      ],
      predict: [
        { ask: "USB is plugged in. Is the MOSFET between the cell and the gadget on or off?", options: ["On", "Off"], answer: 1, why: "Its gate is at 5 V. A P-type is on only when its gate is well below its source, so it's off, and the cell can rest or charge.", show: { label: "USB plugged in", tip: "Then unplug it.", make: () => path(true, "right"), readouts: s => [{ label: "From the cell", value: fmt.amps(s.amps.get("BT2")!) }] } },
        { ask: "You pull the USB plug. What pulls the gate LOW?", options: ["The ESP32", "The 100 kΩ resistor to ground", "The cell"], answer: 1, why: "Nothing drives the gate any more, so without that resistor it would float and stay at 5 V for a while. The ESP32 can't help, since it's about to lose its power.", show: { label: "USB unplugged", make: () => path(false, "right"), readouts: s => [{ label: "Gate", value: fmt.volts(s.volts.get("2,1") ?? 0) }, { label: "Gadget gets", value: fmt.volts(s.volts.get("4,0") ?? 0) }] } },
      ],
      build: {
        title: "Automatic switch-over", goal: "Add the MOSFET so the cell feeds the gadget **only when USB is unplugged**. Tap the USB plug to test both cases.",
        start: path(true, "none"), kit: [{ type: "wire" }, { type: "pmos" }, { type: "resistor", values: [100000] }], checks: pathChecks,
        hints: ["The MOSFET goes between the cell's + and the top line. Where must S point? And what should its gate watch?", "Put it in the third column with S at the top. Wire its middle leg left to the USB side, just above the plug. Then 100 kΩ from that wire down to ground."],
        solution: path(true, "right"),
        after: "These checks cover the two steady states. On hardware, measure the lowest voltage during transfer under load and check for resets.",
      },
      debug: {
        title: "The cell gets warm", goal: "On USB, this board pushes a big uncontrolled current **into the cell**. Tap the cell with USB plugged in, compare with USB unplugged, and fix it before something burns.",
        start: path(true, "wrong"), kit: [{ type: "wire" }, { type: "pmos" }, { type: "resistor", values: [100000] }], checks: pathChecks,
        hints: ["Tap the cell with USB plugged in. Current is flowing the wrong way. What's between the top line and the cell?", "The MOSFET is upside down, so its body diode points at the cell. Select it and flip it, with S at the top."],
        solution: path(true, "right"),
        after: "The switch looked right in both positions, because the body diode hid inside. Always check which way S and D point, not just where the gate goes.",
      },
      recap: ["A diode from USB, a P-type MOSFET from the cell.", "Gate on USB 5 V, with a resistor pulling it LOW.", "Mind the hidden body diode: source towards the gadget."],
      book: [{ section: "4.3", title: "Transistors" }, { section: "4.2", title: "Diodes" }],
    },
    {
      id: "runtime", title: "How long will it last?", minutes: 11,
      board: "Whether your gadget runs a day or two weeks depends more on what it does while nobody's looking than on the size of the cell.",
      read: [
        { p: "You know mAh already: current times hours. To predict battery life, list every state the gadget is in, how much it draws there, and for how many hours a day. Multiply, add it all up, and divide the cell by the total." },
        { p: "An ESP32-S3 that's awake draws around 40 mA, even when it only waits. In **light sleep** a board needs a milliamp or two. In **deep sleep** nearly everything is off, and a carefully designed board gets below a tenth of a milliamp. It wakes up by a timer or a button." },
        { demo: runtime("A day in the life of your gadget", "Start with what it does between uses.") },
        { p: "The numbers here are rounded, so treat the result as an estimate. We also count on only 85% of the cell, because the last bit is below what the regulator can use." },
        { h: "Watch the quiet drains" },
        { p: "In deep sleep, small things matter: a regulator that draws 5 mA for itself, a divider made of 1 kΩ resistors, an LED that's always on. When you pick a regulator, look for its **quiescent current**, the current it uses for itself. Good ones need only a few microamps." },
      ],
      predict: [
        { ask: "A gadget draws 40 mA all the time from a 500 mAh cell. How long does it last?", options: ["About half a day", "About 5 days", "About 2 weeks"], answer: 0, why: "500 ÷ 40 = 12.5 hours, and a little less in practice.", show: { label: "A steady 40 mA load", make: () => board(4, 4, [part("battery", "0,2 0,1", 3.7, { name: "500 mAh cell" }), wires("0,1 0,0 3,0 3,1"), part("resistor", "3,1 3,2", 92.5, { id: "Gadget" }), wires("3,2 3,3 0,3 0,2")], { rating: 1 }), readouts: s => [{ label: "Draws", value: fmt.amps(s.amps.get("BT1")!) }, { label: "Lasts about", value: `${(500 / (s.amps.get("BT1")! * 1000)).toFixed(1)} h` }] } },
        { ask: "It now sleeps 23 hours a day at 0.05 mA, and draws 60 mA for the other hour. What uses most of the cell?", options: ["The long sleep", "The one hour awake"], answer: 1, why: "Sleeping: 23 × 0.05 = 1.2 mAh. Awake: 1 × 60 = 60 mAh. So now it's worth making the hour of use cheaper, not the sleep.", figure: "power" },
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
        after: "Sleep turned hours into days. After that, the screen and Wi-Fi are what's left to save on.",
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
        after: "Light sleep looks tiny at 2 mA, but it runs 23 hours a day. Small numbers times long hours win.",
      }),
      recap: ["Battery life = capacity ÷ (current × hours, added up).", "Sleep whenever nothing's happening.", "Look for quiet drains: regulators, dividers, LEDs."],
      book: [{ section: "3.2", title: "Batteries" }],
    },
  ],
};
