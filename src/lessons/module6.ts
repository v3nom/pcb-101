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
  { id: "U1", name: "ESP32-S3", look: "chip", left: ["GPIO2", "GPIO4"], right: ["GPIO5", "GPIO21"], note: "2 knob, 4 button, 5 light, 21 buzzer" },
  { id: "RV1", name: "Knob", look: "knob", left: ["1"], right: ["wiper", "2"] },
  two("SW3", "button", undefined, undefined, "Button"), two("R5", "resistor", 330), { id: "D2", name: "LED", look: "led", left: ["A"], right: ["K"] },
  { id: "Q1", name: "N-MOSFET", look: "mosfet", left: ["G"], right: ["D", "S"] }, two("R6", "resistor", 100000),
  { id: "BZ1", name: "Buzzer", look: "buzzer", left: ["+"], right: ["−"] }, { id: "D3", name: "Flyback diode", look: "diode", left: ["A"], right: ["K"] },
];
const ioNets = ["3V3", "GND", "KNOB", "BUTTON", "LIGHT", "LED_A", "BUZZER", "BUZZ_LOW"];
const ioChecks: NetsExercise["checks"] = [
  { label: "Knob: ends on 3V3 and GND, wiper to GPIO2", test: c => c.joined("RV1.wiper", "U1.GPIO2") && [c.net("RV1.1"), c.net("RV1.2")].sort().join() === "3V3,GND" && !["3V3", "GND"].includes(c.net("RV1.wiper")!) },
  { label: "Button: from GPIO4 to ground", test: c => c.between("button", c.net("U1.GPIO4"), "GND").length === 1 },
  { label: "Light: GPIO5, resistor, LED, ground", test: c => c.net("D2.K") === "GND" && c.between("resistor", c.net("U1.GPIO5"), c.net("D2.A")).some(r => r.id === "R5") },
  { label: "Buzzer: switched by the MOSFET, gate held down by R6", test: c => c.joined("Q1.G", "U1.GPIO21") && c.net("Q1.S") === "GND" && c.joined("Q1.D", "BZ1.−") && c.net("BZ1.+") === "3V3" && c.net("Q1.D") !== "3V3" && c.net("Q1.D") !== "GND" && c.between("resistor", c.net("Q1.G"), "GND").some(r => r.id === "R6") },
  { label: "Flyback diode points back to 3V3", test: c => c.joined("D3.A", "Q1.D") && c.net("D3.K") === "3V3" },
];
const ioDone = wire({ U1: "GPIO2=KNOB GPIO4=BUTTON GPIO5=LIGHT GPIO21=BUZZER", RV1: "1=GND wiper=KNOB 2=3V3", SW3: "1=BUTTON 2=GND", R5: "1=LIGHT 2=LED_A", D2: "A=LED_A K=GND", Q1: "G=BUZZER D=BUZZ_LOW S=GND", R6: "1=BUZZER 2=GND", BZ1: "+=3V3 −=BUZZ_LOW", D3: "A=BUZZ_LOW K=3V3" });

