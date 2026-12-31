import { board, part, wires, type Board, type Part } from "../engine/board";
import * as fmt from "../ui/format";
import { between, sayNum, type Module } from "./types";

const lock = { locked: true, fixed: true };
const lamp = (at: string, extra: Partial<Part> = {}) => part("lamp", at, 100, { ...lock, ...extra });

/** Battery on the left, something on the right, a switch on top. */
const lampLoop = (closed: boolean, opts: Partial<Part> = {}) => board(4, 4, [
  part("battery", "0,2 0,1", 3, lock), wires("0,1 0,0 1,0", opts), part("switch", "1,0 2,0", 0, { closed, ...opts }),
  wires("2,0 3,0 3,1", opts), lamp("3,1 3,2"), wires("3,2 3,3 0,3 0,2", opts),
]);

const ohmLoop = (v: number, r: number, opts: Partial<Part> = {}) => board(4, 4, [
  part("battery", "0,2 0,1", v, lock), wires("0,1 0,0 3,0 3,1", { locked: true }),
  part("resistor", "3,1 3,2", r, opts), wires("3,2 3,3 0,3 0,2", { locked: true }),
]);

const seriesR = () => board(4, 4, [
  part("battery", "0,2 0,1", 3), wires("0,1 0,0 3,0"), part("resistor", "3,0 3,1", 1000), wires("3,1 3,2"),
  part("resistor", "3,2 3,3", 1000), wires("3,3 0,3 0,2"),
]);
const twoAcross = (v: number, a: Part, b: Part, opts: Partial<Board> = {}, w: Partial<Part> = {}) => board(4, 4, [
  part("battery", "0,2 0,1", v, lock), wires("0,1 0,0 3,0 3,1", w), wires("2,0 2,1", w), a, b,
  wires("2,2 2,3", w), wires("3,2 3,3 0,3 0,2", w),
], opts);
const parallelR = () => twoAcross(3, part("resistor", "2,1 2,2", 1000), part("resistor", "3,1 3,2", 1000));

const threeCells = (flip: boolean) => board(4, 4, [
  part("battery", "0,3 0,2", 1.5, { fixed: true }),
  part("battery", flip ? "0,1 0,2" : "0,2 0,1", 1.5, { fixed: true }),
  part("battery", "0,1 0,0", 1.5, { fixed: true }),
  wires("0,0 3,0 3,1"), part("lamp", "3,1 3,2", 150, { ...lock, rated: 0.135 }), wires("3,2 3,3 0,3"),
]);

const E12 = [47, 100, 220, 330, 470, 680, 1000, 2200, 4700, 10000];

