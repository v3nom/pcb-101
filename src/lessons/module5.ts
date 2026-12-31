import { bus, gpio, mic, screen, pins, pinNote, pinWiring } from "./gadget";
import { board, part, wires, type Board, type Part } from "../engine/board";
import * as fmt from "../ui/format";
import { wire, type NetPart, type NetsExercise } from "../nets";
import { between, sayNum, type Ctx, type Demo, type Module, type TuneExercise } from "./types";

const lock = { locked: true, fixed: true };
const w = (path: string) => wires(path, { locked: true });
const v33 = () => part("battery", "0,2 0,1", 3.3, { ...lock, name: "3.3 V" });
const tune = (x: Omit<TuneExercise, "kind">): TuneExercise => ({ kind: "tune", ...x });
const two = (id: string, look: NetPart["look"], value?: number, values?: number[], name = ""): NetPart => ({ id, name, look, left: ["1"], right: ["2"], value, values });

// ---- PWM ----
const LIGHT_HZ = 200;
const pwmLed = (duty: number, hz: number): Board => board(4, 4, [v33(), w("0,2 0,3 3,3"), part("resistor", "2,1 2,2", 330), part("led", "2,2 2,3")],
  { gnd: [0, 3], pins: [{ id: "GPIO5", at: [2, 1], kind: "output", level: duty, hertz: hz, fixed: true }], time: { dt: 1 / hz / 40, speed: 60 / hz } });
const filter = (r: number | null, c: number | null, o: Partial<Part> = {}, duty = 0.5): Board => board(4, 4, [
  v33(), w("0,2 0,3 3,3"), r ? part("resistor", "2,1 3,1", r, o) : [], c ? [part("capacitor", "3,1 3,2", c, o), ...wires("3,2 3,3", o)] : [],
], { gnd: [0, 3], pins: [{ id: "GPIO5", at: [2, 1], kind: "output", level: duty, hertz: 1000, fixed: true }], time: { dt: 2.5e-5, speed: 0.01 } });
function ripple(c: Ctx) {
  let lo = 9, hi = -9;
  const ok = c.run({ seconds: 0.4, dt: 1e-4 }, s => { if (s.t > 0.37) { const v = s.volts([3, 1]); lo = Math.min(lo, v); hi = Math.max(hi, v); } });
  return ok && c.of("resistor").length && c.of("capacitor").length ? { mid: (lo + hi) / 2, size: hi - lo } : { mid: NaN, size: NaN };
}
const square = (duty: number, hz: number, max: number): [number, number][] => {
  const out: [number, number][] = [], T = 1 / hz;
  for (let t = 0; t < max && out.length < 400; t += T) { out.push([t, 3.3], [Math.min(max, t + T * duty), 3.3], [Math.min(max, t + T * duty), 0], [Math.min(max, t + T), 0]); }
  return out;
};
const wave = (label: string, tip: string, start: { d: number; f: number }): Demo => ({
  label, tip,
  controls: [{ kind: "slider", id: "d", label: "On for", min: 5, max: 95, step: 5, start: start.d, show: v => `${v}% of the time` }, { kind: "slider", id: "f", label: "Pulses per second", min: 20, max: 1000, step: 20, start: start.f, show: fmt.hertz }],
  plot: v => ({ title: "Voltage at the pin", x: { max: 0.05, label: "Time", ticks: [[0, "0"], [0.025, "25 ms"], [0.05, "50 ms"]] }, y: { max: 3.7, ticks: [[0, "0 V"], [3.3, "3.3 V"]] },
    lines: [{ label: "Pin", tone: "blue", pts: square(v.d / 100, v.f, 0.05) }, { label: "Average", tone: "coral", dash: true, pts: [[0, 0.033 * v.d], [0.05, 0.033 * v.d]] }] }),
  readouts: (_s, _b, v) => [{ label: "Average", value: fmt.volts(0.033 * v.d) }, { label: "Flicker target", value: v.f < LIGHT_HZ ? "below target" : "meets target" }],
});

