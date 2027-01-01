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
      board: "A full lithium cell sits at 4.2 V, which is too high for an ESP32 input pin (3.3 V max). Two resistors cut that voltage in half so the gadget can safely check its own battery.",
      read: [
        { p: "Put two resistors in series and they split the battery's voltage like two steps down a set of stairs. A bigger resistor makes a taller step, so it takes a bigger share of the drop." },
        { p: "Connect a wire to the flat spot between the two steps and you get a new, smaller voltage. That two-resistor trick is a voltage divider — easily the most useful tiny circuit in electronics:" },
        { formula: "Vout = Vin × R2 ÷ (R1 + R2)", say: "Vin is your starting voltage and Vout is the voltage in the middle. R2 is the bottom resistor, connected to ground." },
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
        { p: "The dark tag shows the voltage at that spot. In the exercises, you will see tags named things like **GPIO1**. That is an ESP32 **pin** — one of the tiny metal legs linking the chip to the outside world. GPIO stands for general-purpose input/output, meaning your code can either read it or control it. Some pins, like this one, can measure voltage." },
        { p: "Why does the split work? Because the exact same current flows through both resistors, so by V = I × R, the bigger resistor drops more volts. Only the **ratio** matters: two 1 kΩ resistors cut the voltage in half, and two 100 kΩ resistors cut it in half too." },
        { h: "So which size do you pick?" },
        { p: "Small resistors act like a leaky tap that wastes battery power all day and night. Using 1 kΩ + 1 kΩ on a 4.2 V battery leaks 2.1 mA nonstop, even while the gadget sleeps. Switching to 100 kΩ + 100 kΩ cuts that leak down to just 21 µA, so for watching a battery, pick big resistors." },
        { p: "You can't go way too big either, because whatever listens to the middle wire takes a tiny sip of current. We'll see what happens when it does in the next lesson." },
      ],
      predict: [
        { ask: "Two equal resistors are in series on 3.3 V. What's the voltage in the middle?",
          options: ["3.3 V", "1.65 V", "It depends on their value"], answer: 1,
          why: "Two equal steps always split the height right down the middle, whether both are 100 Ω or 1 MΩ. Only the ratio sets the voltage.",
          show: { label: "Two equal resistors", controls: [{ kind: "choice", id: "r", label: "Both are", options: ["1 kΩ", "10 kΩ", "100 kΩ"], start: 1 }], make: v => { const r = [1000, 10000, 100000][v.r]; return divider(3.3, "3.3 V", "OUT", r, r); } } },
        { ask: "You make R2, the one to ground, bigger. What happens to the output?",
          options: ["It goes up", "It goes down", "Nothing"], answer: 0,
          why: "Making the bottom step taller lifts the middle spot higher above ground. Since Vout is measured across R2, the output voltage goes up.",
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
        after: "This exact circuit goes onto your final board. Your code reads the voltage at GPIO1 and doubles it to find the real battery voltage — moving from 2.1 V when full down to 1.5 V when almost empty. On the real board, you'll also add a small capacitor next to R2 to steady the reading (coming up in the next module).",
      },
      debug: {
        title: "Low reading", goal: "A sensor gives 5 V when it detects something. The divider should bring that down to **3.0–3.3 V**, which is safe for the ESP32 and still clearly “on”, but the voltmeter at GPIO1 shows only 1.8 V. The right two resistors were used. What's wrong?",
        start: divider(5, "Sensor 5 V", "GPIO1", 18000, 10000),
        kit: [{ type: "wire" }, { type: "resistor", values: [10000, 18000] }],
        checks: [{ label: "GPIO1 sees 3.0 to 3.3 V", test: c => between(reads(c, "GPIO1"), 3, 3.3), now: c => sayNum(reads(c, "GPIO1"), fmt.volts) }],
        hints: ["Which resistor should take the bigger share if you want most of the 5 V at the output?", "The two are swapped. R1 should be 10 kΩ and R2 18 kΩ. Select each one and change its value."],
        solution: divider(5, "Sensor 5 V", "GPIO1", 10000, 18000),
        after: "With 10 kΩ on top and 18 kΩ on the bottom, the middle spot sits at 3.21 V — a clear digital HIGH. Swapped dividers are sneaky bugs because nothing gets hot; the numbers are just wrong.",
      },
      recap: ["Two resistors in series divide voltage like two steps — bigger resistor, bigger drop.", "Vout is the height across the bottom resistor (to ground).", "Use big values so the divider doesn't slowly empty your battery."],
      book: [{ section: "2.12", title: "Ohm's Law and Resistors" }, { section: "3.5", title: "Resistors" }],
    },
    {
      id: "loading", title: "Knobs and loading", minutes: 12,
      board: "The knob on your gadget is simply a voltage divider you turn by hand. The ESP32 reads the voltage on its middle leg to tell where it points.",
      read: [
        { p: "A **potentiometer** is one long resistor strip with a sliding contact — called the **wiper** — that glides along it. Picture a railing going from 0 V at the bottom to 3.3 V at the top, with your hand sliding up and down it." },
        { p: "Wherever the wiper touches, it splits the strip into a top resistor and a bottom resistor, which gives it three legs: the two ends plus the wiper in the middle. Wire one end to 3.3 V and the other to ground, and turning the knob smoothly gives you any voltage in between." },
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
        { p: "Watch what happens when you hang a load on the wiper: the voltage **sags**! Think of standing on the middle of a thin wooden board — your weight bends it down." },
        { p: "In the circuit, the load sits **in parallel** with the bottom half of the divider. Adding a second path to ground lowers the bottom resistance, so the bottom step shrinks and the output voltage drops." },
        { p: "Here is a quick rule of thumb: make sure whatever you connect has at least **10 times** the resistance of the divider's lower resistor. Then it only takes a tiny sip of current, and the drop stays under 10%." },
        { p: "An ESP32 input pin hardly takes any steady current at all, so it barely bends the board. Reading a voltage does take tiny quick sips of charge, so give high-resistance dividers a short moment to settle." },
        { warn: "This is why dividers are for **signals**, never for **power**. Trying to power a chip from a divider is like trying to run a shower off a pinhole leak — the moment the chip asks for more current, the voltage drops flat. To give steady power at 3.3 V, use a regulator." },
      ],
      predict: [
        { ask: "Two 10 kΩ resistors divide 3.3 V to 1.65 V. You connect a 10 kΩ load to the output. What's the output now?",
          options: ["Still 1.65 V", "1.1 V", "0 V"], answer: 1,
          why: "The 10 kΩ load sits in parallel with the bottom 10 kΩ, cutting the bottom half down to 5 kΩ. Now the divider is 10 kΩ over 5 kΩ, giving 3.3 × 5 ÷ (10 + 5) = 1.1 V.",
          show: { label: "A divider with a load", make: () => board(4, 4, [supply(3.3, "3.3 V"), railTop, railBottom, wires("0,0 2,0"), part("resistor", "2,0 2,1", 10000, { id: "R1" }), part("resistor", "2,1 2,2", 10000, { id: "R2" }), wires("2,2 2,3"), wires("2,1 3,1"), part("resistor", "3,1 3,2", 10000, { id: "Load" }), wires("3,2 3,3 0,3")], { gnd: [0, 3], pins: [{ id: "OUT", at: [3, 1], kind: "analog" }] }) } },
        { ask: "Could you use a 10 kΩ + 10 kΩ divider on 6 V to run a 30 mA lamp?",
          options: ["Yes, if the voltage is right", "No, the voltage would collapse"], answer: 1,
          why: "The top 10 kΩ resistor squeezes the flow too hard — even wired straight to ground, 6 V ÷ 10 kΩ only lets 0.6 mA through. That is fifty times less than the lamp needs, so the voltage drops almost to zero.",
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
        after: "If the knob turns backwards in real life, just swap its two outer wires (or flip the number in code). One real-life note: the ESP32-S3's widest reading range (its 12 dB setting) tops out near 3.1 V, so the last tiny bit of the turn reads the same.",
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
        after: "Right at both ends, sagging in the middle — that is the classic sign of a loaded divider, and now you'll spot it right away.",
      },
      recap: ["A potentiometer is a voltage divider with a sliding middle contact.", "Drawing current from a divider pulls its output voltage down.", "Use dividers for sensing signals, never for powering parts."],
      book: [{ section: "3.5", title: "Resistors" }, { section: "2.19", title: "Thevenin's and Norton's Theorems" }],
    },
    {
      id: "pull-up", title: "Pull-ups and buttons", minutes: 14,
      board: "A few tiny resistors stop the ESP32 from picking up random noise. Without them, buttons press themselves, the board may not start, and sensors go deaf.",
      read: [
        { p: "Instead of measuring an exact number, a pin can act as a **digital input**, which only checks for yes or no. Above about **2.5 V** it reads **HIGH** (1), and below about **0.8 V** it reads **LOW** (0). Anywhere in the middle zone, it could guess either way." },
        { p: "What if nothing at all is connected to the pin? It does **not** sit neatly at LOW — it is **floating**, like a loose flag flapping in any tiny breeze. Because an input pin draws almost zero current, static from your hand or a nearby wire can flip it back and forth at random." },
        { demo: {
          label: "A button on an ESP32 pin", tip: "Hold the button down. Then add the resistor and try again.",
          controls: [{ kind: "choice", id: "r", label: "Resistor from the pin to 3.3 V", options: ["None", "10 kΩ"], start: 0 }],
          make: v => pullUp(v.r ? "up" : "none"),
          trace: "GPIO4",
        } },
        { p: "The fix is a **pull-up resistor** going from the pin up to 3.3 V. Think of it as a gentle spring holding a door open at HIGH: when nobody touches the button, the spring keeps the pin steady at 3.3 V." },
        { p: "When you press the button, your finger easily beats the gentle spring and snaps the pin straight down to ground (0 V). You have really just built a divider with 10 kΩ on top and 0 Ω (the closed button) on the bottom, so the pin sees 0 V and reads LOW." },
        { p: "Yes, that means a pressed button reads **LOW**. It feels backwards at first, but almost every real board does it this way, and your code simply checks for LOW." },
        { h: "Why not use a plain wire instead of a resistor?" },
        { p: "If you held the door open with a solid wire to 3.3 V instead of a springy resistor, pressing the button would join 3.3 V straight to ground and make a short circuit. A 10 kΩ resistor limits a button press to a tiny trickle: 3.3 V ÷ 10 kΩ = 0.33 mA." },
        { p: "Good news for simple buttons: the ESP32 already has ~45 kΩ pull-up resistors built inside the chip, which you turn on in code using `INPUT_PULLUP`. Still, important lines like the reset pin (which restarts the chip) and the motion sensor's wires need real resistors on the board." },
      ],
      predict: [
        { ask: "There's a 10 kΩ pull-up and a button to ground. Nobody is pressing. What does the pin read?",
          options: ["HIGH", "LOW", "Random"], answer: 0,
          why: "Almost no current enters the pin, so almost no voltage drops across the 10 kΩ spring. It gently holds the pin right at 3.3 V (HIGH).",
          show: { label: "A button with a pull-up", tip: "Hold the button to see it change.", make: () => pullUp("up") } },
        { ask: "How much current does the pull-up waste while you hold the button?",
          options: ["None", "0.33 mA", "33 mA"], answer: 1,
          why: "The button connects the bottom of the resistor straight to ground, putting all 3.3 V across 10 kΩ. Volts ÷ kilohms = milliamps, so 3.3 ÷ 10 = 0.33 mA.",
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
        after: "Resistor up to 3.3 V, button down to ground, pin in the middle. It is our voltage divider again — the button just switches the bottom half from open air to a plain wire.",
      },
      debug: {
        title: "Always pressed", goal: "The ESP32 thinks this button is pressed all the time. GPIO4 reads LOW whatever you do. Fix it.",
        start: pullUp("down"),
        kit: [{ type: "wire" }, { type: "button" }, { type: "resistor", values: [100, 1000, 10000, 100000] }],
        checks: buttonChecks,
        hints: ["Which way does the resistor pull: up to 3.3 V, or down to ground?", "It pulls to ground, and so does the button, so nothing ever lifts the pin. Remove R1 and put a 10 kΩ resistor in the gap at the top instead."],
        solution: pullUp("up"),
        after: "A resistor tied to ground is called a pull-down — a spring that holds the pin LOW until a button connects it to 3.3 V. The button and resistor always have to pull in opposite ways.",
      },
      recap: ["An unconnected input floats and picks up random noise.", "A pull-up acts like a gentle spring holding the pin HIGH until a button pulls it LOW.", "10 kΩ is a great default pull-up value."],
      book: [{ section: "3.3", title: "Switches" }, { section: "13.5", title: "Interfacing with Microcontrollers" }],
    },
    {
      id: "schematic", title: "Reading a schematic", minutes: 15,
      board: "Every circuit board starts as a wiring map. Yours will look just like the drawing in this lesson, only with more blocks.",
      read: [
        { p: "A **schematic** is like a city subway map. A subway map shows which stations connect to which, not the real street layout or walking distances. In the same way, a schematic shows how parts connect using simple symbols:" },
        { figure: "symbols" },
        { p: "Symbols can look a bit different depending on where a drawing comes from. Many European drawings show a resistor as a plain box instead of a zigzag, while we use the zigzag here to match your book." },
        { p: "Hit the **Symbols** button on any board in this app to switch between pictures and schematic symbols. Try leaving it on for a few lessons — soon your brain will read symbols without thinking." },
        { h: "Four tricks that keep schematics tidy" },
        { p: "**1. Power and ground symbols.** Every ground triangle on the page connects to the exact same 0 V floor, even at opposite corners. Same for every arrow marked **3V3** (engineers write `3V3` instead of `3.3 V` so a tiny dot never gets lost in print). That saves you from drawing a messy web of long wires." },
        { p: "**2. Labels.** Two wires given the same name act like matching portals — they are joined together even with no line between them. The yellow flags below are labels going straight to the ESP32's pins." },
        { p: "**3. Dots.** Crossing wires **with a dot** are joined like a four-way road crossing. Crossing wires **without a dot** just pass over each other like a bridge — they do not touch." },
        { p: "**4. Names.** Every part gets a letter and a number: `R` for resistors, `SW` for switches and buttons, `BT` for batteries, `C` for capacitors, and `U` for chips. Those exact names get printed onto your finished board so you know what goes where." },
        { p: "Look at the practice drawing below. It has a voltage divider going to GPIO1 (measuring 3.3 V here instead of the battery) and a button with a pull-up on GPIO4. Can you spot both circuits?" },
        { figure: "schematic" },
        { h: "Trying it on a real breadboard" },
        { p: "Before paying for a real board, you can test ideas on a **breadboard** — a plastic plug-in board with hidden metal clips under the holes. The long coloured rows along the edges carry power (+ and −). In the middle, each short line of five holes is joined underneath, split down the middle by a gap so a part's legs stay separate." },
        { figure: "breadboard" },
      ],
      predict: [
        { ask: "Two parts are at opposite corners of the page. One leg of each ends in a ground symbol. Are those legs connected?",
          options: ["Yes", "No, there's no line between them"], answer: 0,
          why: "Every ground symbol is a portal to the same shared 0 V spot. On the real circuit board, they all connect to one big sheet of copper.", figure: "schematic" },
        { ask: "The GPIO1 line crosses the line below R3. There's no dot. Are they connected?", figure: "schematic",
          options: ["Yes, they touch", "No, they only cross"], answer: 1,
          why: "No dot means it's a bridge, not a crossing — the two wires pass right by without touching." },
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
        after: "You just turned a schematic into a working circuit! Later you'll draw your own schematics in **KiCad** — a free app for designing circuit boards — and turn them into real boards.",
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
        after: "KiCad watches out for slips like this for you — it compares your finished board against your schematic and flags any connection that doesn't match.",
      },
      recap: ["A schematic is a subway map of connections, not physical spots.", "Matching ground symbols, power arrows, and labels are all joined together.", "Dot = connected; no dot = wires just cross without touching."],
      book: [{ section: "7.2", title: "Constructing Circuits" }, { section: "7.3", title: "Multimeters" }],
    },
  ],
};
