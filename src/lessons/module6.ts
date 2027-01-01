import { bus, controls, usb, gpio, mic, screen, pins, pinNote, pinWiring, type Signal } from "./gadget";
import { board, part, wires } from "../engine/board";
import * as fmt from "../ui/format";
import { wire, type NetPart, type NetsExercise } from "../nets";
import type { Module } from "./types";

const two = (id: string, look: NetPart["look"], value?: number, values?: number[], name = ""): NetPart => ({ id, name, look, left: ["1"], right: ["2"], value, values });

// ---- Motion sensor ----
const sensor: NetPart = { id: "U3", name: "Motion sensor", look: "chip", left: ["VDD", "VDDIO", "GND"], right: ["SDA", "SCL", "CS", "SA0", "INT"] };
const sensorParts = [sensor, two("C1", "capacitor", 1e-7)];
const sensorChecks: NetsExercise["checks"] = [
  { label: "Both supplies on 3V3, and ground", test: c => c.is({ "U3.VDD": "3V3", "U3.VDDIO": "3V3", "U3.GND": "GND" }) },
  { label: "It speaks I²C, at address 0x6B", test: c => c.is({ "U3.CS": "3V3", "U3.SA0": "3V3", "U3.SDA": "SDA", "U3.SCL": "SCL" }) },
  { label: "INT has its own line to the ESP32", test: c => c.net("U3.INT") === "MOTION" },
  { label: "100 nF across the supply", test: c => c.between("capacitor", "3V3", "GND").length === 1 },
];
const sensorDone = wire({ U3: "VDD=3V3 VDDIO=3V3 GND=GND SDA=SDA SCL=SCL CS=3V3 SA0=3V3 INT=MOTION", C1: "1=3V3 2=GND" });

// ---- Knob, button, light, buzzer ----
const ioParts: NetPart[] = [
  { id: "U1", name: "ESP32-S3", look: "chip", left: pins(controls.slice(0, 2)), right: pins(controls.slice(2)), note: pinNote(controls) },
  { id: "RV1", name: "Knob", look: "knob", left: ["1"], right: ["wiper", "2"] },
  two("SW3", "button", undefined, undefined, "Button"), two("R5", "resistor", 330), { id: "D2", name: "LED", look: "led", left: ["A"], right: ["K"] },
  { id: "Q1", name: "N-MOSFET", look: "mosfet", left: ["G"], right: ["D", "S"] }, two("R6", "resistor", 100000),
  { id: "BZ1", name: "Buzzer", look: "buzzer", left: ["+"], right: ["−"] }, { id: "D3", name: "Flyback diode", look: "diode", left: ["A"], right: ["K"] },
];
const ioNets = ["3V3", "GND", "KNOB", "BUTTON", "LIGHT", "LED_A", "BUZZER", "BUZZ_LOW"];
const ioChecks: NetsExercise["checks"] = [
  { label: "Six separate signal nets, each clear of power and ground", test: c => c.separate(["RV1.wiper", "U1.GPIO4", "U1.GPIO5", "D2.A", "Q1.G", "Q1.D"], ["3V3", "GND"]) },
  { label: "Knob: ends on 3V3 and GND, wiper to GPIO2", test: c => c.joined("RV1.wiper", "U1." + gpio.KNOB) && [c.net("RV1.1"), c.net("RV1.2")].sort().join() === "3V3,GND" && !["3V3", "GND"].includes(c.net("RV1.wiper")!) },
  { label: "Button: from GPIO4 to ground", test: c => c.between("button", c.net("U1." + gpio.BUTTON), "GND").length === 1 },
  { label: "Light: GPIO5, resistor, LED, ground", test: c => c.net("D2.K") === "GND" && c.between("resistor", c.net("U1." + gpio.LIGHT), c.net("D2.A")).some(r => r.id === "R5") },
  { label: "Buzzer: switched by the MOSFET, gate held down by R6", test: c => c.joined("Q1.G", "U1." + gpio.BUZZER) && c.net("Q1.S") === "GND" && c.joined("Q1.D", "BZ1.−") && c.net("BZ1.+") === "3V3" && c.net("Q1.D") !== "3V3" && c.net("Q1.D") !== "GND" && c.between("resistor", c.net("Q1.G"), "GND").some(r => r.id === "R6") },
  { label: "Flyback diode points back to 3V3", test: c => c.joined("D3.A", "Q1.D") && c.net("D3.K") === "3V3" },
];
const ioDone = wire({ U1: pinWiring(controls), RV1: "1=GND wiper=KNOB 2=3V3", SW3: "1=BUTTON 2=GND", R5: "1=LIGHT 2=LED_A", D2: "A=LED_A K=GND", Q1: "G=BUZZER D=BUZZ_LOW S=GND", R6: "1=BUZZER 2=GND", BZ1: "+=3V3 −=BUZZ_LOW", D3: "A=BUZZ_LOW K=3V3" });