// ---- I2C ----
const BUS = 100e-12;
const PULLS = [470, 1000, 2200, 4700, 10000, 47000, 100000];
const rise = (r: number) => 0.8473 * r * BUS;
const riseDemo: Demo = {
  label: "One bit on the data line", tip: "Try different pull-ups. The line has to reach HIGH in time.",
  controls: [{ kind: "slider", id: "r", label: "Pull-up resistor", min: 0, max: PULLS.length - 1, step: 1, start: 3, show: v => fmt.ohms(PULLS[v]) }],
  plot: v => {
    const tau = PULLS[v.r] * BUS, T = 2.5e-6, pts: [number, number][] = [];
    for (let i = 0; i <= 250; i++) { const t = (i / 250) * T, up = 0.3e-6, down = 1.55e-6; pts.push([t, t < up ? 0 : t < down ? 3.3 * (1 - Math.exp(-(t - up) / tau)) : 3.3 * (1 - Math.exp(-(down - up) / tau)) * Math.exp(-(t - down) / 3e-8)]); }
    return { title: "SDA, at 400,000 bits per second", x: { max: T, label: "Time", ticks: [[0, "0"], [1.25e-6, "1.25 µs"], [2.5e-6, "2.5 µs"]] }, y: { max: 3.7, ticks: [[0, "0 V"], [3.3, "3.3 V"]] }, bands: [{ from: 2.31, to: 3.7, label: "HIGH", tone: "mint" }], lines: [{ label: "SDA", tone: "coral", pts }] };
  },
  readouts: (_s, _b, v) => [{ label: "Rise time", value: fmt.seconds(rise(PULLS[v.r])) }, { label: "A chip must pull down", value: fmt.amps(3.3 / PULLS[v.r]) }],
};
const busParts: NetPart[] = [
  { id: "U1", name: "ESP32-S3", look: "chip", left: ["3V3", "GND"], right: pins(bus), note: pinNote(bus) },
  { id: "U3", name: "Motion sensor", look: "chip", left: ["SDA", "SCL"], right: ["VDD", "GND", "SA0"], note: "0x6A or 0x6B" },
  two("R1", "resistor", 4700, [100, 4700, 100000]), two("R2", "resistor", 4700, [100, 4700, 100000]),
];
const busPin = (open: boolean): Board => board(4, 4, [v33(), w("0,1 0,0 2,0"), part("resistor", "2,0 2,1", 4700), part("button", "2,1 2,2", 0, { closed: !open, name: "A chip" }), wires("2,2 2,3 0,3 0,2"), wires("2,1 3,1")],
  { gnd: [0, 3], pins: [{ id: "SDA", at: [3, 1], kind: "digital" }] });

// ---- SPI and I2S ----
const screenParts: NetPart[] = [
  { id: "U1", name: "ESP32-S3", look: "chip", left: pins(screen), right: ["3V3", "GND"], note: pinNote(screen) },
  { id: "U4", name: "Screen", look: "chip", left: ["CS", "MOSI", "SCLK", "DC", "RST"], right: ["VCC", "GND", "BL"], note: "BL lights it" },
];
const micParts: NetPart[] = [
  { id: "U1", name: "ESP32-S3", look: "chip", left: pins(mic), right: ["3V3", "GND"], note: pinNote(mic) },
  { id: "U5", name: "Microphone", look: "chip", left: ["SCK", "WS", "SD"], right: ["VDD", "GND", "L/R"], note: "1.8 to 3.3 V" },
];

// ---- Starting up ----
const bootParts: NetPart[] = [
  { id: "U1", name: "ESP32-S3", look: "chip", left: ["3V3", "GND"], right: ["EN", "GPIO0"] },
  two("R1", "resistor", 10000), two("R2", "resistor", 10000), two("C1", "capacitor", 1e-6), two("C2", "capacitor", 1e-7), two("C3", "capacitor", 1e-5),
  two("SW1", "button", undefined, undefined, "RESET"), two("SW2", "button", undefined, undefined, "BOOT"),
];
const bootChecks: NetsExercise["checks"] = [
  { label: "EN: 10 kΩ up to 3V3 and 1 µF to ground", test: c => c.net("U1.3V3") === "3V3" && c.net("U1.GND") === "GND" && !!c.net("U1.EN") && !["3V3", "GND"].includes(c.net("U1.EN")!) && c.between("resistor", c.net("U1.EN"), "3V3").length === 1 && c.between("capacitor", c.net("U1.EN"), "GND").some(p => p.id === "C1") },
  { label: "RESET pulls EN to ground", test: c => c.between("button", c.net("U1.EN"), "GND").some(p => p.id === "SW1") },
  { label: "GPIO0: 10 kΩ up to 3V3, and BOOT pulls it to ground", test: c => !!c.net("U1.GPIO0") && !c.joined("U1.GPIO0", "U1.EN") && c.between("resistor", c.net("U1.GPIO0"), "3V3").length === 1 && c.between("button", c.net("U1.GPIO0"), "GND").some(p => p.id === "SW2") },
  { label: "100 nF and 10 µF from 3V3 to ground", test: c => ["C2", "C3"].every(id => c.between("capacitor", "3V3", "GND").some(p => p.id === id)) },
];
const bootDone = wire({ U1: "3V3=3V3 GND=GND EN=EN GPIO0=BOOT", R1: "1=3V3 2=EN", R2: "1=3V3 2=BOOT", C1: "1=EN 2=GND", C2: "1=3V3 2=GND", C3: "1=3V3 2=GND", SW1: "1=EN 2=GND", SW2: "1=BOOT 2=GND" });
const bootPin = (name: string, closed: boolean, r: boolean): Board => board(4, 4, [v33(), wires("0,1 0,0 2,0"), r ? part("resistor", "2,0 2,1", 10000) : [], part("button", "2,1 2,2", 0, { closed, name: name === "EN" ? "RESET" : "BOOT" }), wires("2,2 2,3 0,3 0,2"), wires("2,1 3,1")],
  { gnd: [0, 3], pins: [{ id: name, at: [3, 1], kind: "digital" }] });

