import { lessons } from "./lessons";

export interface Term {
  term: string;
  aka?: string;
  def: string;
  lesson: string;
  lessonTitle: string;
  module: string;
}

export interface FormulaItem {
  formula: string;
  say: string;
  lesson: string;
  lessonTitle: string;
  module: string;
}

const byId = new Map(lessons.map(x => [x.lesson.id, x]));

function entry(term: string, lesson: string, def: string, aka?: string): Term {
  const hit = byId.get(lesson);
  return { term, aka, def, lesson, lessonTitle: hit?.lesson.title ?? lesson, module: hit?.module.title ?? "" };
}

export const TERMS: Term[] = [
  // Module 1
  entry("Electric charge", "loop", "A property of particles (positive or negative). Opposite kinds attract, like kinds repel. Measured in coulombs (C).", "charge, coulomb, C"),
  entry("Electron", "loop", "Tiny negative particle in metal wires that carries electric current."),
  entry("Current", "loop", "How much electric charge passes a point each second, measured in amps (A) or milliamps (mA). 1 A = 1 C/s.", "amps, mA, I"),
  entry("Short circuit", "loop", "Joining + straight to − with almost no resistance, causing dangerously high current and heat."),
  entry("Voltage", "voltage", "The electrical push between two points — how much energy (joules) each coulomb gains or loses. Measured in volts (V).", "volts, V, drop, across"),
  entry("Ground", "voltage", "The reference point agreed to be 0 V (usually battery −). Every other voltage is measured from here.", "GND, 0 V"),
  entry("Cell & supply", "voltage", "A cell is one battery unit (e.g. 1.5 V AA or 3.7 V lithium). A supply is whatever provides power to a circuit.", "battery"),
  entry("Multimeter & probes", "voltage", "A handheld meter for measuring voltage, current and resistance using red (+) and black (−) probes. Voltage shows red minus black."),
  entry("Resistor & ohm", "ohm", "A part that resists current flow, measured in ohms (Ω). 1 Ω lets 1 A flow with 1 V across it.", "Ω, kΩ, MΩ, resistance"),
  entry("Metric prefixes", "ohm", "kilo (k) = 1,000; mega (M) = 1,000,000; milli (m) = 1/1,000; micro (µ) = 1/1,000,000; nano (n) = 10⁻⁹; pico (p) = 10⁻¹².", "k, M, m, µ, n, p"),
  entry("Series & parallel", "series-parallel", "In series, parts share the same current and resistances add. In parallel, parts share the same voltage and currents add."),
  entry("Junction", "series-parallel", "A point where wires meet. Total current flowing in always equals total current flowing out (Kirchhoff's current law)."),
  entry("Power & watt", "power", "How fast electrical energy turns into heat, light or motion. P = V × I, measured in watts (W = J/s).", "W, mW, heat"),
  entry("Load", "power", "Any part or circuit that draws current from a supply or signal."),
  entry("Milliamp-hour", "power", "Battery capacity rating: current × hours. A 500 mAh cell can give 50 mA for roughly 10 hours.", "mAh"),
  entry("PCB", "power", "Printed circuit board — a fibreglass board with thin copper tracks replacing loose wires."),
  // Module 2
  entry("Voltage divider", "divider", "Two resistors in series that split an input voltage by their ratio: Vout = Vin × R2 ÷ (R1 + R2)."),
  entry("GPIO", "divider", "General-purpose input/output pin on a microcontroller like the ESP32, controlled or read by code.", "pin"),
  entry("Potentiometer", "loading", "A three-leg resistor with a sliding wiper that acts as a hand-adjustable voltage divider.", "knob, wiper, pot"),
  entry("Floating input", "pull-up", "An unconnected digital input pin that picks up static and flips randomly between HIGH and LOW."),
  entry("Pull-up / pull-down", "pull-up", "A resistor (often 10 kΩ) that holds an idle pin at 3.3 V (pull-up) or ground (pull-down) until a switch or chip overrides it."),
  entry("Schematic", "schematic", "A diagram showing electrical connections using standard symbols, power/ground symbols, and net labels rather than physical positions.", "3V3, net label"),
  entry("KiCad", "schematic", "Free, open-source software for drawing schematics and laying out printed circuit boards."),
  // Module 3
  entry("Capacitor & farad", "capacitor", "Two plates separated by an insulator that store charge (Q = C × V). Passes rapid changes and blocks steady DC. Measured in farads (µF, nF, pF).", "F, µF, nF, pF"),
  entry("Decoupling capacitor", "capacitor", "A small capacitor (typically 100 nF) placed right next to a chip's power pin to supply brief current gulps."),
  entry("Time constant (τ)", "rc", "τ = R × C. An RC circuit reaches 63% after 1τ, ~75% (digital HIGH) after 1.4τ, and 95% after 3τ.", "RC, tau"),
  entry("EN pin", "rc", "Enable pin on the ESP32. Held LOW briefly at power-up by an RC delay so the supply settles before the chip boots.", "enable, reset"),
  entry("Diode", "led", "A one-way valve for current from anode (+) to cathode (−, marked with a stripe), costing a forward voltage drop (~0.7 V silicon, ~0.3 V Schottky).", "anode, cathode, forward voltage, Schottky"),
  entry("LED", "led", "Light-emitting diode. Drops ~1.8 V (red) to ~3 V (blue/white) and always needs a series resistor to limit current."),
  entry("Transistor (NPN)", "npn", "A three-leg switch (base, collector, emitter) where a small base current controls a much larger collector-to-emitter current.", "base, collector, emitter, saturated"),
  entry("MOSFET", "mosfet", "A voltage-controlled transistor (gate, drain, source) whose gate draws almost no steady current. N-type switches the low side; P-type switches the high side.", "gate, drain, source, N-type, P-type"),
  entry("Coil & flyback diode", "mosfet", "A coil of wire (inductor, buzzer, motor) fights sudden current drops with a high voltage spike. A flyback diode across it gives that current a safe loop.", "inductor, kickback"),
  // Module 4
  entry("USB-C CC1 & CC2", "usb-c", "Configuration channel pins on USB-C. Each needs its own 5.1 kΩ resistor to ground so a USB-C charger turns on 5 V on VBUS.", "VBUS"),
  entry("Differential pair", "usb-c", "Two wires (like USB D+ and D−) carrying opposite signals side by side so external noise cancels out."),
  entry("ESD diode", "usb-c", "Electrostatic discharge protection diode placed near a connector to shunt static zaps safely to ground."),
  entry("Regulator & LDO", "regulator", "A chip that holds a steady output voltage (e.g. 3.3 V). A low-dropout (LDO) linear regulator needs only a small voltage margin (dropout) above its output.", "linear regulator, dropout"),
  entry("Buck / buck-boost", "regulator", "Switching regulators that step voltage down (buck) or both up and down (buck-boost) by rapidly switching through a coil with far less heat than an LDO.", "switching regulator"),
  entry("Power path", "power-path", "A diode + P-MOSFET circuit that switches a device automatically between USB 5 V and the battery without backfeeding the cell.", "body diode, power sharing"),
  entry("Deep sleep & quiescent current", "runtime", "Low-power sleep mode drawing microamps. Quiescent current is the small current a regulator or divider draws even while the system sleeps.", "light sleep"),
  // Module 5
  entry("PWM & duty cycle", "pwm", "Pulse-width modulation: switching a pin rapidly ON and OFF so the average voltage or brightness follows the on-time share (duty cycle).", "hertz, Hz, frequency"),
  entry("Low-pass filter & ripple", "pwm", "An RC filter that smooths fast PWM pulses into a steady average voltage. The small leftover wobble is called ripple."),
  entry("I²C bus", "i2c", "Two-wire shared bus (SDA data, SCL clock) using addresses and open-drain outputs with pull-up resistors (typically 4.7 kΩ or 2.2 kΩ).", "SDA, SCL, open-drain, bus"),
  entry("SPI bus", "spi", "Fast multi-wire bus (SCLK, MOSI, MISO) where each chip has its own chip-select (CS) wire instead of an address.", "MOSI, MISO, SCLK, CS"),
  entry("I²S bus", "spi", "Digital audio bus carrying bit clock (SCK), left/right word select (WS), and serial data (SD)."),
  entry("Strapping pin", "boot", "Pins (like GPIO0 and GPIO46) sampled by the ESP32 at reset to choose between normal flash boot and download mode.", "download mode"),
  entry("ADC", "pins", "Analog-to-digital converter that turns a pin voltage into a number. On ESP32-S3, ADC1 (GPIO1–10) works reliably alongside Wi-Fi."),
  // Module 6
  entry("Datasheet", "datasheet", "The manufacturer's reference document giving pin tables, absolute maximum ratings, recommended supplies, typical circuits, and package dimensions."),
  entry("ERC", "whole-schematic", "Electrical rules check in KiCad — catches unconnected pins, mistyped labels, and conflicting outputs before PCB layout."),
  // Module 7
  entry("Track, pad & footprint", "copper", "A track (trace) is a copper line on a PCB. Pads are exposed copper spots for soldering; a footprint is the exact pad pattern matching a part's package.", "trace, 0603, 0805"),
  entry("Solder mask & silkscreen", "copper", "Solder mask is the protective lacquer keeping solder only on pads. Silkscreen is the printed white text and outlines on the board."),
  entry("Ratsnest", "copper", "Thin guide lines in a PCB editor showing which pads still need copper connections."),
  entry("Via", "layers", "A tiny copper-plated hole connecting tracks between the front and back layers of a PCB."),
  entry("Ground plane", "ground", "A large solid copper pour connected to GND (typically on the back layer) giving every part a short, low-resistance return path."),
  entry("DRC, Gerber & BOM", "order", "Design rules check (DRC) verifies trace widths, clearances, and drills. Gerber files describe each PCB layer for the factory; the BOM is the bill of materials."),
  // Module 8
  entry("DC motor, back-EMF & stall", "motor", "A spinning DC motor generates reverse voltage (back-EMF) that limits current. Held still (stalled), back-EMF is zero and current spikes to stall current."),
  entry("H-bridge & shoot-through", "h-bridge", "Four switches arranged like an H to drive a motor forward or backward. Closing both switches on the same side shorts the supply (shoot-through)."),
  entry("Mixing & failsafe", "steering", "Mixing converts joystick forward/turn into left/right motor speeds. A failsafe stops the vehicle automatically if radio messages stop arriving."),
  entry("Servo", "servo", "A motor + gearbox + potentiometer + feedback circuit whose arm angle is set by pulse width (typically 1.0–2.0 ms at 50 Hz)."),
  entry("2S pack", "car-power", "Two lithium cells connected in series (7.4 V nominal, 8.4 V full), requiring a protection board watching both cells and a fuse at the pack."),
];

export const FORMULAS: FormulaItem[] = lessons.flatMap(({ lesson, module }) =>
  lesson.read.flatMap(b =>
    "formula" in b
      ? [{ formula: b.formula, say: b.say, lesson: lesson.id, lessonTitle: lesson.title, module: module.title }]
      : []
  )
);

export function filterTerms(query: string): Term[] {
  const q = query.trim().toLowerCase();
  if (!q) return TERMS;
  return TERMS.filter(t =>
    t.term.toLowerCase().includes(q) ||
    (t.aka?.toLowerCase().includes(q) ?? false) ||
    t.def.toLowerCase().includes(q) ||
    t.lessonTitle.toLowerCase().includes(q)
  );
}

export function filterFormulas(query: string): FormulaItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return FORMULAS;
  return FORMULAS.filter(f =>
    f.formula.toLowerCase().includes(q) ||
    f.say.toLowerCase().includes(q) ||
    f.lessonTitle.toLowerCase().includes(q)
  );
}
