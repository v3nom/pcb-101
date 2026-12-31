import { board, part, wires, type Board, type Part } from "../engine/board";
import * as fmt from "../ui/format";
import { between, sayNum, type Ctx, type Module } from "./types";

const lock = { locked: true, fixed: true };
const supply = (v: number, name: string) => part("battery", "0,2 0,1", v, { ...lock, name });
const railTop = wires("0,1 0,0", { locked: true }), railBottom = wires("0,3 0,2", { locked: true });

/** Two resistors in line, with their middle going to an analog pin. */
const divider = (v: number, name: string, pin: string, r1?: number, r2?: number, w: Partial<Part> = {}, r: Partial<Part> = {}): Board => board(4, 4, [
  supply(v, name), railTop, railBottom, wires("0,0 2,0", { locked: true }), wires("0,3 2,3", { locked: true }), wires("2,1 3,1", { locked: true }),
  r1 ? part("resistor", "2,0 2,1", r1, { id: "R1", ...r }) : [], r2 ? part("resistor", "2,1 2,2", r2, { id: "R2", ...r }) : [], r2 ? wires("2,2 2,3", w) : [],
], { gnd: [0, 3], pins: [{ id: pin, at: [3, 1], kind: "analog" }] });

const knob = (turn: number, load: number | null, w: Partial<Part> = {}): Board => board(4, 4, [
  supply(3.3, "3.3 V"), railTop, railBottom, part("pot", "2,2 2,0", 10000, { ...lock, turn, name: "Knob" }),
  wires("0,0 2,0", w), wires("2,2 2,3 0,3", w), wires("2,1 3,1", w),
  load ? [part("resistor", "3,1 3,2", load, { id: "R1" }), ...wires("3,2 3,3 2,3", w)] : [],
], { gnd: [0, 3], pins: [{ id: "GPIO2", at: [3, 1], kind: "analog" }] });

const pullUp = (r: "up" | "down" | "none", closed = false): Board => board(4, 4, [
  supply(3.3, "3.3 V"), railTop, railBottom, wires("0,0 2,0", { locked: true }), wires("0,3 2,3", { locked: true }), wires("2,1 3,1"),
  r === "up" ? part("resistor", "2,0 2,1", 10000) : [],
  part("button", "2,1 2,2", 0, { closed }), wires("2,2 2,3"),
  r === "down" ? [part("resistor", "3,1 3,2", 10000), ...wires("3,2 3,3 2,3")] : [],
], { gnd: [0, 3], pins: [{ id: "GPIO4", at: [3, 1], kind: "digital" }] });

const both = (extra: Part[] = []): Board => board(4, 4, [
  supply(3.3, "3.3 V"), railTop, railBottom, wires("0,0 3,0"), wires("0,3 3,3"),
  part("resistor", "1,0 1,1", 10000), part("resistor", "1,1 1,2", 10000), wires("1,2 1,3"),
  part("resistor", "3,0 3,1", 10000), part("button", "3,1 3,2"), wires("3,2 3,3"), extra,
], { gnd: [0, 3], pins: [{ id: "GPIO1", at: [1, 1], kind: "analog" }, { id: "GPIO4", at: [3, 1], kind: "digital" }] });

const turned = (c: Ctx, id: string, turn: number) => c.when({ [id]: { turn } });
const reads = (c: Ctx, pin: string) => { const p = c.pin(pin); return !p || p.state === "floating" ? NaN : p.volts; };

const buttonChecks = [
  { label: "Not pressed: GPIO4 reads HIGH", test: (c: Ctx) => c.of("button").length > 0 && c.allClosed(false).pin("GPIO4")?.state === "HIGH" },
  { label: "Pressed: GPIO4 reads LOW", test: (c: Ctx) => c.of("button").length > 0 && c.allClosed(true).pin("GPIO4")?.state === "LOW" },
  { label: "Pressing it wastes less than 1 mA", test: (c: Ctx) => c.of("button").length > 0 && c.allClosed(true).amps("BT1") < 0.001,
    now: (c: Ctx) => c.of("button").length ? sayNum(c.allClosed(true).amps("BT1"), fmt.amps) : undefined },
];