// ---- Choosing pins ----
const PINS = ["GPIO1", "GPIO2", "GPIO3", "GPIO8", "GPIO9", "GPIO14", "GPIO19", "GPIO20", "GPIO21", "GPIO36", "GPIO46"];
const planParts: NetPart[] = [
  { id: "U1", name: "ESP32-S3", look: "chip", left: PINS.slice(0, 6), right: PINS.slice(6) },
  { id: "J1", name: "USB socket", look: "chip", left: ["D−", "D+"] }, { id: "DIV", name: "Battery divider", look: "chip", left: ["OUT"] }, { id: "RV1", name: "Knob", look: "chip", left: ["Wiper"] },
  { id: "U3", name: "Motion sensor", look: "chip", left: ["SDA", "SCL"] }, { id: "Q1", name: "Buzzer driver", look: "chip", left: ["Gate"] },
];
const planEnds = { J1: "D−=USB_N D+=USB_P", DIV: "OUT=BAT_SENSE", RV1: "Wiper=KNOB", U3: "SDA=SDA SCL=SCL", Q1: "Gate=BUZZER" };
const planFixed = Object.keys(wire(planEnds).nets);
const planSpare = PINS.map(p => `U1.${p}`);
const pinOf = (c: { w: { nets: Record<string, string> } }, net: string) => PINS.filter(p => c.w.nets[`U1.${p}`] === net);
const only = (c: { w: { nets: Record<string, string> } }, net: string, ok: string[]) => { const p = pinOf(c, net); return p.length === 1 && ok.includes(p[0]); };
const FREE = ["GPIO1", "GPIO2", "GPIO8", "GPIO9", "GPIO14", "GPIO21"];
const planChecks: NetsExercise["checks"] = [
  { label: "USB is on its own two pins", test: c => only(c, "USB_N", ["GPIO19"]) && only(c, "USB_P", ["GPIO20"]) },
  { label: "Battery and knob can be measured with Wi-Fi on", test: c => only(c, "BAT_SENSE", ["GPIO1", "GPIO2", "GPIO8", "GPIO9"]) && only(c, "KNOB", ["GPIO1", "GPIO2", "GPIO8", "GPIO9"]) },
  { label: "The sensor and buzzer are on pins free for anything", test: c => only(c, "SDA", FREE) && only(c, "SCL", FREE) && only(c, "BUZZER", FREE) },
];
const planNets = ["USB_N", "USB_P", "BAT_SENSE", "KNOB", "SDA", "SCL", "BUZZER"];