// ---- All blocks ----
// Bring the completed peripherals forward. Their signals already occupy GPIOs.
const peripherals = { U4: screen, U5: mic, IO: controls };
const reserved = Object.values(peripherals).flat();
const prewired = wire({
  U1: pinWiring(reserved),
  ...Object.fromEntries(Object.entries(peripherals).map(([id, signals]) => [id, signals.map(s => s + "=" + s).join(" ")])),
});
const core: Signal[] = [...usb, "BAT_SENSE", ...bus, "MOTION"];
const allParts: NetPart[] = [
  { id: "USB", name: "USB-C block", note: "Includes current control", look: "chip", left: ["D+", "D−"], right: ["5V out"] },
  { id: "CHG", name: "Charger", look: "chip", left: ["IN"], right: ["CELL"] },
  { id: "PATH", name: "Power path", look: "chip", left: ["USB in", "CELL"], right: ["OUT"] },
  { id: "REG", name: "Regulator", look: "chip", left: ["IN"], right: ["OUT"], note: "3.3 V, 800 mA" },
  { id: "DIV", name: "Battery divider", look: "chip", left: ["IN"], right: ["OUT"] },
  { id: "U1", name: "ESP32-S3", look: "chip", left: ["3V3", ...pins(core), ...pins(controls)], right: pins([...screen, ...mic]), note: pinNote(core) },
  { id: "U3", name: "Motion sensor", look: "chip", left: ["VDD"], right: ["SDA", "SCL", "INT"] },
  { id: "U4", name: "Screen", look: "chip", left: screen },
  { id: "U5", name: "Microphone", look: "chip", left: mic },
  { id: "IO", name: "Controls", look: "chip", left: controls },
];
const allNets = ["5V", "BAT", "VSYS", "3V3", ...core];
const allChecks: NetsExercise["checks"] = [
  { label: "USB feeds the charger and the power path", test: c => c.joined("USB.5V out", "CHG.IN", "PATH.USB in") && c.net("USB.5V out") === "5V" },
  { label: "The cell joins charger, power path and divider", test: c => c.joined("CHG.CELL", "PATH.CELL", "DIV.IN") && c.net("CHG.CELL") === "BAT" },
  { label: "The power path feeds the regulator, and it feeds the chips", test: c => c.net("PATH.OUT") === "VSYS" && c.net("REG.IN") === "VSYS" && c.joined("REG.OUT", "U1.3V3", "U3.VDD") && c.net("REG.OUT") === "3V3" },
  { label: "USB, battery sensing, I²C and motion interrupt reach separate pins", test: c =>
    c.is(prewired.nets) && c.separate(pins([...core, ...reserved]).map(p => "U1." + p), ["3V3", "5V", "BAT", "VSYS"]) &&
    c.joined("USB.D+", "U1." + gpio.USB_P) && c.joined("USB.D−", "U1." + gpio.USB_N) &&
    c.joined("DIV.OUT", "U1." + gpio.BAT_SENSE) && c.joined("U3.INT", "U1." + gpio.MOTION) &&
    c.joined("U3.SDA", "U1." + gpio.SDA) && c.joined("U3.SCL", "U1." + gpio.SCL) },
];
const allDone = wire({ USB: "D+=USB_P D−=USB_N", CHG: "IN=5V CELL=BAT", PATH: "CELL=BAT OUT=VSYS", REG: "IN=VSYS OUT=3V3", DIV: "IN=BAT OUT=BAT_SENSE", U1: "3V3=3V3 " + pinWiring(core), U3: "VDD=3V3 SDA=SDA SCL=SCL INT=MOTION" });
Object.assign(allDone.nets, prewired.nets);
allDone.nets["USB.5V out"] = "5V"; allDone.nets["PATH.USB in"] = "5V";
const allBroken = { nets: { ...allDone.nets, "REG.IN": "5V", "DIV.IN": "3V3", "U3.VDD": "VSYS", ["U1." + gpio.USB_N]: "USB_P", ["U1." + gpio.USB_P]: "USB_N" }, values: {} };