export const module2: Module = {
  id: "signals", title: "Dividers, pull-ups and schematics", tone: "sky",
  lessons: [
    {
      id: "divider", title: "The voltage divider", minutes: 14,
      board: "A full lithium cell is at 4.2 V, but more than 3.3 V on one of the ESP32's inputs can damage it. Two resistors halve the voltage, so the gadget can safely measure its own battery.",
      read: [
        { p: "Put two resistors in series and they share the voltage **in proportion to their size**. Take a wire from the middle and you've made a new, lower voltage. It's the most useful two-part circuit there is." },
        { formula: "Vout = Vin × R2 ÷ (R1 + R2)", say: "Vin is the voltage you start with and Vout is the one you get. R2 is the resistor between the output and ground." },
        { demo: {
          label: "A divider on 3.3 V", tip: "Set both sliders the same. Then make R2 bigger.",
          controls: [
            { kind: "slider", id: "r1", label: "R1, on top", min: 1000, max: 20000, step: 1000, start: 10000, show: fmt.ohms },
            { kind: "slider", id: "r2", label: "R2, to ground", min: 1000, max: 20000, step: 1000, start: 5000, show: fmt.ohms },
          ],
          make: v => divider(3.3, "3.3 V", "OUT", v.r1, v.r2),
          bars: s => {
            const out = s.volts.get("2,1") ?? 0;
            return [{ label: "Across R1", value: 3.3 - out, max: 3.3, show: fmt.volts(3.3 - out), tone: "yellow" }, { label: "Across R2 (OUT)", value: out, max: 3.3, show: fmt.volts(out), tone: "coral" }];
          },
        } },
        { p: "The dark tag shows the voltage at its pad. In the exercises, tags have names such as **GPIO1**. That's an ESP32 **pin**: one of the metal contacts that connect the chip to everything around it. GPIO stands for general-purpose input/output, which means your code can read the pin or control it. Some pins, like this one, can measure a voltage." },
        { p: "Why it works: the same current goes through both, so by V = I × R the bigger resistor takes the bigger share. Only the **ratio** sets the voltage. 1 kΩ and 1 kΩ halve it, and so do 100 kΩ and 100 kΩ." },
        { h: "So which size do you pick?" },
        { p: "Small resistors waste current all day long. 1 kΩ + 1 kΩ on a 4.2 V battery draws 2.1 mA even when the gadget is asleep. 100 kΩ + 100 kΩ draws just 21 µA. For measuring a battery, go big." },
        { p: "Don't go too big either, because the next thing you connect also draws a little. That's the next lesson." },
      ],
      predict: [
        { ask: "Two equal resistors are in series on 3.3 V. What's the voltage in the middle?",
          options: ["3.3 V", "1.65 V", "It depends on their value"], answer: 1,
          why: "Equal resistors always split the voltage in half, whether they're 100 Ω or 1 MΩ. Only the ratio matters.",
          show: { label: "Two equal resistors", controls: [{ kind: "choice", id: "r", label: "Both are", options: ["1 kΩ", "10 kΩ", "100 kΩ"], start: 1 }], make: v => { const r = [1000, 10000, 100000][v.r]; return divider(3.3, "3.3 V", "OUT", r, r); } } },
        { ask: "You make R2, the one to ground, bigger. What happens to the output?",
          options: ["It goes up", "It goes down", "Nothing"], answer: 0,
          why: "R2 now takes a bigger share, and the output is the voltage across R2.",
          show: { label: "Try R2", controls: [{ kind: "slider", id: "r2", label: "R2, to ground", min: 1000, max: 40000, step: 1000, start: 10000, show: fmt.ohms }], make: v => divider(3.3, "3.3 V", "OUT", 10000, v.r2) } },
      ],
      build: {
        title: "Battery gauge", goal: "Bring a full 4.2 V battery down to **2.0–2.2 V** at GPIO1, using **less than 50 µA** so it doesn't drain the battery.",
        start: divider(4.2, "Battery 4.2 V", "GPIO1"),
        kit: [{ type: "wire" }, { type: "resistor", values: [1000, 10000, 22000, 47000, 100000, 220000] }],
        checks: [
          { label: "GPIO1 sees 2.0 to 2.2 V", test: c => between(reads(c, "GPIO1"), 2, 2.2), now: c => sayNum(reads(c, "GPIO1"), fmt.volts) },
          { label: "Battery gives less than 50 µA", test: c => c.amps("BT1") < 50e-6 && c.amps("BT1") > 1e-6, now: c => sayNum(c.amps("BT1"), fmt.amps) },
        ],
        hints: ["2.1 V is half of 4.2 V. What ratio of resistors gives a half?", "Two equal resistors. The total has to be at least 4.2 V ÷ 50 µA = 84 kΩ, so 47 kΩ each or more. Close the gap to ground with a wire."],
        solution: divider(4.2, "Battery 4.2 V", "GPIO1", 100000, 100000),
        after: "This goes on your final board. Set the input range to cover 2.1 V and multiply the calibrated reading in millivolts by two to get battery millivolts. As the battery empties from 4.2 V to about 3 V, the pin moves from 2.1 V to 1.5 V. On the real board you'll add a small capacitor next to R2 to steady the reading. Capacitors are in the next module.",
      },
      debug: {
        title: "Low reading", goal: "A sensor gives 5 V when it detects something. The divider should bring that down to **3.0–3.3 V**, which is safe for the ESP32 and still clearly “on”, but the voltmeter at GPIO1 shows only 1.8 V. The right two resistors were used. What's wrong?",
        start: divider(5, "Sensor 5 V", "GPIO1", 18000, 10000),
        kit: [{ type: "wire" }, { type: "resistor", values: [10000, 18000] }],
        checks: [{ label: "GPIO1 sees 3.0 to 3.3 V", test: c => between(reads(c, "GPIO1"), 3, 3.3), now: c => sayNum(reads(c, "GPIO1"), fmt.volts) }],
        hints: ["Which resistor should take the bigger share if you want most of the 5 V at the output?", "The two are swapped. R1 should be 10 kΩ and R2 18 kΩ. Select each one and change its value."],
        solution: divider(5, "Sensor 5 V", "GPIO1", 10000, 18000),
        after: "With 10 kΩ on top and 18 kΩ below, a voltmeter shows 3.21 V, a clear digital HIGH. Swapped dividers are easy to miss because nothing gets hot, the numbers are just wrong.",
      },
      recap: ["Two resistors in series split the voltage by their ratio.", "The output is the voltage across the one to ground.", "Bigger values waste less current."],
      book: [{ section: "2.12", title: "Ohm's Law and Resistors" }, { section: "3.5", title: "Resistors" }],
    },
    {
      id: "loading", title: "Knobs and loading", minutes: 12,
      board: "The knob on your gadget is a voltage divider you can turn. The ESP32 measures the voltage on its middle leg to know where it points.",
      read: [
        { p: "A **potentiometer** is one long resistor with a contact, the **wiper**, that slides along it. The wiper cuts it into two parts, so it's a divider whose ratio you set by hand. That gives it three legs: the two ends and the wiper. Connect the ends to 3.3 V and ground, and the wiper gives you anything in between." },
        { demo: {
          label: "A 10 kΩ knob, with something connected to it", tip: "Set the knob to the middle, then add a load.",
          controls: [
            { kind: "slider", id: "t", label: "Knob", min: 0, max: 1, step: 0.05, start: 0.5, show: v => `${Math.round(v * 100)}%` },
            { kind: "choice", id: "load", label: "Load on the wiper", options: ["None", "10 kΩ", "1 kΩ"], start: 0 },
          ],
          make: v => knob(v.t, [null, 10000, 1000][v.load]),
          bars: (s, b) => {
            const t = b.parts.find(p => p.type === "pot")!.turn!, out = s.volts.get("2,1") ?? 0;
            return [{ label: "Expected", value: 3.3 * t, max: 3.3, show: fmt.volts(3.3 * t), tone: "blue" }, { label: "Actual", value: out, max: 3.3, show: fmt.volts(out), tone: "coral" }];
          },
        } },
        { p: "The load draws current from the output. It sits **in parallel** with the lower part of the divider. That lowers its resistance, so its share of the voltage shrinks. The output **sags**." },
        { p: "A rule of thumb: whatever you connect should have at least **10 times** the resistance of the divider's lower part. Then the sag stays under about 10%." },
        { p: "A digital input with its internal resistors off draws very little steady current. Measuring a voltage also takes small pulses of charge. Give the reading time to settle." },
        { warn: "This is also why a divider is good for **measuring** but not for **powering** things. A chip's current changes all the time, and the voltage would jump around with it. To make a steady 3.3 V, you need a regulator." },
      ],
      predict: [
        { ask: "Two 10 kΩ resistors divide 3.3 V to 1.65 V. You connect a 10 kΩ load to the output. What's the output now?",
          options: ["Still 1.65 V", "1.1 V", "0 V"], answer: 1,
          why: "The lower 10 kΩ and the load together act like 5 kΩ. So 3.3 × 5 ÷ (10 + 5) = 1.1 V.",
          show: { label: "A divider with a load", make: () => board(4, 4, [supply(3.3, "3.3 V"), railTop, railBottom, wires("0,0 2,0"), part("resistor", "2,0 2,1", 10000, { id: "R1" }), part("resistor", "2,1 2,2", 10000, { id: "R2" }), wires("2,2 2,3"), wires("2,1 3,1"), part("resistor", "3,1 3,2", 10000, { id: "Load" }), wires("3,2 3,3 0,3")], { gnd: [0, 3], pins: [{ id: "OUT", at: [3, 1], kind: "analog" }] }) } },
        { ask: "Could you use a 10 kΩ + 10 kΩ divider on 6 V to run a 30 mA lamp?",
          options: ["Yes, if the voltage is right", "No, the voltage would collapse"], answer: 1,
          why: "Even if you joined the output straight to ground, 6 V across the top 10 kΩ would give only 0.6 mA. That's a fiftieth of what the lamp needs.",
          show: { label: "A lamp on a divider", make: () => board(4, 4, [supply(6, "6 V"), railTop, railBottom, wires("0,0 2,0"), part("resistor", "2,0 2,1", 10000, { id: "R1" }), part("resistor", "2,1 2,2", 10000, { id: "R2" }), wires("2,2 2,3"), wires("2,1 3,1"), part("lamp", "3,1 3,2", 100), wires("3,2 3,3 0,3")], { gnd: [0, 3] }),
            readouts: s => [{ label: "Lamp gets", value: fmt.volts(s.volts.get("3,1") ?? 0) }] } },
      ],
      build: {
        title: "Hook up the knob", goal: "Wire the knob so that turning it moves GPIO2 all the way from **0 to 3.3 V**. Use the slider to turn it.",
        start: board(4, 4, [supply(3.3, "3.3 V"), railTop, railBottom, part("pot", "2,2 2,0", 10000, { ...lock, turn: 0.5, name: "Knob" })],
          { gnd: [0, 3], pins: [{ id: "GPIO2", at: [3, 1], kind: "analog" }] }),
        kit: [{ type: "wire" }], knob: "RV1",
        checks: [
          { label: "Covers the whole 0 to 3.3 V", test: c => Math.abs(reads(turned(c, "RV1", 1), "GPIO2") - reads(turned(c, "RV1", 0), "GPIO2")) > 3.2,
            now: c => sayNum(Math.abs(reads(turned(c, "RV1", 1), "GPIO2") - reads(turned(c, "RV1", 0), "GPIO2")), v => `${fmt.volts(v)} span`) },
          { label: "Halfway reads about 1.65 V", test: c => between(reads(turned(c, "RV1", 0.5), "GPIO2"), 1.6, 1.7),
            now: c => sayNum(reads(turned(c, "RV1", 0.5), "GPIO2"), fmt.volts) },
          { label: "No short at any position", test: c => c.of("wire").length > 4 && [0, 0.5, 1].every(t => !turned(c, "RV1", t).sol.short) },
        ],
        hints: ["A knob has three legs: the two ends and the wiper in the middle. Which one changes when you turn it?", "One end goes to 3.3 V, the other end to ground, and the middle pad goes to GPIO2."],
        solution: knob(0.5, null),
        after: "If it turned the wrong way in real life, you'd swap the two outer wires, or change one line of code. One real-life detail: this app shows the voltage at the pad. The ESP32-S3's usual widest measurement range (12 dB attenuation) ends near 3.1 V, so the last bit of the turn can read the same.",
      },
      debug: {
        title: "Stuck at the low end", goal: "The knob works at both ends, but halfway it reads **0.47 V** instead of 1.65 V. Someone left a part in from an earlier test. Find it.",
        start: knob(0.5, 1000),
        kit: [{ type: "wire" }], knob: "RV1",
        checks: [
          { label: "Halfway reads about 1.65 V", test: c => between(reads(turned(c, "RV1", 0.5), "GPIO2"), 1.6, 1.7),
            now: c => sayNum(reads(turned(c, "RV1", 0.5), "GPIO2"), fmt.volts) },
          { label: "Still covers 0 to 3.3 V", test: c => Math.abs(reads(turned(c, "RV1", 1), "GPIO2") - reads(turned(c, "RV1", 0), "GPIO2")) > 3.2,
            now: c => sayNum(Math.abs(reads(turned(c, "RV1", 1), "GPIO2") - reads(turned(c, "RV1", 0), "GPIO2")), v => `${fmt.volts(v)} span`) },
        ],
        hints: ["Something is loading the wiper. What's connected to GPIO2 besides the knob?", "R1 is a 1 kΩ resistor from the wiper to ground. Select it and remove it."],
        solution: knob(0.5, null),
        after: "Correct at both ends but wrong in the middle is the fingerprint of a loaded divider. Now you'll recognise it.",
      },
      recap: ["A potentiometer is a divider you can turn.", "Anything that draws current from a divider's output lowers its voltage.", "Dividers are for signals, not for power."],
      book: [{ section: "3.5", title: "Resistors" }, { section: "2.19", title: "Thevenin's and Norton's Theorems" }],
    },
    {
      id: "pull-up", title: "Pull-ups and buttons", minutes: 14,
      board: "A few small resistors keep the ESP32's inputs from picking up nonsense. Without them, the board may not start, buttons press themselves, and the motion sensor can't be heard.",
      read: [
        { p: "A pin can also be a **digital input**, which only tells two states apart. Above about **2.5 V** it reads **HIGH**, and below about **0.8 V** it reads **LOW**. In between, it could read either." },
        { p: "And if nothing is connected? The pin isn't LOW. It's **floating**. It draws so little current that static, a nearby finger or a neighbouring wire is enough to flip it." },
        { demo: {
          label: "A button on an ESP32 pin", tip: "Hold the button down. Then add the resistor and try again.",
          controls: [{ kind: "choice", id: "r", label: "Resistor from the pin to 3.3 V", options: ["None", "10 kΩ"], start: 0 }],
          make: v => pullUp(v.r ? "up" : "none"),
          trace: "GPIO4",
        } },
        { p: "The fix is a **pull-up resistor** from the pin to 3.3 V. It holds the pin HIGH while nothing else is connected. Press the button and you've made a divider: 10 kΩ on top, and practically 0 Ω down to ground. The resistor drops the whole 3.3 V, the pin is left at 0 V, and it reads LOW." },
        { p: "So a pressed button reads **LOW**. It feels backwards, but it's the usual way to do it. In code you just check for LOW." },
        { h: "Why not a plain wire?" },
        { p: "Because pressing the button would then join 3.3 V straight to ground: a short. The resistor limits it to 3.3 V ÷ 10 kΩ = 0.33 mA." },
        { p: "The ESP32 has pull-ups of around 45 kΩ built in, which you turn on in code with `INPUT_PULLUP`. That's fine for a button. The reset pin, which restarts the chip, and the two wires to the motion sensor need separate resistors on the board." },
      ],
      predict: [
        { ask: "There's a 10 kΩ pull-up and a button to ground. Nobody is pressing. What does the pin read?",
          options: ["HIGH", "LOW", "Random"], answer: 0,
          why: "Almost no current flows into the pin, so almost no voltage is lost across the resistor. The pin sits at 3.3 V.",
          show: { label: "A button with a pull-up", tip: "Hold the button to see it change.", make: () => pullUp("up") } },
        { ask: "How much current does the pull-up waste while you hold the button?",
          options: ["None", "0.33 mA", "33 mA"], answer: 1,
          why: "All 3.3 V is across 10 kΩ. Volts ÷ kilohms = milliamps, so 0.33 mA.",
          show: { label: "The same circuit, with the button held", make: () => pullUp("up", true), readouts: s => [{ label: "Through R1", value: fmt.amps(s.amps.get("R1")!) }] } },
      ],
      build: {
        title: "A button that works", goal: "Connect a button to GPIO4. It should read **HIGH** normally and **LOW** while pressed.",
        start: board(4, 4, [supply(3.3, "3.3 V"), railTop, railBottom, wires("0,0 2,0", { locked: true }), wires("0,3 2,3", { locked: true })],
          { gnd: [0, 3], pins: [{ id: "GPIO4", at: [3, 1], kind: "digital" }] }),
        kit: [{ type: "wire" }, { type: "button" }, { type: "resistor", values: [100, 1000, 10000, 100000] }],
        checks: buttonChecks,
        hints: ["What should hold the pin at 3.3 V when nobody presses? And what should pull it to ground when someone does?", "Going down the third column: a 10 kΩ resistor from 3.3 V, then a pad that also goes to GPIO4, then the button, then ground."],
        solution: pullUp("up"),
        after: "Resistor to 3.3 V, button to ground, pin in the middle. It's a divider again, but one where the button changes R2 from “infinite” to zero.",
      },
      debug: {
        title: "Always pressed", goal: "The ESP32 thinks this button is pressed all the time. GPIO4 reads LOW whatever you do. Fix it.",
        start: pullUp("down"),
        kit: [{ type: "wire" }, { type: "button" }, { type: "resistor", values: [100, 1000, 10000, 100000] }],
        checks: buttonChecks,
        hints: ["Which way does the resistor pull: up to 3.3 V, or down to ground?", "It pulls to ground, and so does the button, so nothing ever lifts the pin. Remove R1 and put a 10 kΩ resistor in the gap at the top instead."],
        solution: pullUp("up"),
        after: "A resistor to ground is called a pull-down. It's useful too, but then the button has to connect to 3.3 V. One pulls up, the other pulls down.",
      },
      recap: ["An unconnected input floats and reads at random.", "A pull-up holds it HIGH until something pulls it LOW.", "10 kΩ is a good first choice."],
      book: [{ section: "3.3", title: "Switches" }, { section: "13.5", title: "Interfacing with Microcontrollers" }],
    },
    {
      id: "schematic", title: "Reading a schematic", minutes: 15,
      board: "Every board starts as a drawing. Yours will look like the one in this lesson, only with more blocks.",
      read: [
        { p: "A **schematic** shows what connects to what. It doesn't show where parts sit or how long the wires are. Each part has a simple symbol:" },
        { figure: "symbols" },
        { p: "Symbols vary a little. Many European drawings show a resistor as a plain box instead of a zigzag. This app uses the zigzag because your book does." },
        { p: "You can switch any board in this app between pictures and symbols with the **Symbols** button. Leave it on for a while and you'll soon stop noticing it." },
        { h: "Four things that make them easy to read" },
        { p: "**Ground and power symbols.** Every ground symbol is the same point, even at opposite ends of the page. The same goes for every arrow marked **3V3**, which is how engineers write 3.3 V so the point can't get lost. That saves drawing dozens of long lines." },
        { p: "**Labels.** Two wires with the same name are connected, as if joined by an invisible wire. The yellow flags below are labels for wires that go to the ESP32's pins." },
        { p: "**Dots.** Lines that meet with a dot are joined. Lines that cross without a dot just pass each other." },
        { p: "**Names.** Every part gets a letter and a number: R for resistors, SW for switches and buttons, BT for batteries, C for capacitors, U for chips. The same names get printed on the board next to the real parts." },
        { p: "Here's a practice circuit with a divider going to GPIO1 and a button with a pull-up on GPIO4. This divider measures the 3.3 V supply. The final battery gauge measures the cell instead. Can you recognise both circuits?" },
        { figure: "schematic" },
        { h: "Trying it on a real breadboard" },
        { p: "Before you order a board, you can test circuits on a **breadboard**: a plastic block with hidden metal clips under the holes. The long coloured rails along the edges carry power (+ and −). In the middle, each short column of holes is joined underneath, split by a centre trench so a part's legs stay separate." },
        { figure: "breadboard" },
      ],
      predict: [
        { ask: "Two parts are at opposite corners of the page. One leg of each ends in a ground symbol. Are those legs connected?",
          options: ["Yes", "No, there's no line between them"], answer: 0,
          why: "All ground symbols are one single connection. On the real board, it becomes a big shared area of copper.", figure: "schematic" },
        { ask: "The GPIO1 line crosses the line below R3. There's no dot. Are they connected?", figure: "schematic",
          options: ["Yes, they touch", "No, they only cross"], answer: 1,
          why: "Without a dot, crossing lines have nothing to do with each other." },
      ],
      build: {
        title: "From drawing to board", goal: "Build this circuit. The supply and both pins are already in place.",
        figure: "schematic",
        start: board(4, 4, [supply(3.3, "3.3 V"), railTop, railBottom], { gnd: [0, 3], pins: [{ id: "GPIO1", at: [1, 1], kind: "analog" }, { id: "GPIO4", at: [3, 1], kind: "digital" }] }),
        kit: [{ type: "wire" }, { type: "button" }, { type: "resistor", values: [1000, 10000, 100000] }],
        checks: [
          { label: "GPIO1 sees 1.65 V", test: c => between(reads(c.allClosed(false), "GPIO1"), 1.6, 1.7), now: c => sayNum(reads(c.allClosed(false), "GPIO1"), fmt.volts) },
          { label: "GPIO4 is HIGH, and LOW when pressed", test: c => buttonChecks[0].test(c) && buttonChecks[1].test(c) },
          { label: "Pressing doesn't change GPIO1", test: c => c.of("button").length > 0 && between(reads(c.allClosed(true), "GPIO1"), 1.6, 1.7), now: c => c.of("button").length ? sayNum(reads(c.allClosed(true), "GPIO1"), fmt.volts) : undefined },
          { label: "Uses less than 1 mA even while pressed", test: c => buttonChecks[2].test(c), now: c => buttonChecks[2].now?.(c) },
        ],
        hints: ["Start with the two long lines: 3.3 V along the top and ground along the bottom. Every 3V3 and ground symbol in the drawing lands on one of those.",
          "Second column, going down: R1, GPIO1, R2, then a wire to ground. Last column: R3, GPIO4, the button, then a wire to ground."],
        solution: both(),
        after: "You just read a schematic and built it. Later you'll draw your own in **KiCad**, a free program for designing circuit boards, and turn it into a real layout.",
      },
      debug: {
        title: "Two pins, one fault", goal: "This was built from the same drawing, but GPIO1 reads 2.2 V and jumps when you press the button. Compare it with the drawing and fix it.",
        figure: "schematic",
        start: both(wires("1,1 2,1 3,1")),
        kit: [{ type: "wire" }, { type: "button" }, { type: "resistor", values: [1000, 10000, 100000] }],
        checks: [
          { label: "GPIO1 sees 1.65 V", test: c => between(reads(c.allClosed(false), "GPIO1"), 1.6, 1.7), now: c => sayNum(reads(c.allClosed(false), "GPIO1"), fmt.volts) },
          { label: "GPIO4 is HIGH, and LOW when pressed", test: c => buttonChecks[0].test(c) && buttonChecks[1].test(c) },
          { label: "Pressing doesn't change GPIO1", test: c => c.of("button").length > 0 && between(reads(c.allClosed(true), "GPIO1"), 1.6, 1.7), now: c => c.of("button").length ? sayNum(reads(c.allClosed(true), "GPIO1"), fmt.volts) : undefined },
          { label: "Uses less than 1 mA even while pressed", test: c => buttonChecks[2].test(c), now: c => buttonChecks[2].now?.(c) },
        ],
        hints: ["If pressing the button changes GPIO1, the two circuits must be joined somewhere other than the supply.", "The builder saw two lines cross and joined them. There was no dot. Remove the wires between GPIO1 and GPIO4."],
        solution: both(),
        after: "KiCad checks this for you: it compares the board with the schematic and lists every connection that doesn't match.",
      },
      recap: ["A schematic shows connections, not positions.", "Every ground symbol is the same point, and so is every matching label.", "A dot means joined. No dot means passing by."],
      book: [{ section: "7.2", title: "Constructing Circuits" }, { section: "7.3", title: "Multimeters" }],
    },
  ],
};