export const module5: Module = {
  id: "digital", title: "Digital signals and the ESP32", tone: "lilac",
  lessons: [
    {
      id: "pwm", title: "Dimming with a switch", minutes: 13,
      board: "A digital output can switch between HIGH and LOW. Yet your gadget will dim its screen, fade its light and play tones. The trick is to switch fast.",
      read: [
        { p: "Switch an LED on and off a thousand times a second, and your eye can't follow. It sees the **average**. On for half the time gives half the average light output, though it may look brighter than half. This is called **PWM**, for pulse-width modulation: you change how wide the pulses are." },
        { p: "Two numbers describe it. The **duty cycle** is the share of time it's on. The **frequency** is how many times it repeats per second, measured in **hertz (Hz)**. 1000 Hz is one kilohertz, 1 kHz." },
        { demo: wave("Pulses and their average", "Change how long it's on, then how fast it repeats.", { d: 25, f: 100 }) },
        { p: "Our target for light is **200 Hz** or higher. People vary in how easily they see flicker, especially when moving their eyes. The ESP32 easily does several thousand." },
        { p: "For a buzzer, it's the frequency that matters: 440 pulses a second is the note A. Double it, and you're an octave higher." },
        { h: "Turning pulses into a steady voltage" },
        { p: "Sometimes you need a real in-between voltage. Send the PWM through a resistor into a capacitor, just like the EN pin. If the time constant is much longer than one pulse, the capacitor can't follow and settles at the average. This is a **low-pass filter**: slow changes pass, fast ones don't. What's left of the pulses is called **ripple**." },
      ],
      predict: [
        { ask: "A 3.3 V pin is on for 25% of the time. What's the average voltage?", options: ["3.3 V", "0.83 V", "2.5 V"], answer: 1, why: "3.3 V × 0.25 = 0.83 V.", show: { label: "25% through a filter", tip: "The capacitor settles at the average.", make: () => filter(10000, 1e-6, {}, 0.25), scope: { pads: [{ at: [3, 1], label: "Capacitor" }], seconds: 0.03, volts: 3.3 } } },
        { ask: "An LED gets PWM at 1 kHz, on half of the time. What do you see?", options: ["Fast blinking", "Steady light, dimmer than full", "Full brightness"], answer: 1, why: "A thousand flashes a second blur into one steady, dimmer light.", show: { label: "An LED at 50%", make: () => pwmLed(0.5, 1000), readouts: s => [{ label: "Average current", value: fmt.amps(s.amps.get("LED1")!) }] } },
      ],
      build: {
        title: "Smooth it out", goal: "GPIO5 sends pulses at 1 kHz, on for 50%. Turn them into a steady **1.65 V** at the pad to the right of GPIO5, with less than **0.15 V** of ripple.",
        start: board(4, 4, [v33(), w("0,2 0,3 3,3")], { gnd: [0, 3], pins: [{ id: "GPIO5", at: [2, 1], kind: "output", level: 0.5, hertz: 1000, fixed: true }], time: { dt: 2.5e-5, speed: 0.01 } }),
        kit: [{ type: "wire" }, { type: "resistor", values: [100, 1000, 10000] }, { type: "capacitor", values: [1e-8, 1e-7, 1e-6] }], scope: { pads: [{ at: [3, 1], label: "Output" }], seconds: 0.02, volts: 3.3 },
        checks: [
          { label: "The output settles at 1.6 to 1.7 V", test: c => between(ripple(c).mid, 1.6, 1.7), now: c => sayNum(ripple(c).mid, fmt.volts) },
          { label: "Ripple under 0.15 V", test: c => ripple(c).size < 0.15, now: c => sayNum(ripple(c).size, fmt.volts) },
        ],
        hints: ["One pulse lasts 1 ms. The time constant should be about ten times longer.", "10 kΩ × 1 µF = 10 ms. The resistor goes from GPIO5 to the pad on its right, and the capacitor from there down towards ground."],
        solution: filter(10000, 1e-6),
        after: "You turned a switch into a voltage you can set. Cheap audio outputs work this way too, only much faster.",
      },
      debug: tune({
        title: "A night light that annoys", goal: "This night light flickers and is far too bright. Make it a calm, steady glow: **10 to 30%** on average, and **at least 200 Hz**.",
        demo: wave("Night light settings", "Watch the average and check the frequency target.", { d: 90, f: 40 }), start: { d: 90, f: 40 },
        checks: [
          { label: "On average 10 to 30%", test: v => between(v.d, 10, 30), now: v => `${v.d}%` },
          { label: "At least 200 pulses per second", test: v => v.f >= LIGHT_HZ, now: v => fmt.hertz(v.f) },
        ],
        hints: ["One slider sets brightness, the other flicker.", "Set the duty cycle to about 20% and the frequency to 1 kHz."], solution: { d: 20, f: 1000 },
        after: "Eyes are more sensitive in the dark, so 10% looks brighter than you'd expect. Real night lights often run below 5%.",
      }),
      recap: ["PWM: switch fast, and the average does the work.", "Aim for 200 Hz or more to reduce flicker.", "A resistor and capacitor turn PWM into a real voltage."],
      book: [{ section: "13.5", title: "Interfacing with Microcontrollers" }, { section: "15.2", title: "Speed Control of DC Motors" }],
    },
    {
      id: "i2c", title: "Two wires for many chips", minutes: 15,
      board: "The motion sensor in your gadget talks to the ESP32 over two wires. You could add ten more sensors to the same two.",
      read: [
        { p: "Chips send each other numbers as rows of HIGH and LOW. **I²C** (say “I squared C”) does it with two wires. **SDA** carries the data. **SCL** is the clock: it ticks, and at every tick the next bit is read." },
        { p: "All chips hang on the same two wires, which is called a **bus**. So every chip has an **address**. The ESP32 calls an address, and only the chip that has it answers. Addresses are written like 0x6A, a number in the base-16 system you know from programming." },
        { figure: "i2c" },
        { p: "To keep two chips from fighting, nobody ever drives the lines HIGH. Every chip may only **pull a line LOW or let go**. That's called **open-drain**. You already know what lifts a line that everyone has let go of: a **pull-up resistor**, one for SDA and one for SCL." },
        { p: "How big? The wires and pins act like a small capacitor, around 100 pF, and the pull-up has to fill it at every bit. Too big a resistor, and the line rises too slowly. Too small, and the chips can't pull it down any more. **4.7 kΩ** is the usual start. At the faster 400 kHz setting, 2.2 kΩ is safer." },
        { demo: riseDemo },
        { p: "If two sensors have the same address, both answer at once. Many chips have an address pin for this: join it to ground or to 3V3 to choose between two addresses." },
      ],
      predict: [
        { ask: "No chip is pulling SDA down right now. What's on the line?", options: ["LOW", "HIGH", "It floats"], answer: 1, why: "The pull-up lifts it. That's the resting state of an I²C bus: both lines HIGH.", show: { label: "SDA with its pull-up", tip: "Hold “A chip” to pull the line LOW.", make: () => busPin(true) } },
        { ask: "One chip lets go of SDA while another pulls it LOW. What does everyone read?", options: ["HIGH", "LOW", "A short circuit"], answer: 1, why: "LOW always wins, and nothing gets damaged, because the pull-up limits the current. That's the whole point of open-drain.", show: { label: "One chip pulls", make: () => busPin(false), readouts: s => [{ label: "Through the pull-up", value: fmt.amps(s.amps.get("R1")!) }] } },
      ],
      build: {
        kind: "nets", title: "Connect the motion sensor", goal: "At 100 kHz, wire the sensor so your program finds it at **address 0x6A**. SA0 on ground means 0x6A, on 3V3 it's 0x6B. The program uses GPIO8 for SDA and GPIO9 for SCL.",
        parts: busParts, nets: ["3V3", "GND", "SDA", "SCL"], start: { nets: {}, values: { R1: 100, R2: 100000 } },
        checks: [
          { label: "Both chips have power and ground", test: c => c.is({ "U1.3V3": "3V3", "U1.GND": "GND", "U3.VDD": "3V3", "U3.GND": "GND" }) },
          { label: "SDA goes to SDA, and SCL to SCL", test: c => bus.every(s => c.joined("U1." + gpio[s], "U3." + s)) && c.separate(["U3.SDA", "U3.SCL"], ["3V3", "GND"]) },
          { label: "Each line has its own 4.7 kΩ pull-up", test: c => ["SDA", "SCL"].every(p => c.between("resistor", c.net(`U3.${p}`), "3V3").some(r => c.value(r.id) === 4700)) },
          { label: "The address is 0x6A", test: c => c.net("U3.SA0") === "GND" },
        ],
        hints: ["Power first. Then name the two lines SDA and SCL on both chips.", "R1 goes from SDA to 3V3 and R2 from SCL to 3V3, both 4.7 kΩ. SA0 goes to GND."],
        solution: wire({ U1: "3V3=3V3 GND=GND " + pinWiring(bus), U3: "SDA=SDA SCL=SCL VDD=3V3 GND=GND SA0=GND" , R1: "1=SDA 2=3V3", R2: "1=SCL 2=3V3" }, { R1: 4700, R2: 4700 }),
        after: "On the ESP32 almost any two free pins can do I²C. It's your program that decides which is which.",
      },
      debug: tune({
        title: "Fails when it's fast", goal: "At 100 kHz this bus works. At **400 kHz** the data is garbage. The line must rise within **300 ns**, and a chip may have to pull down at most **3 mA**.",
        demo: { ...riseDemo, label: "The bus at 400 kHz", tip: "Find a pull-up that meets both limits." }, start: { r: 3 },
        checks: [
          { label: "Rises within 300 ns", test: v => rise(PULLS[v.r]) <= 300e-9, now: v => fmt.seconds(rise(PULLS[v.r])) },
          { label: "At most 3 mA to pull down", test: v => 3.3 / PULLS[v.r] <= 3e-3, now: v => fmt.amps(3.3 / PULLS[v.r]) },
        ],
        hints: ["4.7 kΩ meets the 1000 ns limit at 100 kHz. Which way should you go for faster edges?", "4.7 kΩ takes about 400 ns, still too slow here. 1 kΩ needs 3.3 mA, slightly too much. That leaves 2.2 kΩ."], solution: { r: 2 },
        after: "Slow edges are the most common I²C problem. If a bus works at 100 kHz but not at 400, look at the pull-ups first.",
      }),
      recap: ["I²C: SDA for data, SCL for the clock, one address per chip.", "Chips only pull LOW. Pull-ups do the rest.", "4.7 kΩ to start with, 2.2 kΩ when it's fast."],
      book: [{ section: "13.5", title: "Interfacing with Microcontrollers" }, { section: "12.9", title: "Analog/Digital Interfacing" }],
    },
    {
      id: "spi", title: "Fast lanes: SPI and I²S", minutes: 13,
      board: "A screen needs millions of bits per second, and a microphone needs them without a gap. I²C is too slow for either.",
      read: [
        { p: "**SPI** uses more wires and goes much faster, tens of millions of bits per second. **SCLK** is the clock. **MOSI** carries data from the ESP32 to the chip. **MISO** carries data back, and a screen usually doesn't need it." },
        { p: "Instead of addresses, every chip gets its own **CS** wire, for chip select. Pull it LOW, and that chip listens. All the others ignore what's going on." },
        { figure: "spi" },
        { p: "SPI outputs actively drive HIGH and LOW during a transfer. A deselected chip normally releases MISO so another chip can use it. A pull-up on CS can keep a chip deselected during reset." },
        { p: "Small screens have two or three extra pins. **DC** says whether the bits are a command or picture data. **RST** resets the screen. **BL** on our screen is a 3.3 V control input for a built-in backlight driver. PWM there dims the light. A bare backlight needs its own current limit and may need a separate driver." },
        { h: "Sound comes in a steady stream" },
        { p: "**I²S** is a different thing with a confusingly similar name, made for sound. **SCK** is the bit clock, **WS** says whether it's the left or the right channel, and **SD** is the data. A digital microphone also has an **L/R** pin that picks which channel it uses. It mustn't be left open." },
        { p: "Rule of thumb: slow sensors on I²C, screens and memory on SPI, sound on I²S." },
      ],
      predict: [
        { ask: "You add a second SPI chip next to the screen. Which wire can the two NOT share?", options: ["SCLK", "MOSI", "CS"], answer: 2, why: "Each chip needs its own CS, so the ESP32 can choose who's listening. The clock and data lines are shared.", figure: "spi" },
        { ask: "A 240 × 240 picture has 16 bits per dot. How many bits is that, roughly, and how long does it take at I²C's 0.4 million bits per second?", options: ["0.9 million, over 2 seconds", "0.06 million, 0.1 seconds", "9 million, 20 seconds"], answer: 0, why: "240 × 240 × 16 = 921,600 bits. That's over 2 seconds per picture on I²C, but about 0.02 seconds on SPI at 40 million bits per second.", figure: "spi" },
      ],
      build: {
        kind: "nets", title: "Connect the screen", goal: "Wire the screen to the pins your program uses, noted on the ESP32. Keep the backlight always on for now.",
        parts: screenParts, nets: ["3V3", "GND", "CS", "MOSI", "SCLK", "DC", "RST"], start: { nets: {}, values: {} },
        checks: [
          { label: "Power, ground and backlight", test: c => c.is({ "U1.3V3": "3V3", "U1.GND": "GND", "U4.VCC": "3V3", "U4.GND": "GND", "U4.BL": "3V3" }) },
          { label: "Clock and data", test: c => c.joined("U1." + gpio.SCLK, "U4.SCLK") && c.joined("U1." + gpio.MOSI, "U4.MOSI") && !c.joined("U4.SCLK", "U4.MOSI") },
          { label: "CS, DC and RST, each on its own line", test: c => screen.every(s => c.joined("U1." + gpio[s], "U4." + s)) && c.separate(screen.map(s => "U4." + s), ["3V3", "GND"]) },
        ],
        hints: ["The note on the ESP32 tells you which pin does what. Give both ends the same name.", "10 is CS, 11 is MOSI, 12 is SCLK, 13 is DC, 14 is RST. VCC and BL go to 3V3."],
        solution: wire({ U1: pinWiring(screen) + " 3V3=3V3 GND=GND", U4: "CS=CS MOSI=MOSI SCLK=SCLK DC=DC RST=RST VCC=3V3 GND=GND BL=3V3" }),
        after: "For this module you can later drive BL with PWM from a spare pin. Check the screen datasheet before connecting BL.",
      },
      debug: {
        kind: "nets", title: "The deaf microphone", goal: "The microphone delivers only noise, and it gets warm. Find **three** faults.",
        parts: micParts, nets: ["3V3", "5V", "GND", "SCK", "WS", "SD"],
        start: wire({ U1: pinWiring(mic) + " 3V3=3V3 GND=GND", U5: "SCK=SCK WS=SD SD=WS VDD=5V GND=GND" }),
        checks: [
          { label: "The microphone gets 3.3 V", test: c => c.is({ "U5.VDD": "3V3", "U5.GND": "GND", "U1.3V3": "3V3", "U1.GND": "GND" }) },
          { label: "SCK, WS and SD match", test: c => mic.every(s => c.joined("U1." + gpio[s], "U5." + s)) && c.separate(["U5.SCK", "U5.WS", "U5.SD"], ["3V3", "5V", "GND"]) },
          { label: "L/R is held at a fixed level", test: c => ["GND", "3V3"].includes(c.net("U5.L/R") ?? "") },
        ],
        hints: ["Why might it get warm? Read the note on the microphone. Then compare the names on both sides.", "VDD belongs on 3V3. WS and SD are swapped. And L/R is open: put it on GND for the left channel."],
        solution: wire({ U1: pinWiring(mic) + " 3V3=3V3 GND=GND", U5: "SCK=SCK WS=WS SD=SD VDD=3V3 GND=GND L/R=GND" }),
        after: "Check the supply voltage first, always. Two outputs wired together can drive opposite levels. Check the supply and signal wiring before applying power.",
      },
      recap: ["SPI is fast, and each chip has its own CS wire.", "I²S carries sound, and L/R picks the channel.", "Slow sensors: I²C. Screens: SPI. Sound: I²S."],
      book: [{ section: "12.10", title: "Displays" }, { section: "16.2", title: "Microphones" }],
    },
    {
      id: "boot", title: "What an ESP32 needs to start", minutes: 14,
      board: "A development board does all this for you. On your own board it's your job, and it takes only eight small parts.",
      read: [
        { p: "You'll use an ESP32-S3 **module**: the chip, memory and crystal under a shield, with a separate antenna area at the end. That leaves you four things to provide." },
        { p: "**1. Clean power.** 3.3 V that can deliver 500 mA, a 10 µF capacitor where power arrives, and 100 nF close to the module's 3V3 pin." },
        { p: "**2. A proper start.** EN gets 10 kΩ up to 3V3 and 1 µF to ground. You built that. Left floating, the chip may start, or not, or reset itself at random." },
        { p: "**3. The right mode.** At the moment it starts, the ESP32 looks at a few pins to decide what to do. They're called **strapping pins**. The important one is **GPIO0**. HIGH means: run the program. LOW selects the loader if **GPIO46** is LOW or left at its default pull-down. That's called **download mode**." },
        { p: "**4. Two buttons.** RESET pulls EN to ground. BOOT pulls GPIO0 to ground. Hold BOOT, tap RESET, let go, and the chip waits for new code. Usually USB does this by itself, but the day it doesn't, you'll be glad to have the buttons." },
        { demo: { label: "GPIO0 at start-up", tip: "Hold BOOT and see what the chip would read.", make: () => bootPin("GPIO0", false, true), trace: "GPIO0" } },
      ],
      predict: [
        { ask: "You forget the resistor on EN and leave the pin open. What happens?", options: ["It starts normally", "It behaves unpredictably", "It never starts"], answer: 1, why: "A floating input picks up whatever is around. The board may work on your desk and reset itself when someone touches it.", show: { label: "EN with nothing holding it", make: () => bootPin("EN", false, false), trace: "EN" } },
        { ask: "GPIO0 is LOW and GPIO46 is at its default LOW at reset. What does the ESP32 do?", options: ["Runs your program", "Waits for a new program", "Turns off"], answer: 1, why: "That's download mode. If your board always ends up there, something is pulling GPIO0 down.", show: { label: "Mode sampled at reset", resetOnChoice: true, tip: "Each choice resets the chip. Tapping BOOT afterwards cannot change the latched mode.", controls: [{ kind: "choice", id: "boot", label: "BOOT at reset", options: ["Held", "Released"], start: 0 }], make: v => bootPin("GPIO0", v.boot === 0, true), readouts: (_s, _b, v) => [{ label: "Mode", value: v.boot === 0 ? "download" : "run" }] } },
      ],
      build: {
        kind: "nets", title: "The minimum circuit", goal: "Connect everything the module needs to start. C1 belongs to EN. C2 and C3 steady the supply.",
        parts: bootParts, nets: ["3V3", "GND", "EN", "BOOT"], start: { nets: {}, values: {} }, checks: bootChecks,
        hints: ["Every part here has two ends, and one of them is on 3V3 or GND. Which pin does each one serve?", "R1: 3V3 to EN. C1 and SW1: EN to GND. R2: 3V3 to BOOT, with GPIO0 on BOOT. SW2: BOOT to GND. C2 and C3: 3V3 to GND."],
        solution: bootDone, after: "That's a complete ESP32 board, apart from its power supply. Everything else on your gadget is an extra.",
      },
      debug: {
        kind: "nets", title: "Stuck in download mode", goal: "This board always waits for a new program and never runs the one it has. It also resets itself now and then. Find **two** mistakes.",
        parts: bootParts, nets: ["3V3", "GND", "EN", "BOOT"], checks: bootChecks,
        start: wire({ U1: "3V3=3V3 GND=GND EN=EN GPIO0=BOOT", R1: "1=3V3 2=EN", R2: "1=GND 2=BOOT", C1: "1=3V3 2=GND", C2: "1=3V3 2=GND", C3: "1=3V3 2=GND", SW1: "1=EN 2=GND", SW2: "1=BOOT 2=GND" }),
        hints: ["What holds GPIO0 when nobody presses BOOT? And what's missing on EN?", "R2 pulls BOOT to GND, but should pull it to 3V3. And C1 sits on the supply, but belongs between EN and GND."],
        solution: bootDone, after: "Two pins, EN and GPIO0, cause most “my ESP32 board is dead” questions online. You can now answer them.",
      },
      recap: ["EN: 10 kΩ up, 1 µF down.", "GPIO0 HIGH boots flash. GPIO0 and GPIO46 LOW select download mode.", "10 µF and 100 nF on the supply, close to the module."],
      book: [{ section: "13.1", title: "Basic Structure of a Microcontroller" }, { section: "13.2", title: "Example Microcontrollers" }],
    },
    {
      id: "pins", title: "Choosing pins", minutes: 12,
      board: "Pick the pins now, on paper. Changing one later means a new board.",
      read: [
        { p: "Inside the ESP32, nearly every function can be connected to nearly every pin. That's a great help when you draw the PCB: you can choose the pin that's closest. But a few pins have a job already." },
        { figure: "pinmap" },
        { p: "The part that measures voltages is called the **ADC**, for analog-to-digital converter. The ESP32-S3 has two. The first one, on **GPIO1 to 10**, always works. The second shares hardware with the radio and can fail while Wi-Fi is on. So put everything you want to **measure** on the first ten." },
        { p: "Strapping pins are read only at the moment of starting. You may use them later, but whatever you connect must not pull them the wrong way at start-up. If you have other pins left, leave them alone." },
        { p: "A practical order: USB first, since it has no choice. Then everything you measure. Then the buses. Simple on/off things like buttons, lights and buzzers take whatever is left." },
      ],
      predict: [
        { ask: "You connect the battery divider to GPIO14. In your first test it works. Then you turn on Wi-Fi. What may happen?", options: ["Nothing changes", "The readings fail now and then", "The pin burns out"], answer: 1, why: "GPIO14 is on the second ADC, which the radio also uses. Move it to one of GPIO1 to 10.", figure: "pinmap" },
        { ask: "A button on GPIO46 has a pull-up to 3.3 V. Why is that a bad idea?", options: ["GPIO46 can't be an input", "It holds a strapping pin HIGH at start-up", "It needs 5 V"], answer: 1, why: "A HIGH on GPIO46 blocks download mode when GPIO0 is LOW. Normal flash boot ignores GPIO46. Use a pin without a second job.", figure: "pinmap" },
      ],
      build: {
        kind: "nets", title: "Plan the pins", goal: "Give each function a suitable pin on the ESP32. Some pins are traps, so leave those empty. The figure in the first step helps.", figure: "pinmap",
        parts: planParts, nets: planNets, fixed: planFixed, spare: planSpare, start: wire(planEnds), checks: planChecks,
        hints: ["Start with USB: there's only one right answer. Then find pins from 1 to 10 that aren't strapping pins for the battery and the knob.", "GPIO19 is USB_N and GPIO20 is USB_P. GPIO1 is BAT_SENSE, GPIO2 is KNOB, GPIO8 is SDA, GPIO9 is SCL and GPIO21 is BUZZER. Leave 3, 14, 36 and 46 empty."],
        solution: wire({ ...planEnds, U1: pinWiring(["BAT_SENSE", "KNOB", "SDA", "SCL", "USB_N", "USB_P", "BUZZER"]) }),
        after: "Write this table into your code as well. Pin mix-ups between schematic and program are a classic.",
      },
      debug: {
        kind: "nets", title: "Review a pin plan", goal: "A friend sends you this plan. **Three** functions sit on pins that will cause trouble. Move them.", figure: "pinmap",
        parts: planParts, nets: planNets, fixed: planFixed, spare: planSpare, checks: planChecks,
        start: wire({ ...planEnds, U1: "GPIO1=BAT_SENSE GPIO14=KNOB GPIO8=SDA GPIO36=SCL GPIO19=USB_N GPIO20=USB_P GPIO46=BUZZER" }),
        hints: ["Check each used pin against the table.", "KNOB on 14 clashes with Wi-Fi: move it to GPIO2. SCL on 36 may belong to extra memory: use GPIO9. BUZZER on 46 is a strapping pin: use GPIO21."],
        solution: wire({ ...planEnds, U1: pinWiring(["BAT_SENSE", "KNOB", "SDA", "SCL", "USB_N", "USB_P", "BUZZER"]) }),
        after: "None of these would show up on a quick test. They'd show up three weeks later, now and then, which is much worse.",
      },
      recap: ["Measure only on GPIO1 to 10.", "Keep off strapping, USB and memory pins.", "Decide pins before you draw the board."],
      book: [{ section: "13.5", title: "Interfacing with Microcontrollers" }],
    },
  ],
};