// ---- All blocks ----
const allParts: NetPart[] = [
  { id: "USB", name: "USB-C block", look: "chip", left: ["D+", "D−"], right: ["5V out"] },
  { id: "CHG", name: "Charger", look: "chip", left: ["IN"], right: ["CELL"] },
  { id: "PATH", name: "Power path", look: "chip", left: ["USB in", "CELL"], right: ["OUT"] },
  { id: "REG", name: "Regulator", look: "chip", left: ["IN"], right: ["OUT"], note: "3.3 V, 600 mA" },
  { id: "DIV", name: "Battery divider", look: "chip", left: ["IN"], right: ["OUT"] },
  { id: "U1", name: "ESP32-S3", look: "chip", left: ["3V3", "GPIO19", "GPIO20"], right: ["GPIO1", "GPIO8", "GPIO9"], note: "19 D−, 20 D+, 1 battery, 8 SDA, 9 SCL" },
  { id: "U3", name: "Motion sensor", look: "chip", left: ["VDD"], right: ["SDA", "SCL"] },
];
const allNets = ["5V", "BAT", "VSYS", "3V3", "USB_P", "USB_N", "BAT_SENSE", "SDA", "SCL"];
const allChecks: NetsExercise["checks"] = [
  { label: "USB feeds the charger and the power path", test: c => c.joined("USB.5V out", "CHG.IN", "PATH.USB in") && c.net("USB.5V out") === "5V" },
  { label: "The cell joins charger, power path and divider", test: c => c.joined("CHG.CELL", "PATH.CELL", "DIV.IN") && c.net("CHG.CELL") === "BAT" },
  { label: "The power path feeds the regulator, and it feeds the chips", test: c => c.net("PATH.OUT") === "VSYS" && c.net("REG.IN") === "VSYS" && c.joined("REG.OUT", "U1.3V3", "U3.VDD") && c.net("REG.OUT") === "3V3" },
  { label: "USB data, battery reading and I²C reach the right pins", test: c => c.joined("USB.D+", "U1.GPIO20") && c.joined("USB.D−", "U1.GPIO19") && c.joined("DIV.OUT", "U1.GPIO1") && c.joined("U1.GPIO8", "U3.SDA") && c.joined("U1.GPIO9", "U3.SCL") && new Set(["USB.D+", "USB.D−", "DIV.OUT", "U3.SDA", "U3.SCL", "REG.OUT", "REG.IN", "CHG.IN", "CHG.CELL"].map(p => c.net(p))).size === 9 },
];
const allDone = wire({ USB: "D+=USB_P D−=USB_N", CHG: "IN=5V CELL=BAT", PATH: "CELL=BAT OUT=VSYS", REG: "IN=VSYS OUT=3V3", DIV: "IN=BAT OUT=BAT_SENSE", U1: "3V3=3V3 GPIO19=USB_N GPIO20=USB_P GPIO1=BAT_SENSE GPIO8=SDA GPIO9=SCL", U3: "VDD=3V3 SDA=SDA SCL=SCL" });
allDone.nets["USB.5V out"] = "5V"; allDone.nets["PATH.USB in"] = "5V";
const allBroken = { nets: { ...allDone.nets, "REG.IN": "5V", "DIV.IN": "3V3", "U3.VDD": "VSYS", "U1.GPIO19": "USB_P", "U1.GPIO20": "USB_N" }, values: {} };