export const module6: Module = {
  id: "schematic-design", title: "Drawing your own schematic", tone: "peach",
  lessons: [
    {
      id: "datasheet", title: "Reading a datasheet", minutes: 13,
      board: "Nobody remembers by heart how a motion sensor wires up — everyone looks it up. Here is how to find the few parts that matter and skip the rest.",
      read: [
        { p: "Every chip comes with a **datasheet** — think of it like a car owner's manual. Nobody reads all 500 pages cover to cover. You flip straight to the five spots that tell you what fuel it takes, its speed limit, and where the plugs go:" },
        { p: "**1. Pin table:** names every leg and its job. **2. Absolute maximum ratings:** the “do not cross or it breaks” redline. **3. Recommended conditions:** the safe everyday supply voltage it actually wants. **4. Typical application:** a starter example circuit (always double-check it matches your exact part and supply). **5. Package drawing:** exact size drawings in millimetres for your PCB." },
        { figure: "datasheet" },
        { p: "Try reading the motion sensor's mini-datasheet above like a detective. Its safe everyday supply range is 1.7 to 3.6 V, so 3V3 fits nicely and 5V would cook it. **CS** tied HIGH tells it to speak I²C instead of SPI. **SA0** chooses its address ending (`0x6A` or `0x6B`). **INT** (interrupt) acts like a doorbell — the sensor rings it when moved, so the ESP32 can sleep until someone picks up the gadget." },
        { p: "Notice **VDD** (power for the sensor core) and **VDDIO** (power for its data pins). Splitting them lets a chip talk to lower-voltage controllers if needed. Here, both simply connect to 3V3, along with the trusty 100 nF decoupling capacitor." },
        { p: "One golden rule for unused pins: never guess that “unused” means “leave disconnected.” Check the pin table for “leave open,” “tie to GND,” or “tie to VDDIO.” An unused input must never float." },
      ],
      predict: [
        { ask: "Your only free supply is 5 V. Can this sensor run on it?", options: ["Yes, a bit more is fine", "No, its limit is 3.6 V"], answer: 1, why: "Its safe top limit is 3.6 V — feeding it 5 V crosses into the danger zone where it may act up or burn out. Always feed it 3V3.", figure: "datasheet" },
        { ask: "Another chip on the bus already uses 0x6A. Where do you connect SA0?", options: ["To ground", "To 3V3", "Leave it open"], answer: 1, why: "Tying SA0 HIGH switches this sensor's name tag to 0x6B so the two chips never talk over each other. Leaving it open makes it float at random.", figure: "datasheet" },
      ],
      build: {
        kind: "nets", title: "Wire it from the datasheet", goal: "Connect the motion sensor for **I²C at address 0x6B**. Send its interrupt to the MOTION line. The bus already has its pull-ups.", figure: "datasheet",
        parts: sensorParts, nets: ["3V3", "GND", "SDA", "SCL", "MOTION"], start: { nets: {}, values: {} }, checks: sensorChecks,
        hints: ["Go through the table line by line. Which pins choose a setting by being HIGH or LOW?", "VDD, VDDIO, CS and SA0 all go to 3V3. INT goes to MOTION. C1 goes from 3V3 to GND."],
        solution: sensorDone, after: "Five pins tied to power or ground, three signals, and one 100 nF capacitor. Once you know how to read a pin table, almost every sensor chip follows this exact recipe.",
      },
      debug: {
        kind: "nets", title: "The sensor that isn't there", goal: "Your program can't find the sensor at 0x6B. **Three** pins disagree with the datasheet.", figure: "datasheet",
        parts: sensorParts, nets: ["3V3", "GND", "SDA", "SCL", "MOTION"], checks: sensorChecks,
        start: wire({ U3: "VDD=3V3 VDDIO=GND GND=GND SDA=SDA SCL=SCL CS=GND SA0=GND INT=MOTION", C1: "1=3V3 2=GND" }),
        hints: ["Three pins sit on GND that shouldn't.", "VDDIO needs 3V3, or the data pins have no power. CS on GND selects SPI, so put it on 3V3. SA0 on GND means 0x6A, so put it on 3V3 too."],
        solution: sensorDone, after: "Whenever code prints “sensor not found,” check three things in order: wrong address pin, wrong mode pin (I²C vs SPI), or missing power.",
      },
      recap: ["Check five sections: pin table, absolute max, recommended supply, example circuit, and package drawing.", "Design for the recommended range — never treat absolute max as normal.", "Check what the pin table says for unused pins; never let an input float."],
      book: [{ section: "6.4", title: "Movement, Force, and Pressure" }, { section: "4.6", title: "Integrated Circuits" }],
    },
    {
      id: "inputs-outputs", title: "Knob, button, light and buzzer", minutes: 14,
      board: "Everything a person touches, sees, and hears on your gadget. You've already learned each circuit one by one — now we put all four on one page.",
      read: [
        { p: "Drawing a big schematic isn't one giant tangle of spaghetti — it's like snapping together LEGO bricks. You draw one small, separate block at a time, and link blocks only through clearly named nets." },
        { figure: "blocks" },
        { p: "**Knob:** ends on 3V3 and GND, middle wiper to an ADC1 pin. (Add a 100 nF capacitor from wiper to ground if readings wobble.)" },
        { p: "**Button:** wire straight from the pin to ground. Here the ESP32's built-in `INPUT_PULLUP` resistor does the job, saving a part on the board." },
        { p: "**Light:** pin → resistor → LED → ground. **Buzzer:** 3V3 → buzzer → N-type MOSFET → ground, with a flyback diode pointing up to 3V3 and a 100 kΩ pull-down keeping the gate quiet during start-up." },
        { p: "Smart naming habit: name nets after **what they do**, not which pin they happen to touch. `BUZZER` is much clearer than `GPIO21` — just like labelling a wall switch “Kitchen” instead of “Wire #4.” If you move the pin later, the meaning still makes total sense." },
      ],
      predict: [
        { ask: "The button has no resistor on the board. What holds its pin HIGH?", options: ["Nothing, it's a mistake", "The pull-up inside the ESP32", "The button itself"], answer: 1, why: "Your code turns on the chip's built-in pull-up with INPUT_PULLUP. Because internal resistors only switch on once code runs, startup pins like EN still need real resistors on the board.",
          show: { label: "The same thing inside the chip", tip: "Hold the button.", make: () => board(4, 4, [part("battery", "0,2 0,1", 3.3, { name: "3.3 V" }), wires("0,1 0,0 2,0"), part("resistor", "2,0 2,1", 45000, { id: "Inside" }), part("button", "2,1 2,2"), wires("2,2 2,3 0,3 0,2"), wires("2,1 3,1")], { gnd: [0, 3], pins: [{ id: "GPIO4", at: [3, 1], kind: "digital" }] }) } },
        { ask: "While the ESP32 starts, GPIO21 floats for a moment. What keeps the buzzer quiet?", options: ["The flyback diode", "The resistor from gate to ground", "The buzzer's coil"], answer: 1, why: "A MOSFET gate needs almost zero current to flip on, so stray static on a floating pin could set off the buzzer at power-up. The 100 kΩ pull-down spring keeps the gate safely at 0 V.",
          show: { label: "Gate held down by 100 kΩ", make: () => board(4, 4, [part("battery", "0,2 0,1", 3.3, { name: "3.3 V" }), wires("0,1 0,0 3,0"), part("coil", "3,0 3,1", 40), part("nmos", "3,1 3,3"), part("resistor", "2,2 2,3", 100000), wires("2,2 3,2"), wires("3,3 0,3 0,2")], { gnd: [0, 3] }), readouts: s => [{ label: "Gate", value: fmt.volts(s.volts.get("2,2") ?? 0) }, { label: "Through the buzzer", value: fmt.amps(s.amps.get("BZ1")!) }] } },
      ],
      build: {
        kind: "nets", title: "Four blocks on one page", goal: "Wire the knob, button, light and buzzer. The note on the ESP32 says which pin does what. The buzzer runs on 3V3.",
        parts: ioParts, nets: ioNets, start: { nets: {}, values: {} }, checks: ioChecks,
        hints: ["Do one block at a time, and check it off before you go on.", "R5 sits between LIGHT and LED_A. Q1: G on BUZZER, S on GND, D on BUZZ_LOW, together with the buzzer's − and the diode's A. R6 goes from BUZZER to GND. The diode's K goes to 3V3."],
        solution: ioDone, after: "Nine parts, four mini-circuits, zero tangled wires. That clean block-by-block flow is just what working in KiCad feels like.",
      },
      debug: {
        kind: "nets", title: "Design review", goal: "Before ordering, a second pair of eyes should look at it. That's you. Find the **three** mistakes.",
        parts: ioParts, nets: ioNets, checks: ioChecks,
        start: { nets: { ...ioDone.nets, "RV1.1": "3V3", "D3.A": "3V3", "D3.K": "BUZZ_LOW", "R6.2": "3V3" }, values: {} },
        hints: ["Take the blocks one by one and ask: where does the current go, and what happens at start-up?", "The knob has both ends on 3V3: one belongs on GND. The flyback diode is backwards: A goes to BUZZ_LOW and K to 3V3. R6 pulls the gate up instead of down: move it to GND."],
        solution: ioDone, after: "That backwards diode would have caused an instant short circuit, and the wrong pull-up on R6 would have set off the buzzer at every power-on. Ten minutes of calm review saves weeks waiting for replacement boards.",
      },
      recap: ["Build big schematics out of small, tidy blocks linked by net names.", "Name nets by job (BUZZER) instead of pin number (GPIO21).", "Review every single block before ordering."],
      book: [{ section: "7.2", title: "Constructing Circuits" }, { section: "6.3", title: "Proximity and Touch" }],
    },
    {
      id: "whole-schematic", title: "Putting it all together", minutes: 14,
      board: "Snap every block of your gadget together, double-check the power rails, and check every pin before moving to PCB layout.",
      read: [
        { p: "Think of your gadget's power wiring as four separate water pipes carrying different pressures. Confusing two pipes is the fastest way to break a board, so give each one a clear name:" },
        { p: "**5V:** alive only while USB is plugged in. **BAT:** straight from the lithium cell (3.0 to 4.2 V). **VSYS:** the output of your power path (whichever source is running the board right now). **3V3:** the calm output of your regulator, feeding the ESP32 and every sensor." },
        { figure: "power" },
        { p: "Next, do a quick **power budget** — add up the highest current if everything turns on at once: ESP32 on Wi-Fi (350 mA) + screen (40 mA) + buzzer (80 mA) + LED (5 mA) + sensor and mic (2 mA) = **477 mA**. Leaving room for the full recommended 500 mA for the ESP32 plus 127 mA for the rest gives 627 mA, which our 800 mA example covers. Check dropout, short bursts and heat too: at 4.7 V in and 477 mA out, the LDO makes ~0.67 W of heat at full blast." },
        { warn: "Watch total USB current. Charging at 213 mA while running at 477 mA pulls roughly 690 mA plus losses from USB. Here we assume the USB block found a 1.5 A charger. On a plain 500 mA computer port, you must pause charging during heavy loads — a special power-management chip is needed to do that automatically, because plain CC resistors and a basic charger chip cannot." },
        { p: "Your screen, microphone, and controls already have their assigned GPIOs. Keep GPIO7 open for the motion sensor's interrupt doorbell, and double-check the whole pin list against your exact ESP32 module." },
        { p: "Before leaving the schematic, KiCad runs an **electrical rules check (ERC)**. Think of ERC like a spell-checker: it catches typos in net names, unconnected pins, and two outputs fighting each other by mistake. Just like a spell-checker, though, it can't tell if your sentence makes sense — wiring a 3.3 V sensor to 5 V passes ERC with zero warnings." },
        { p: "So always finish with your own quick final check: Is every chip on the right supply rail? Does each chip have a 100 nF cap? Are all enable and mode pins tied down? And does every net label appear in at least two places?" },
      ],
      predict: [
        { ask: "Where should the battery divider be connected?", options: ["To 3V3", "To BAT", "To VSYS"], answer: 1, why: "You want to read the cell's own charge level. 3V3 stays locked flat by the regulator, and VSYS jumps up to ~4.7 V whenever USB is plugged in — only BAT shows the battery itself.", figure: "power" },
        { ask: "The regulator is fed from the 5V net instead of VSYS. What do you notice?", options: ["Nothing", "It works on USB, but not on the cell", "It works on the cell, but not on USB"], answer: 1, why: "The 5V pipe goes completely dry the moment you unplug USB. Everything looks great on your desk, then dies the instant you go portable.", figure: "power" },
      ],
      build: {
        kind: "nets", title: "Connect the blocks", goal: "Each block is finished inside. Grounds, screen, microphone and controls are already wired. Connect the remaining blocks, including INT on MOTION.",
        parts: allParts, nets: allNets, fixed: Object.keys(prewired.nets), start: prewired, checks: allChecks,
        hints: ["Follow the power first, from USB to the chips. Then the signals.", "5V joins USB, the charger and the power path. BAT joins the charger, the power path and the divider. VSYS runs from the power path to the regulator. 3V3 feeds the ESP32 and the sensor. INT goes to GPIO7. D+ is USB_P and D− is USB_N."],
        solution: allDone, after: "Look at that — your entire gadget fits cleanly on one page. In KiCad, you'll draw the inside of each block from earlier lessons and link them up just like this.",
      },
      debug: {
        kind: "nets", title: "It only works on the desk", goal: "The first prototype runs on USB, but dies on the cell. The battery reading stays near 3.3 V on USB, the computer doesn't see it, and the sensor gets too much voltage. Find **four** mistakes.",
        parts: allParts, nets: allNets, fixed: Object.keys(prewired.nets), checks: allChecks, start: allBroken,
        hints: ["Each complaint points to one block. Which net does that block need?", "REG IN belongs on VSYS. DIV IN belongs on BAT. U3 VDD belongs on 3V3. And GPIO19 and GPIO20 are swapped: 19 is USB_N, 20 is USB_P."],
        solution: allDone, after: "Notice how each clue pointed straight to its broken wire: a divider stuck on 3V3 always reads half of 3.3 V, so doubling it always reports 3.3 V. Debugging is simply tracing “what went wrong” back to “which wire caused it.”",
      },
      recap: ["Keep your four power pipes separate: 5V, BAT, VSYS, and 3V3.", "Add up the highest total current before choosing your regulator.", "ERC catches wiring typos; only your own review catches design mix-ups."],
      book: [{ section: "11.5", title: "A Few Simple Power Supplies" }, { section: "17.1", title: "There's an IC for It" }],
    },
  ],
};