export const module1: Module = {
  id: "basics", title: "Voltage, current and resistance", tone: "yellow",
  lessons: [
    {
      id: "loop", title: "Current needs a loop", minutes: 12,
      board: "Every part in your gadget works because current can leave the battery and find its way back. Lose the way back, and nothing happens.",
      read: [
        { p: "Everything in this course is about moving **electric charge**. Charge is a property that some particles have, the way they have mass. It comes in two kinds, positive and negative. Opposite kinds attract, and like kinds repel." },
        { p: "In a wire, the charge that moves is carried by **electrons**: tiny negative particles that are already in the metal, all the way along. We measure charge in **coulombs (C)**. One coulomb is about 6 billion billion electrons, so think of it as a bucketful." },
        { p: "A battery uses chemistry to keep charge moving around a loop: out of its **+** side, through your circuit, and back into its **−** side. **Current** is how much charge passes a point each second. It's measured in **amps (A)**, and 1 amp is 1 coulomb per second. Small electronics run on thousandths of an amp: **milliamps (mA)**." },
        { demo: {
          label: "A battery, a switch and a lamp", tip: "Tap the switch.",
          make: () => lampLoop(false),
          readouts: s => [{ label: "Current", value: fmt.amps(s.amps.get("LA1")!) }, { label: "Charge each second", value: `${Math.abs(s.amps.get("LA1")!).toFixed(2)} C` }],
        } },
        { p: "Open the switch and the change travels around this small loop so fast that the current seems to stop everywhere at once. The charge is already in the wire, all the way round, like water filling a pipe. Block it in one place and none of it can move." },
        { h: "What the lamp takes" },
        { p: "The lamp doesn't use up charge. As many electrons come out as go in, so the current is the same on both sides." },
        { p: "What it takes is **energy**: the ability to make something happen, such as heat, light or movement. The battery gives each coulomb some energy. Inside the lamp, the electrons have to squeeze through a very thin wire, where they keep bumping into its atoms. That hands over the energy, and the wire gets so hot that it glows." },
        { h: "The dangerous kind of loop" },
        { warn: "Join + to − with only wire and there's almost nothing to slow the current. That's a **short circuit**. A small lithium battery like the one your gadget will use can overheat and catch fire this way. Here you can short things for free, so try it when you're curious." },
        { p: "The white dots show current going from + to −. That rule was set before anyone knew about electrons, which really drift from − to +. It doesn't matter for the sums: negative charge moving one way has the same effect as positive charge moving the other way. So every circuit drawing still uses + to −, and so do we." },
      ],
      predict: [
        { ask: "The switch is now on the − side, after the lamp. It's open. What does the lamp do?",
          options: ["It lights, because current reaches it first", "It stays dark", "It lights dimly"], answer: 1,
          why: "The loop is broken, and it doesn't matter where. With no way back to −, no current flows at all.",
          show: { label: "The switch after the lamp", tip: "Tap the switch to check.", make: () => board(4, 4, [
            part("battery", "0,2 0,1", 3), wires("0,1 0,0 3,0 3,1"), lamp("3,1 3,2"), wires("3,2 3,3 2,3"),
            part("switch", "2,3 1,3", 0), wires("1,3 0,3 0,2")]),
            readouts: s => [{ label: "Current", value: fmt.amps(s.amps.get("LA1")!) }] } },
        { ask: "30 mA flows into the lamp. How much flows out of its other end?",
          options: ["Less than 30 mA, the lamp uses some", "Exactly 30 mA", "None, it all becomes light"], answer: 1,
          why: "Current is the same all the way round a single loop. Every coulomb that goes in comes out again. It has just handed over its energy as heat and light on the way through.",
          show: { label: "One lamp, one loop", make: () => lampLoop(true), readouts: s => [{ label: "Into the lamp", value: fmt.amps(s.amps.get("W3")!) }, { label: "Out of the lamp", value: fmt.amps(s.amps.get("W5")!) }] } },
      ],
      build: {
        title: "Switch the lamp", goal: "Wire the battery and lamp into a loop, with a switch that turns the lamp on and off.",
        start: board(4, 4, [part("battery", "0,2 0,1", 3, lock), lamp("3,1 3,2")]),
        kit: [{ type: "wire" }, { type: "switch" }],
        checks: [
          { label: "Lamp lights with the switch closed", test: c => c.of("switch").length > 0 && c.allClosed(true).across("LA1") > 2.7 },
          { label: "Lamp is dark with the switch open", test: c => c.of("switch").length > 0 && c.allClosed(false).across("LA1") < 0.1 },
          { label: "No short circuit either way", test: c => c.of("wire").length > 0 && !c.allClosed(true).sol.short && !c.allClosed(false).sol.short },
        ],
        hints: ["Current has to leave +, pass through the switch and the lamp, and come back to −. Trace that path with your finger first.",
          "Drag along the top from the battery's + to the lamp, leaving one gap for the switch. Then drag along the bottom, from the lamp back to −."],
        solution: lampLoop(true),
        after: "One loop, one switch. Where you put the switch doesn't matter, because the same current passes every point.",
      },
      debug: {
        title: "Dark lamp", goal: "The switch is closed, but the lamp stays dark. There are **two** faults: something is missing, and something shouldn't be there.",
        start: board(4, 4, [
          part("battery", "0,2 0,1", 3, lock), wires("0,1 0,0 1,0"), part("switch", "1,0 2,0", 0, { closed: true, ...lock }),
          wires("2,0 3,0 3,1"), lamp("3,1 3,2"), wires("3,2 3,3 2,3"), wires("1,3 0,3 0,2"), wires("3,1 2,1 2,2 3,2"),
        ]),
        kit: [{ type: "wire" }],
        checks: [
          { label: "Lamp lights", test: c => c.allClosed(true).across("LA1") > 2.7 },
          { label: "No short circuit", test: c => !c.allClosed(true).sol.short && c.allClosed(true).amps("BT1") > 0.001 },
        ],
        hints: ["Follow the path from + with your finger. Where can't you go on?",
          "After you close the gap, current has two ways past the lamp. One of them is a bare wire. Tap a wire to select it, then remove it."],
        solution: lampLoop(true),
        after: "Current doesn't only take the easiest path, but a bare wire is so much easier than the lamp that practically all of it goes that way. A stray blob of solder, the metal that joins parts to a board, does exactly this in real life.",
      },
      recap: ["Current flows only in a complete loop, from + back to −.", "It's the same everywhere in a single loop.", "Wire straight from + to − is a short circuit, and dangerous with real batteries."],
      book: [{ section: "2.2", title: "Electric Current" }, { section: "2.11", title: "Electric Circuits" }, { section: "2.16", title: "Open and Short Circuits" }],
    },
    {
      id: "voltage", title: "Voltage is a difference", minutes: 14,
      board: "Your gadget runs on three voltages: 5 V from USB, 3 to 4.2 V from the battery, and 3.3 V for the ESP32, the small computer that runs it. All of them are measured from the same ground.",
      read: [
        { p: "If current is the flow, **voltage** is the push behind it. It's measured in volts (V), and it's always a **difference between two points**, like height. “This shelf is 2 m high” only means something if you know where you measured from." },
        { p: "So we pick one point, call it **ground**, and say it's at 0 V. Usually that's the battery's − side. Every other voltage is measured from there." },
        { p: "What does the number mean? Voltage tells you **how much energy each coulomb gains or loses** between two points. Energy is measured in **joules (J)**, and 1 volt is 1 joule per coulomb. For a feel of the size, lifting an apple by one metre takes about 1 joule." },
        { p: "A **cell** is one battery unit, like a single AA, which gives 1.5 V. Whatever provides the voltage in a circuit is called the **supply**. It can be one cell, several, or a USB port." },
        { demo: {
          label: "Two 1.5 V cells and a lamp", tip: "Follow the height around the loop. Drag the red + and black − to measure between any two pads.",
          make: () => board(4, 4, [part("battery", "0,3 0,2", 1.5), part("battery", "0,2 0,1", 1.5), wires("0,1 0,0 3,0 3,1"), lamp("3,1 3,2"), wires("3,2 3,3 0,3")], { gnd: [0, 3] }),
          profile: [{ at: [0, 3], label: "−" }, { at: [0, 2], label: "Cell 1" }, { at: [0, 1], label: "Cell 2" }, { at: [3, 1], label: "Wire" }, { at: [3, 2], label: "Lamp" }, { at: [0, 3], label: "Wire" }],
          meter: { red: [0, 1], black: [0, 3] },
        } },
        { p: "Each cell gives every coulomb 1.5 joules, so the voltage rises by 1.5 V. The wires are level: charge loses practically no energy there. In the lamp it hands over all 3 joules, so the voltage falls by 3 V. We say the lamp **drops** 3 V, or that there are 3 V **across** it. **What goes up around a loop must come down again.**" },
        { h: "Measuring voltage" },
        { p: "A **multimeter** is the tool that measures voltage, current and resistance. Set to volts, it's a voltmeter. It has two **probes**, metal tips on wires, because voltage needs two points. It shows **red minus black**. Swap the probes and the same number turns negative. You touch the probes to a circuit from outside and never have to cut a wire." },
        { p: "Cells in line, each + touching the next −, **add up**. If one is the wrong way round, it subtracts." },
      ],
      predict: [
        { ask: "You put the red probe on the − side of a 1.5 V cell and the black probe on its + side. What does the meter show?",
          options: ["1.5 V", "0 V", "−1.5 V"], answer: 2,
          why: "The meter shows red minus black: 0 V − 1.5 V. A minus sign usually just means your probes are swapped.",
          show: { label: "One cell and a meter", tip: "Swap the probes and see.", make: () => board(3, 3, [part("battery", "0,2 0,1", 1.5)], { gnd: [0, 2] }), meter: { red: [0, 2], black: [0, 1] } } },
        { ask: "Two 1.5 V cells are in line, but one is backwards. What does the pair give?",
          options: ["3 V", "1.5 V", "0 V"], answer: 2,
          why: "One lifts by 1.5 V, the other drops by 1.5 V. They cancel out exactly.",
          show: { label: "Two cells, one flipped", tip: "Move the probes to check each cell.", make: () => board(4, 4, [part("battery", "0,3 0,2", 1.5), part("battery", "0,1 0,2", 1.5), wires("0,1 0,0 3,0 3,1"), lamp("3,1 3,2"), wires("3,2 3,3 0,3")], { gnd: [0, 3] }), meter: { red: [0, 1], black: [0, 3] } } },
      ],
      build: {
        title: "Stack some cells", goal: "This lamp needs **4.5 V**. You only have 1.5 V cells.",
        start: board(4, 4, [part("battery", "0,3 0,2", 1.5, lock), part("lamp", "3,1 3,2", 150, { ...lock, rated: 0.135 })], { gnd: [0, 3] }),
        kit: [{ type: "wire" }, { type: "battery", values: [1.5] }],
        meter: { red: [3, 1], black: [3, 2] },
        checks: [
          { label: "Lamp gets 4.5 V", test: c => between(c.across("LA1"), 4.4, 4.6), now: c => sayNum(c.across("LA1"), fmt.volts) },
          { label: "No short circuit", test: c => !c.sol.short && c.amps("LA1") > 0.001 },
        ],
        hints: ["Three cells of 1.5 V in line make 4.5 V, if they all point the same way.",
          "Put two more cells above the first, each with + at the top. Then wire the top across to the lamp and the lamp back to the bottom. If a cell points the wrong way, select it and flip it."],
        solution: { ...threeCells(false), gnd: [0, 3] },
        after: "That's all a “4.5 V battery” is. Your gadget uses one lithium cell instead. On its own it gives 4.2 V when full, and about 3 V when it's nearly empty.",
      },
      debug: {
        title: "Weak lamp", goal: "Three 1.5 V cells should give 4.5 V, but the lamp barely glows. Use the meter to find out why, then fix it.",
        start: { ...threeCells(true), gnd: [0, 3] },
        kit: [{ type: "wire" }, { type: "battery", values: [1.5] }],
        meter: { red: [3, 1], black: [3, 2] },
        checks: [{ label: "Lamp gets 4.5 V", test: c => between(c.across("LA1"), 4.4, 4.6), now: c => sayNum(c.across("LA1"), fmt.volts) }],
        hints: ["Leave the black probe on the bottom pad and climb the stack with the red one. The voltage should rise at every cell.",
          "The middle cell takes 1.5 V away instead of adding it. Select it and tap Flip."],
        solution: { ...threeCells(false), gnd: [0, 3] },
        after: "Keep black on ground and walk red through the circuit until a number surprises you. That one habit finds most faults on real boards.",
      },
      recap: ["Voltage is always measured between two points.", "Ground is the point we agree to call 0 V.", "Around any loop, the rises and drops cancel out."],
      book: [{ section: "2.3", title: "Voltage" }, { section: "2.10", title: "Grounds" }, { section: "2.14", title: "Measuring Voltage, Current, and Resistance" }, { section: "2.15", title: "Combining Batteries" }],
    },
    {
      id: "ohm", title: "Ohm's law", minutes: 16,
      board: "You'll use this one line for almost every resistor on your board: the ones that protect the lights, keep signals steady, and help measure the battery.",
      read: [
        { p: "A **resistor** makes it harder for current to flow. Its **resistance** is measured in **ohms (Ω)**: with 1 volt across it, 1 ohm lets 1 amp through. More voltage gives more current, and more resistance gives less. That's the whole law:" },
        { formula: "I = V ÷ R", say: "I is current, V is voltage and R is resistance. The I comes from “intensity”." },
        { demo: {
          label: "One battery, one resistor", tip: "Move both sliders and watch the current.",
          controls: [
            { kind: "slider", id: "v", label: "Voltage", min: 1, max: 9, step: 0.5, start: 5, show: fmt.cell },
            { kind: "slider", id: "r", label: "Resistance", min: 200, max: 2000, step: 100, start: 500, show: fmt.ohms },
          ],
          make: v => ohmLoop(v.v, v.r),
          bars: s => [{ label: "Current", value: s.amps.get("R1")!, max: 0.045, show: fmt.amps(s.amps.get("R1")!), tone: "coral" }],
        } },
        { p: "Turn it around when you know the other two: **V = I × R** and **R = V ÷ I**. In practice you'll mostly pick a current and work out the resistor." },
        { h: "Big and small numbers" },
        { p: "A letter in front of a unit saves writing zeros. **Kilo (k)** means a thousand and **mega (M)** a million. **Milli (m)** means a thousandth and **micro (µ)** a millionth. So 1 kΩ, a **kilohm**, is 1000 Ω, and 1 µA is a thousandth of 1 mA." },
        { p: "A shortcut worth keeping: **volts ÷ kilohms = milliamps**. So 5 V across 1 kΩ is 5 mA, and 3.3 V across 10 kΩ is 0.33 mA. No zeros to count." },
        { h: "You can't buy every value" },
        { p: "Resistors come in standard steps such as 100, 220, 330, 470 and 680, then the same again times ten. Pick a nearby value and check that the resulting current and heat are safe. The coloured bands show the value: two digits, then how many zeros. The last band, often gold, says how accurate it is. Gold means within 5%." },
        { p: "Each colour is a number: black 0, brown 1, red 2, orange 3, yellow 4, green 5, blue 6, violet 7, grey 8, white 9. So yellow, violet, brown is 4, 7 and one zero: 470 Ω." },
        { p: "The V in the formula is the voltage **across that resistor**, from one end to the other. It isn't always the battery voltage. That matters from the next lesson on." },
        { h: "Two honest warnings" },
        { p: "Not everything follows this law. Batteries, chips and most modern lights don't. A real lamp only roughly does, because its resistance rises as it heats up. The lamps in this app are simplified: they behave like plain resistors." },
        { warn: "Here you just tap a part to see its current. A real multimeter has to be **part of the loop** to measure current, so you open the loop and put the meter in the gap. Never touch a meter set to amps across a battery. It acts like a bare wire, so that's a short circuit." },
      ],
      predict: [
        { ask: "You double the resistance and keep the voltage. What happens to the current?",
          options: ["It doubles", "It halves", "It stays the same"], answer: 1,
          why: "R is on the bottom of V ÷ R. Twice the resistance, half the current.",
          show: { label: "Change the resistance", controls: [{ kind: "slider", id: "r", label: "Resistance", min: 500, max: 2000, step: 100, start: 500, show: fmt.ohms }], make: v => ohmLoop(5, v.r), readouts: s => [{ label: "Current", value: fmt.amps(s.amps.get("R1")!) }] } },
        { ask: "There's 3.3 V across a 1 kΩ resistor. How much current flows?",
          options: ["0.33 mA", "3.3 mA", "33 mA"], answer: 1,
          why: "Volts ÷ kilohms = milliamps: 3.3 ÷ 1 = 3.3 mA.",
          show: { label: "3.3 V across 1 kΩ", make: () => ohmLoop(3.3, 1000), readouts: s => [{ label: "Current", value: fmt.amps(s.amps.get("R1")!) }] } },
      ],
      build: {
        title: "Set the current", goal: "Pick a resistor so that about **10 mA** flows from the 5 V supply. Within 10% is close enough.",
        start: board(4, 4, [part("battery", "0,2 0,1", 5, { ...lock, name: "5 V" }), wires("0,1 0,0 3,0 3,1", { locked: true }), wires("3,2 3,3 0,3 0,2", { locked: true })]),
        kit: [{ type: "resistor", values: E12 }],
        checks: [{ label: "Current is 9 to 11 mA", test: c => between(c.amps("BT1"), 0.009, 0.011), now: c => sayNum(c.amps("BT1"), fmt.amps) }],
        hints: ["You know the voltage and the current you want. R = V ÷ I.", "5 V ÷ 10 mA = 500 Ω. 470 Ω is the nearest value in our kit. Check the current."],
        solution: ohmLoop(5, 470),
        after: "500 Ω was the ideal and 470 Ω gives 10.6 mA. Real parts vary by a few percent anyway, so “close” is normal in electronics.",
      },
      debug: {
        title: "Ten times too much", goal: "The design says 2.2 mA should flow from 3.3 V. The meter says 22 mA. Tap R1, work out what went wrong, and fix it.",
        start: ohmLoop(3.3, 150),
        kit: [{ type: "resistor", values: [15, 150, 1500, 15000, 150000] }],
        checks: [{ label: "Current is about 2.2 mA", test: c => between(c.amps("BT1"), 0.002, 0.0024), now: c => sayNum(c.amps("BT1"), fmt.amps) }],
        hints: ["What resistance gives 2.2 mA from 3.3 V? Volts ÷ milliamps = kilohms.", "It should be 1.5 kΩ, but someone fitted 150 Ω. Select R1 and change its value."],
        solution: ohmLoop(3.3, 1500),
        after: "On 150 Ω the third band is brown, and on 1.5 kΩ it's red. Being off by exactly ten times nearly always means one zero too many or too few, so check the third band.",
      },
      recap: ["I = V ÷ R. Volts ÷ kilohms = milliamps.", "V is the voltage across that one part, not always the battery's.", "Check that the value you can get meets the current and power limits."],
      book: [{ section: "2.5", title: "Resistance, Resistivity, Conductivity" }, { section: "2.12", title: "Ohm's Law and Resistors" }, { section: "3.5", title: "Resistors" }],
    },
    {
      id: "series-parallel", title: "Series and parallel", minutes: 14,
      board: "On your board, the ESP32, screen, motion sensor and buzzer all hang side by side on the 3.3 V line. Their currents add up, and that total decides how strong the power supply must be and how long the battery lasts.",
      read: [
        { p: "There are only two ways to join two parts. In **series** they're one after the other, so the same current goes through both. In **parallel** they're side by side, so both get the same voltage." },
        { demo: {
          label: "Two 1 kΩ resistors on 3 V", tip: "Switch between the two. Watch the total.",
          controls: [{ kind: "choice", id: "how", label: "Joined in", options: ["Series", "Parallel"], start: 0 }],
          make: v => (v.how ? parallelR() : seriesR()),
          bars: s => [
            { label: "From the battery", value: s.amps.get("BT1")!, max: 0.006, show: fmt.amps(s.amps.get("BT1")!), tone: "coral" },
            { label: "Through R1", value: s.amps.get("R1")!, max: 0.006, show: fmt.amps(s.amps.get("R1")!), tone: "yellow" },
            { label: "Through R2", value: s.amps.get("R2")!, max: 0.006, show: fmt.amps(s.amps.get("R2")!), tone: "yellow" },
          ],
        } },
        { p: "**Series:** resistances add, because the current has to get through both. Two of 1 kΩ act like 2 kΩ, and each drops half the voltage." },
        { p: "**Parallel:** the total is always **less than the smallest one**, because you've opened a second path, and each path **draws** (takes) its own current from the supply. Two equal resistors side by side act like half of one." },
        { formula: "R = (R1 × R2) ÷ (R1 + R2)", say: "Two resistors in parallel. Use the same unit for both, and the answer is in that unit too." },
        { h: "Two rules that never fail" },
        { p: "**Where wires meet, called a junction, current in equals current out.** Charge can't pile up." },
        { p: "**Around any loop, the voltage rises equal the drops.** You saw this one as heights." },
        { p: "Together they're called Kirchhoff's laws. Add Ohm's law and you can work out any circuit made of batteries and resistors." },
      ],
      predict: [
        { ask: "Two 1 kΩ resistors are in parallel. What single resistor would do the same job?",
          options: ["2 kΩ", "1 kΩ", "500 Ω"], answer: 2,
          why: "Twice as many paths, half the resistance: (1 × 1) ÷ (1 + 1) = 0.5 kΩ.",
          show: { label: "Two 1 kΩ resistors in parallel", make: () => parallelR(), readouts: s => [{ label: "From the battery", value: fmt.amps(s.amps.get("BT1")!) }, { label: "3 V ÷ that current", value: fmt.ohms(3 / s.amps.get("BT1")!) }] } },
        { ask: "You plug one more sensor into the 3.3 V line, in parallel with the rest. What happens to the current in the other parts?",
          options: ["It drops, because they have to share", "It stays the same, but the total goes up", "It goes up"], answer: 1,
          why: "Each part still sees 3.3 V, so each draws what it did before. The supply provides the extra, as long as it can keep up.",
          show: { label: "A second lamp on a switch", tip: "Tap the switch to add the second lamp.", make: () => board(4, 4, [part("battery", "0,2 0,1", 3), wires("0,1 0,0 3,0"), wires("2,0 2,1"), lamp("2,1 2,2"), wires("2,2 2,3"), part("switch", "3,0 3,1"), lamp("3,1 3,2"), wires("3,2 3,3 0,3 0,2")]),
            readouts: s => [{ label: "First lamp", value: fmt.amps(s.amps.get("LA1")!) }, { label: "Total", value: fmt.amps(s.amps.get("BT1")!) }] } },
      ],
      build: {
        title: "Only one value left", goal: "You have a pile of 1 kΩ resistors and nothing else. Draw exactly **2 mA** from the 3 V battery.",
        start: board(4, 4, [part("battery", "0,2 0,1", 3, lock)]),
        kit: [{ type: "wire" }, { type: "resistor", values: [1000] }],
        checks: [{ label: "Battery gives 2 mA", test: c => between(c.amps("BT1"), 0.00194, 0.00206), now: c => sayNum(c.amps("BT1"), fmt.amps) }],
        hints: ["3 V ÷ 2 mA = 1.5 kΩ. How do you make 1.5 out of ones?", "1.5 = 1 + 0.5, and two 1 kΩ side by side make 0.5 kΩ. So put one resistor in line with a pair in parallel."],
        solution: board(4, 4, [part("battery", "0,2 0,1", 3, lock), wires("0,1 0,0"), part("resistor", "0,0 1,0", 1000), wires("1,0 3,0"),
          part("resistor", "2,0 2,1", 1000), part("resistor", "3,0 3,1", 1000), wires("2,1 2,3"), wires("3,1 3,3 0,3 0,2")]),
        after: "The full 2 mA goes through the first resistor, then splits into 1 mA each. People really do this when the right value is out of stock.",
      },
      debug: {
        title: "Two dim lamps", goal: "Each lamp is made for 3 V, and the battery gives 3 V. So why are both dim? Rewire them so both shine fully.",
        start: board(4, 4, [part("battery", "0,2 0,1", 3, lock), wires("0,1 0,0 3,0 3,1"), lamp("2,1 2,2"), lamp("3,1 3,2"),
          wires("3,2 2,2"), wires("2,1 1,1 1,3 0,3 0,2")]),
        kit: [{ type: "wire" }],
        checks: [
          { label: "First lamp gets 3 V", test: c => between(c.across("LA1"), 2.9, 3.1), now: c => sayNum(c.across("LA1"), fmt.volts) },
          { label: "Second lamp gets 3 V", test: c => between(c.across("LA2"), 2.9, 3.1), now: c => sayNum(c.across("LA2"), fmt.volts) },
        ],
        hints: ["Trace the path from +. How many lamps does the same current go through before it's back?",
          "They're in series, so each gets 1.5 V. Both tops need to reach +, and both bottoms need to reach −. Start by removing the wire on the left of the first lamp's top."],
        solution: board(4, 4, [part("battery", "0,2 0,1", 3, lock), wires("0,1 0,0 3,0 3,1"), wires("2,0 2,1"), lamp("2,1 2,2"), lamp("3,1 3,2"),
          wires("3,2 2,2 1,2 1,3 0,3 0,2")]),
        after: "This is why things that need the same voltage go in parallel: house lights, USB ports, and every chip on your board.",
      },
      recap: ["Series: same current, voltages split, resistances add.", "Parallel: same voltage, currents add, total resistance drops.", "Current in equals current out at every junction."],
      book: [{ section: "2.12", title: "Ohm's Law and Resistors" }, { section: "2.17", title: "Kirchhoff's Laws" }],
    },
    {
      id: "power", title: "Power and heat", minutes: 15,
      board: "Turning 5 V into 3.3 V wastes the difference as heat. This lesson tells you how much, and whether a part the size of a rice grain can take it.",
      read: [
        { p: "**Power** is how fast a part turns electrical energy into something else: light, sound, motion or, very often, just heat. It's measured in **watts (W)**, and 1 watt is 1 joule per second." },
        { formula: "P = V × I", say: "Power is the voltage across a part times the current through it." },
        { demo: {
          label: "A 100 Ω resistor rated for ¼ W", tip: "Raise the voltage until it overheats.",
          controls: [{ kind: "slider", id: "v", label: "Voltage", min: 1, max: 9, step: 0.5, start: 3, show: fmt.cell }],
          make: v => ({ ...ohmLoop(v.v, 100), rating: 0.25 }),
          bars: s => [
            { label: "Current", value: s.amps.get("R1")!, max: 0.09, show: fmt.amps(s.amps.get("R1")!), tone: "yellow" },
            { label: "Power", value: s.watts.get("R1")!, max: 0.81, show: fmt.watts(s.watts.get("R1")!), tone: "coral" },
          ],
        } },
        { p: "The formula follows from what you already know. Volts are joules per coulomb, and amps are coulombs per second. Multiply them and the coulombs cancel out, leaving joules per second: watts." },
        { p: "Power climbs much faster than current. Double the voltage and the current doubles too, so you get **four times** the heat. For a resistor V is I × R, so you can also write **P = I² × R**." },
        { h: "Ratings are limits, not targets" },
        { p: "Every part has a maximum power. The resistors with wire legs in hobby kits usually take ¼ W. The tiny ones soldered flat onto a **PCB** take less, often around ⅒ W. PCB stands for printed circuit board: the finished board, where thin copper lines replace the wires. A good habit is to stay **below half the rating**, so the part stays cool and lasts." },
        { p: "**A preview of your board:** a **regulator** is a chip that turns a higher voltage into a steady lower one. A simple one going from 5 V to 3.3 V drops the other 1.7 V across itself. When the ESP32 uses Wi-Fi, it can draw about 300 mA in short bursts. During a burst that's 1.7 × 0.3 = 0.51 W of heat in one small chip. We'll come back to that in the power module." },
        { p: "Batteries are rated in **milliamp-hours (mAh)**: the current they give, times the hours they last. A 500 mAh battery can give 50 mA for about 10 hours. Real life gives you a bit less." },
      ],
      predict: [
        { ask: "You double the voltage across a resistor. How much more heat does it make?",
          options: ["The same", "Twice as much", "Four times as much"], answer: 2,
          why: "Double the voltage also doubles the current, and P = V × I. Two times two is four.",
          show: { label: "Heat in a 100 Ω resistor", controls: [{ kind: "slider", id: "v", label: "Voltage", min: 1, max: 6, step: 0.5, start: 2, show: fmt.cell }], make: v => ({ ...ohmLoop(v.v, 100), rating: 0.5 }), readouts: s => [{ label: "Heat", value: fmt.watts(s.watts.get("R1")!) }] } },
        { ask: "A simple regulator turns 5 V into 3.3 V while 200 mA flows through it. How much heat does the regulator make?",
          options: ["0.34 W", "0.66 W", "1 W"], answer: 0,
          why: "In a simple regulator, the same 200 mA goes in and comes out, and the regulator drops 5 − 3.3 = 1.7 V. So it makes 1.7 × 0.2 = 0.34 W of heat. The other 0.66 W goes to the parts it feeds.",
          show: { label: "5 V in, 3.3 V out, 200 mA", make: () => board(4, 4, [part("battery", "0,2 0,1", 5, { name: "5 V" }), wires("0,1 0,0 1,0"), part("ldo", "1,0 3,0", 0.25), wires("2,0 2,3"), part("resistor", "3,0 3,1", 16.5), wires("3,1 3,3 0,3 0,2")], { rating: 1 }),
            readouts: s => [{ label: "Heat in the regulator", value: fmt.watts(s.watts.get("U1")!) }, { label: "Reaches the load", value: fmt.watts(s.watts.get("R1")!) }] } },
      ],
      build: {
        title: "Share the work", goal: "A **load** is anything that draws current. Build one that draws about **50 mA** from the 5 V supply, without giving any resistor more than its **⅛ W (125 mW)**.",
        start: board(4, 4, [part("battery", "0,2 0,1", 5, { ...lock, name: "5 V" })], { rating: 0.125 }),
        kit: [{ type: "wire" }, { type: "resistor", values: [47, 100, 220, 470] }],
        checks: [
          { label: "Current is 45 to 55 mA", test: c => between(c.amps("BT1"), 0.045, 0.055), now: c => sayNum(c.amps("BT1"), fmt.amps) },
          { label: "Every resistor stays under 125 mW", test: c => c.amps("BT1") > 0.001 && c.cool, now: c => { const w = Math.max(0, ...c.of("resistor").map(p => c.sol.watts.get(p.id) ?? 0)); return c.sol.short ? "short circuit" : w > 0 ? `hottest ${fmt.watts(w)}` : undefined; } },
        ],
        hints: ["One 100 Ω resistor gives the right current, but it would have to burn 5 V × 50 mA = 250 mW on its own. Share the heat.",
          "Two 220 Ω resistors in parallel act like 110 Ω, and each one takes half the heat."],
        solution: twoAcross(5, part("resistor", "2,1 2,2", 220), part("resistor", "3,1 3,2", 220), { rating: 0.125 }),
        after: "Two 220 Ω resistors make 114 mW each. That passes, but it's close to the limit. Remember the half-rating habit: two pairs of 100 Ω would make only about 63 mW each. People use loads like this to test a new power supply before trusting it with a real board.",
      },
      debug: {
        title: "Something smells hot", goal: "R1 is meant to drop 9 V down to **3 V** for the lamp. The lamp is far too bright and R1 is cooking. Fix both. These resistors take ⅛ W.",
        start: board(4, 4, [part("battery", "0,2 0,1", 9, lock), wires("0,1 0,0 1,0"), part("resistor", "1,0 2,0", 47), wires("2,0 3,0 3,1"), lamp("3,1 3,2"), wires("3,2 3,3 0,3 0,2")], { rating: 0.125 }),
        kit: [{ type: "wire" }, { type: "resistor", values: [47, 100, 220, 470] }],
        checks: [
          { label: "Lamp gets about 3 V", test: c => between(c.across("LA1"), 2.7, 3.3), now: c => sayNum(c.across("LA1"), fmt.volts) },
          { label: "Every resistor stays under 125 mW", test: c => c.amps("BT1") > 0.001 && c.cool, now: c => { const w = Math.max(0, ...c.of("resistor").map(p => c.sol.watts.get(p.id) ?? 0)); return c.sol.short ? "short circuit" : w > 0 ? `hottest ${fmt.watts(w)}` : undefined; } },
        ],
        hints: ["The lamp uses 30 mA at 3 V. The other 6 V has to drop across the resistor. What value is that, and how much heat?",
          "6 V ÷ 30 mA = 200 Ω, but that makes 180 mW, too much for one. Use two 100 Ω in series: remove a wire next to R1 and put the second one there."],
        solution: board(4, 4, [part("battery", "0,2 0,1", 9, lock), wires("0,1 0,0"), part("resistor", "0,0 1,0", 100), part("resistor", "1,0 2,0", 100), wires("2,0 3,0 3,1"), lamp("3,1 3,2"), wires("3,2 3,3 0,3 0,2")], { rating: 0.125 }),
        after: "It works, but look at the cost: the lamp uses 90 mW and the resistors burn 180 mW. Two thirds of the energy never reaches the lamp. That's why **switching regulators** exist. They lower a voltage while wasting far less, and you'll meet them in the power module.",
      },
      recap: ["P = V × I. For a resistor, twice the voltage means four times the heat.", "Stay under half a part's rating when you can.", "Dropping voltage with a resistor or simple regulator always makes heat."],
      book: [{ section: "2.7", title: "Heat and Power" }, { section: "2.8", title: "Thermal Heat Conduction and Thermal Resistance" }],
    },
  ],
};