export const module6: Module = {
  id: "schematic-design", title: "Drawing your own schematic", tone: "peach",
  lessons: [
    {
      id: "datasheet", title: "Reading a datasheet", minutes: 13,
      board: "Nobody remembers how a motion sensor is wired. You look it up. This lesson shows what to look for, and what to skip.",
      read: [
        { p: "Every chip has a **datasheet**, a document from its maker that says what it does and what it can stand. They run from 10 to over 1000 pages. You'll read about five of them." },
        { p: "**1. The pin table** says what each pin is for. **2. Absolute maximum ratings** are the limits where damage starts. Stay well inside. **3. Recommended conditions** tell you the supply it wants. **4. The typical application** is a ready-made example circuit. Copy it. **5. The package drawing** gives you the exact size for your PCB." },
        { figure: "datasheet" },
        { p: "Now read it like a detective. The supply is 1.7 to 3.6 V, so 3V3 fits and 5V doesn't. **CS** HIGH selects I²C. **SA0** sets the last bit of the address. **INT**, for interrupt, tells the ESP32 that something happened, so your code can sleep until the gadget gets picked up." },
        { p: "**VDD** feeds the sensor itself and **VDDIO** feeds its data pins. Many chips separate the two. Here both go to 3V3. And there's the 100 nF capacitor you'd expect." },
        { p: "A pin you don't need isn't always allowed to stay empty. The pin table says so: “leave open”, “connect to ground” or “connect to VDDIO”. An input must never float." },
      ],
      predict: [
        { ask: "Your only free supply is 5 V. Can this sensor run on it?", options: ["Yes, a bit more is fine", "No, its limit is 3.6 V"], answer: 1, why: "Recommended is up to 3.6 V. At 5 V it may work for a minute, a week, or not at all. Give it 3V3.", figure: "datasheet" },
        { ask: "Another chip on the bus already uses 0x6A. Where do you connect SA0?", options: ["To ground", "To 3V3", "Leave it open"], answer: 1, why: "HIGH gives 0x6B, so the two don't collide. Left open it could be either, and might even change.", figure: "datasheet" },
      ],
      build: {
        kind: "nets", title: "Wire it from the datasheet", goal: "Connect the motion sensor for **I²C at address 0x6B**. Send its interrupt to the MOTION line. The bus already has its pull-ups.", figure: "datasheet",
        parts: sensorParts, nets: ["3V3", "GND", "SDA", "SCL", "MOTION"], start: { nets: {}, values: {} }, checks: sensorChecks,
        hints: ["Go through the table line by line. Which pins choose a setting by being HIGH or LOW?", "VDD, VDDIO, CS and SA0 all go to 3V3. INT goes to MOTION. C1 goes from 3V3 to GND."],
        solution: sensorDone, after: "Five pins tied to a supply or ground, three signals, one capacitor. Most sensors look like this once you've read the table.",
      },
      debug: {
        kind: "nets", title: "The sensor that isn't there", goal: "Your program can't find the sensor at 0x6B. **Three** pins disagree with the datasheet.", figure: "datasheet",
        parts: sensorParts, nets: ["3V3", "GND", "SDA", "SCL", "MOTION"], checks: sensorChecks,
        start: wire({ U3: "VDD=3V3 VDDIO=GND GND=GND SDA=SDA SCL=SCL CS=GND SA0=GND INT=MOTION", C1: "1=3V3 2=GND" }),
        hints: ["Three pins sit on GND that shouldn't.", "VDDIO needs 3V3, or the data pins have no power. CS on GND selects SPI, so put it on 3V3. SA0 on GND means 0x6A, so put it on 3V3 too."],
        solution: sensorDone, after: "“Device not found” is nearly always the address, a mode pin or missing power, in that order.",
      },
      recap: ["Pin table, limits, recommended supply, example circuit, package.", "Copy the example circuit from the datasheet.", "Never leave an input open unless the datasheet allows it."],
      book: [{ section: "6.4", title: "Movement, Force, and Pressure" }, { section: "4.6", title: "Integrated Circuits" }],
    },
    {
      id: "inputs-outputs", title: "Knob, button, light and buzzer", minutes: 14,
      board: "Everything a child will touch, see and hear. You've built every one of these circuits already. Now they go on one page.",
      read: [
        { p: "A schematic grows block by block. Each block is a small circuit you understand by itself, joined to the rest only by named nets. That's how even huge boards stay readable." },
        { figure: "blocks" },
        { p: "**Knob:** its ends go to 3V3 and ground, and the wiper to a pin that can measure. Add 100 nF from the wiper to ground if the reading jitters." },
        { p: "**Button:** from the pin to ground. The pull-up inside the ESP32 is enough here, so you need no resistor." },
        { p: "**Light:** pin, resistor, LED, ground. **Buzzer:** from the supply through the buzzer to an N-type MOSFET, with a flyback diode, and a resistor that keeps the gate LOW during start-up." },
        { p: "Name your nets after what they do, not where they go. BUZZER is better than GPIO21, because the pin may change and the meaning won't." },
      ],
      predict: [
        { ask: "The button has no resistor on the board. What holds its pin HIGH?", options: ["Nothing, it's a mistake", "The pull-up inside the ESP32", "The button itself"], answer: 1, why: "Turned on in code with INPUT_PULLUP. It only works while the program runs, so important lines such as EN still get a real resistor.",
          show: { label: "The same thing inside the chip", tip: "Hold the button.", make: () => board(4, 4, [part("battery", "0,2 0,1", 3.3, { name: "3.3 V" }), wires("0,1 0,0 2,0"), part("resistor", "2,0 2,1", 45000, { id: "Inside" }), part("button", "2,1 2,2"), wires("2,2 2,3 0,3 0,2"), wires("2,1 3,1")], { gnd: [0, 3], pins: [{ id: "GPIO4", at: [3, 1], kind: "digital" }] }) } },
        { ask: "While the ESP32 starts, GPIO21 floats for a moment. What keeps the buzzer quiet?", options: ["The flyback diode", "The resistor from gate to ground", "The buzzer's coil"], answer: 1, why: "The gate needs practically no current to switch on, so a floating pin can do it. 100 kΩ to ground is enough to keep it LOW.",
          show: { label: "Gate held down by 100 kΩ", make: () => board(4, 4, [part("battery", "0,2 0,1", 3.3, { name: "3.3 V" }), wires("0,1 0,0 3,0"), part("coil", "3,0 3,1", 40), part("nmos", "3,1 3,3"), part("resistor", "2,2 2,3", 100000), wires("2,2 3,2"), wires("3,3 0,3 0,2")], { gnd: [0, 3] }), readouts: s => [{ label: "Gate", value: fmt.volts(s.volts.get("2,2") ?? 0) }, { label: "Through the buzzer", value: fmt.amps(s.amps.get("BZ1")!) }] } },
      ],
      build: {
        kind: "nets", title: "Four blocks on one page", goal: "Wire the knob, button, light and buzzer. The note on the ESP32 says which pin does what. The buzzer runs on 3V3.",
        parts: ioParts, nets: ioNets, start: { nets: {}, values: {} }, checks: ioChecks,
        hints: ["Do one block at a time, and check it off before you go on.", "R5 sits between LIGHT and LED_A. Q1: G on BUZZER, S on GND, D on BUZZ_LOW, together with the buzzer's − and the diode's A. R6 goes from BUZZER to GND. The diode's K goes to 3V3."],
        solution: ioDone, after: "Nine parts, five checks, no long wires. This is what working in KiCad feels like.",
      },
      debug: {
        kind: "nets", title: "Design review", goal: "Before ordering, a second pair of eyes should look at it. That's you. Find the **three** mistakes.",
        parts: ioParts, nets: ioNets, checks: ioChecks,
        start: { nets: { ...ioDone.nets, "RV1.1": "3V3", "D3.A": "3V3", "D3.K": "BUZZ_LOW", "R6.2": "3V3" }, values: {} },
        hints: ["Take the blocks one by one and ask: where does the current go, and what happens at start-up?", "The knob has both ends on 3V3: one belongs on GND. The flyback diode is backwards: A goes to BUZZ_LOW and K to 3V3. R6 pulls the gate up instead of down: move it to GND."],
        solution: ioDone, after: "The diode would have been a short circuit, and R6 would have made the buzzer scream at every start. Ten minutes of review saves two weeks of waiting for new boards.",
      },
      recap: ["Build a schematic from small blocks joined by names.", "Name nets by meaning.", "Review it block by block before you order."],
      book: [{ section: "7.2", title: "Constructing Circuits" }, { section: "6.3", title: "Proximity and Touch" }],
    },
    {
      id: "whole-schematic", title: "Putting it all together", minutes: 14,
      board: "This is the complete gadget. When this page is right, the rest is geometry.",
      read: [
        { p: "Your gadget has four different supply nets. Confusing them is the easiest way to break it, so give each one a clear name:" },
        { p: "**5V** exists only while USB is plugged in. **BAT** is the cell, 3.0 to 4.2 V. **VSYS** comes out of the power path, whichever source is active. **3V3** comes out of the regulator, and all chips live on it." },
        { figure: "power" },
        { p: "Next, a **power budget**. Add up what everything can draw at the same moment: ESP32 with Wi-Fi 350 mA, screen 40 mA, buzzer 80 mA, light 5 mA, sensor and microphone 2 mA. That's about 480 mA. The regulator must handle it, so 600 mA is a sensible choice." },
        { p: "KiCad can check your drawing for you with the **electrical rules check (ERC)**. It finds pins you forgot, names you mistyped and outputs that fight each other. It doesn't know what you meant, though. A sensor on the wrong supply passes without a word." },
        { p: "So finish with your own list. Is every chip on the right supply? Does each have its 100 nF? Are all the enable and mode pins tied? Is every net name used at least twice?" },
      ],
      predict: [
        { ask: "Where should the battery divider be connected?", options: ["To 3V3", "To BAT", "To VSYS"], answer: 1, why: "You want to know the cell's own voltage. 3V3 never changes, and VSYS shows the USB voltage while you charge.", figure: "power" },
        { ask: "The regulator is fed from the 5V net instead of VSYS. What do you notice?", options: ["Nothing", "It works on USB, but not on the cell", "It works on the cell, but not on USB"], answer: 1, why: "5V is there only while the cable is plugged in. On your desk, with the cable in, everything looks fine.", figure: "power" },
      ],
      build: {
        kind: "nets", title: "Connect the blocks", goal: "Each block is finished inside. Join them with the right nets. Grounds are already done.",
        parts: allParts, nets: allNets, start: { nets: {}, values: {} }, checks: allChecks,
        hints: ["Follow the power first, from USB to the chips. Then the signals.", "5V joins USB, the charger and the power path. BAT joins the charger, the power path and the divider. VSYS runs from the power path to the regulator. 3V3 feeds the ESP32 and the sensor."],
        solution: allDone, after: "That's your whole gadget on one page. In KiCad you'll draw the insides of the blocks from the earlier lessons, and connect them just like this.",
      },
      debug: {
        kind: "nets", title: "It only works on the desk", goal: "The first prototype runs on USB, but dies on the cell. The battery always shows 100%, the computer doesn't see it, and the sensor gets too much voltage. Find **four** mistakes.",
        parts: allParts, nets: allNets, checks: allChecks, start: allBroken,
        hints: ["Each complaint points to one block. Which net does that block need?", "REG IN belongs on VSYS. DIV IN belongs on BAT. U3 VDD belongs on 3V3. And GPIO19 and GPIO20 are swapped: 19 is USB_N, 20 is USB_P."],
        solution: allDone, after: "Each symptom led to one net. Debugging is mostly translating “what it does wrong” into “which line that is”.",
      },
      recap: ["Four supplies: 5V, BAT, VSYS, 3V3. Know which is which.", "Add up the peak current before choosing the regulator.", "ERC finds slips. Only you can find wrong ideas."],
      book: [{ section: "11.5", title: "A Few Simple Power Supplies" }, { section: "17.1", title: "There's an IC for It" }],
    },
  ],
};
