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
      board: "A digital pin only knows two tricks: fully ON (HIGH) or fully OFF (LOW). Yet your gadget dims its screen, fades lights, and plays musical notes — all by flipping that switch very fast.",
      read: [
        { p: "Think of a movie reel: it is really just separate still pictures flashing by so fast that your eyes blur them into smooth motion. Flip an LED on and off a thousand times a second and your eyes blur the flashes into a steady glow!" },
        { p: "Keep it ON half the time and OFF half the time, and you cut the average light energy in half (though human eyes see half-energy light as brighter than halfway). This fast-blinking trick is **PWM** — pulse-width modulation — because you change how wide each ON pulse is." },
        { p: "Two numbers describe any PWM signal. The **duty cycle** is the percentage of time the switch stays ON. The **frequency** is how many times the cycle repeats each second, measured in **hertz (Hz)** (1000 Hz is 1 kilohertz, or 1 kHz)." },
        { demo: wave("Pulses and their average", "Change how long it's on, then how fast it repeats.", { d: 25, f: 100 }) },
        { p: "For lighting, aim for **200 Hz or higher** so the glow looks smooth even when your eyes move quickly across the room (some people notice flicker more easily than others). The ESP32 handles thousands of hertz with ease." },
        { p: "For a buzzer, frequency sets the musical pitch: 440 pulses per second plays the note A. Double it to 880 Hz and the note jumps up one octave." },
        { h: "Turning pulses into a steady voltage" },
        { p: "What if another circuit wants a real, smooth in-between voltage instead of rapid pulses? Send the PWM through a resistor into a capacitor — the exact same RC pair from the EN pin!" },
        { p: "Picture splashing cups of water quickly into a wide bucket with a slow drip at the bottom: the water level smooths out to a steady average height. When the RC time constant is much slower than one pulse, the capacitor can't bounce up and down fast enough and settles right at the average voltage. Engineers call this a **low-pass filter** (slow changes pass through; fast switches get smoothed away). The tiny leftover wobble on top is called **ripple**." },
      ],
      predict: [
        { ask: "A 3.3 V pin is on for 25% of the time. What's the average voltage?", options: ["3.3 V", "0.83 V", "2.5 V"], answer: 1, why: "A quarter of 3.3 V is 3.3 × 0.25 = 0.83 V. The average simply follows the duty cycle.", show: { label: "25% through a filter", tip: "The capacitor settles at the average.", make: () => filter(10000, 1e-6, {}, 0.25), scope: { pads: [{ at: [3, 1], label: "Capacitor" }], seconds: 0.03, volts: 3.3 } } },
        { ask: "An LED gets PWM at 1 kHz, on half of the time. What do you see?", options: ["Fast blinking", "Steady light, dimmer than full", "Full brightness"], answer: 1, why: "1000 flashes per second is far faster than your eyes can spot — it blurs into one smooth, dimmer glow.", show: { label: "An LED at 50%", make: () => pwmLed(0.5, 1000), readouts: s => [{ label: "Average current", value: fmt.amps(s.amps.get("LED1")!) }] } },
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
        after: "You just turned a plain on/off switch into a smooth adjustable voltage! Simple sound circuits use this exact same trick, just pulsing tens of thousands of times per second.",
      },
      debug: tune({
        title: "A night light that annoys", goal: "This night light flickers and is far too bright. Make it a calm, steady glow: **10 to 30%** on average, and **at least 200 Hz**.",
        demo: wave("Night light settings", "Watch the average and check the frequency target.", { d: 90, f: 40 }), start: { d: 90, f: 40 },
        checks: [
          { label: "On average 10 to 30%", test: v => between(v.d, 10, 30), now: v => `${v.d}%` },
          { label: "At least 200 pulses per second", test: v => v.f >= LIGHT_HZ, now: v => fmt.hertz(v.f) },
        ],
        hints: ["One slider sets brightness, the other flicker.", "Set the duty cycle to about 20% and the frequency to 1 kHz."], solution: { d: 20, f: 1000 },
        after: "Our eyes adjust to the dark and pick up faint light much better, so even 10% duty looks surprisingly bright at midnight. Real night lights often run below 5%.",
      }),
      recap: ["PWM flips a switch quickly so the average voltage or light matches the duty cycle.", "Run LEDs at 200 Hz or higher to avoid flicker you can see.", "A resistor and capacitor (a low-pass filter) smooth fast pulses into a steady voltage."],
      book: [{ section: "13.5", title: "Interfacing with Microcontrollers" }, { section: "15.2", title: "Speed Control of DC Motors" }],
    },
    {
      id: "i2c", title: "Two wires for many chips", minutes: 15,
      board: "Your gadget's motion sensor chats with the ESP32 using just two shared wires. You could hang ten more sensors on those exact same two wires.",
      read: [
        { p: "Chips send numbers to each other as fast strings of HIGHs (1s) and LOWs (0s). **I²C** (pronounced “I squared C”) does this over just two wires: **SDA** carries the data bits, and **SCL** acts like a steady ticking beat — every time SCL ticks, the listening chip reads the next bit." },
        { p: "Think of a shared group phone call where every chip listens to the same two wires — a shared group of signal wires like this is called a **bus**. To keep everyone from talking at once, each chip has its own **address** (like a name tag, written in base-16 hex such as `0x6A`). The ESP32 calls out an address first, and only the chip with that name answers." },
        { figure: "i2c" },
        { p: "There's one clever safety rule: if one chip tried to push a wire HIGH while another pulled it LOW, they would short-circuit each other! So I²C chips use **open-drain** pins — imagine a tug-of-war rope held up by a gentle spring. Every chip is only allowed to **pull the rope LOW or let go**. Nobody ever pushes it up. Instead, a **pull-up resistor** (the spring) on SDA and another on SCL lift the wires back to HIGH whenever nobody is pulling." },
        { p: "Picking the pull-up size is a balancing act. The wires and chip pins act like a tiny ~100 pF capacitor that the pull-up must refill every time a bit flips to HIGH. Too big a resistor (weak spring) and the voltage climbs too slowly, blurring the bits. Too small (stiff spring) and the tiny chips struggle to pull it down. **4.7 kΩ** is the classic choice at normal 100 kHz speed; at fast 400 kHz speed, **2.2 kΩ** snaps up faster." },
        { demo: riseDemo },
        { p: "What if you want two matching sensors on the same bus? Many chips give you an extra address pin (`SA0` here): tie it to ground for one address (`0x6A`), or to 3V3 for the second address (`0x6B`)." },
      ],
      predict: [
        { ask: "No chip is pulling SDA down right now. What's on the line?", options: ["LOW", "HIGH", "It floats"], answer: 1, why: "With nobody tugging the rope down, the pull-up resistor lifts it gently to 3.3 V. An idle I²C bus always rests HIGH.", show: { label: "SDA with its pull-up", tip: "Hold “A chip” to pull the line LOW.", make: () => busPin(true) } },
        { ask: "One chip lets go of SDA while another pulls it LOW. What does everyone read?", options: ["HIGH", "LOW", "A short circuit"], answer: 1, why: "The pulling chip easily beats the gentle pull-up spring, so the whole wire reads LOW — with zero damage, because the resistor limits the current.", show: { label: "One chip pulls", make: () => busPin(false), readouts: s => [{ label: "Through the pull-up", value: fmt.amps(s.amps.get("R1")!) }] } },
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
        after: "One nice ESP32 perk: almost any two spare pins can run I²C — you just tell your code which pin numbers you picked.",
      },
      debug: tune({
        title: "Fails when it's fast", goal: "At 100 kHz this bus works. At **400 kHz** the data is garbage. The line must rise within **300 ns**, and a chip may have to pull down at most **3 mA**.",
        demo: { ...riseDemo, label: "The bus at 400 kHz", tip: "Find a pull-up that meets both limits." }, start: { r: 3 },
        checks: [
          { label: "Rises within 300 ns", test: v => rise(PULLS[v.r]) <= 300e-9, now: v => fmt.seconds(rise(PULLS[v.r])) },
          { label: "At most 3 mA to pull down", test: v => 3.3 / PULLS[v.r] <= 3e-3, now: v => fmt.amps(3.3 / PULLS[v.r]) },
        ],
        hints: ["4.7 kΩ meets the 1000 ns limit at 100 kHz. Which way should you go for faster edges?", "4.7 kΩ takes about 400 ns, still too slow here. 1 kΩ needs 3.3 mA, slightly too much. That leaves 2.2 kΩ."], solution: { r: 2 },
        after: "Slow rising edges are the #1 cause of flaky I²C buses. Whenever a sensor works at 100 kHz and turns to junk at 400 kHz, check your pull-ups first.",
      }),
      recap: ["I²C uses two shared wires: SDA (data) and SCL (clock), with its own address for each chip.", "Open-drain chips only pull LOW — pull-up resistors lift the wires back HIGH.", "Start with 4.7 kΩ pull-ups for 100 kHz, or 2.2 kΩ for 400 kHz."],
      book: [{ section: "13.5", title: "Interfacing with Microcontrollers" }, { section: "12.9", title: "Analog/Digital Interfacing" }],
    },
    {
      id: "spi", title: "Fast lanes: SPI and I²S", minutes: 13,
      board: "Updating a colour screen takes millions of bits per second, and sound needs a nonstop stream with zero gaps. I²C is way too slow for either job.",
      read: [
        { p: "If I²C is a quiet two-lane side street, **SPI** is a wide highway pushing tens of millions of bits every second. **SCLK** is the clock. **MOSI** (Master Out, Slave In) carries data from the ESP32 to the chip. **MISO** carries data back (a screen only receives pictures, so it skips MISO)." },
        { p: "Instead of wasting time calling out addresses, SPI taps each chip straight on the shoulder using its own private **CS** (chip select) wire. Pull a chip's CS wire LOW and it wakes up and listens; everyone else ignores the highway." },
        { figure: "spi" },
        { p: "Why is SPI so much faster? Because chips directly push the wires HIGH and pull them LOW instead of waiting for a slow pull-up resistor to lift them! (When a chip's CS is HIGH, it lets go of MISO so another chip can talk; adding a pull-up on CS keeps chips quiet during reset.)" },
        { p: "Small colour screens add a few helper wires. **DC** (data/command) tells the screen whether incoming bytes are setup orders or real pixels. **RST** resets the screen. **BL** controls the backlight — on our screen module, it's a 3.3 V control input you can dim with PWM (a bare backlight LED without a built-in driver needs its own current-limiting resistor or driver)." },
        { h: "Sound comes in a steady stream" },
        { p: "**I²S** has a nearly matching name to I²C, but it is a completely different bus built just for digital sound — think of a nonstop moving belt for stereo sound. **SCK** ticks each bit, **WS** flips between left and right sound channels, and **SD** carries the sound data. A digital microphone also has an **L/R** pin that sets whether it sits on the left or right channel — tie it to GND or 3V3, never leave it floating." },
        { p: "Easy cheat sheet to remember: slow sensors → **I²C**; screens and memory → **SPI**; sound → **I²S**." },
      ],
      predict: [
        { ask: "You add a second SPI chip next to the screen. Which wire can the two NOT share?", options: ["SCLK", "MOSI", "CS"], answer: 2, why: "CS is the private tap on the shoulder! Every SPI chip needs its own CS wire so the ESP32 can pick who listens, while clock and data are shared.", figure: "spi" },
        { ask: "A 240 × 240 picture has 16 bits per dot. How many bits is that, roughly, and how long does it take at I²C's 0.4 million bits per second?", options: ["0.9 million, over 2 seconds", "0.06 million, 0.1 seconds", "9 million, 20 seconds"], answer: 0, why: "240 × 240 × 16 = 921,600 bits. Pushing that over I²C takes over 2 full seconds per picture — like a slideshow! Over 40 MHz SPI it takes just 0.02 seconds.", figure: "spi" },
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
        after: "Later you can move BL to a spare GPIO pin and dim the screen smoothly with PWM. Always check your screen's datasheet before wiring BL.",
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
        after: "Always double-check supply voltages before anything else — feeding 5 V to a 3.3 V part heats it up fast, and swapped lines can pit two outputs straight against each other.",
      },
      recap: ["SPI reaches high speeds by pushing and pulling lines directly and giving each chip its own CS wire.", "I²S streams digital sound nonstop, with L/R choosing the channel.", "Sensors → I²C; screens → SPI; sound → I²S."],
      book: [{ section: "12.10", title: "Displays" }, { section: "16.2", title: "Microphones" }],
    },
    {
      id: "boot", title: "What an ESP32 needs to start", minutes: 14,
      board: "A ready-made dev board hides all the startup wiring for you. On your own custom board, you wire it yourself — and the whole thing takes just eight tiny parts.",
      read: [
        { p: "Instead of soldering a bare chip, you'll use an ESP32-S3 **module** — a ready-made metal tin holding the chip, memory, and timing crystal, with a Wi-Fi antenna poking out one end. Think of a ready-made engine block: you only need to hook up four basic things to make it wake up." },
        { p: "**1. Clean power.** A 3.3 V supply rated for at least 500 mA, paired with a 10 µF bulk capacitor nearby and a 100 nF decoupling capacitor right against the module's 3V3 pin." },
        { p: "**2. A short wake-up wait.** Put 10 kΩ up to 3V3 and 1 µF down to ground on the EN pin — the exact RC timer you built earlier. If EN floats, the chip may never start, or randomly restart whenever your hand comes close." },
        { p: "**3. The right startup mode.** The split second the ESP32 wakes up, it glances at a few special **strapping pins** — like checking which uniform to put on for the day. The main one is **GPIO0**: HIGH means “run my saved program.” LOW (along with **GPIO46** at its default LOW) enters **download mode**, where the chip sits and waits for new code over USB." },
        { p: "**4. Two rescue buttons.** Wire a RESET button from EN to ground and a BOOT button from GPIO0 to ground. Hold BOOT, tap RESET, then let go of BOOT, and you force download mode by hand. Usually USB does this for you, but on the day a buggy program freezes USB, those two buttons save the day!" },
        { demo: { label: "GPIO0 at start-up", tip: "Hold BOOT and see what the chip would read.", make: () => bootPin("GPIO0", false, true), trace: "GPIO0" } },
      ],
      predict: [
        { ask: "You forget the resistor on EN and leave the pin open. What happens?", options: ["It starts normally", "It behaves unpredictably", "It never starts"], answer: 1, why: "Without a pull-up holding EN steady, it floats like a loose flag in the wind — your board might run on your desk and randomly restart the second you pick it up.", show: { label: "EN with nothing holding it", make: () => bootPin("EN", false, false), trace: "EN" } },
        { ask: "GPIO0 is LOW and GPIO46 is at its default LOW at reset. What does the ESP32 do?", options: ["Runs your program", "Waits for a new program", "Turns off"], answer: 1, why: "GPIO0 LOW + GPIO46 LOW tells the chip to enter download mode and wait for a new program. If a board seems dead and never runs code, check whether something is holding GPIO0 LOW by mistake!", show: { label: "Mode sampled at reset", resetOnChoice: true, tip: "Each choice resets the chip. Tapping BOOT afterwards cannot change the latched mode.", controls: [{ kind: "choice", id: "boot", label: "BOOT at reset", options: ["Held", "Released"], start: 0 }], make: v => bootPin("GPIO0", v.boot === 0, true), readouts: (_s, _b, v) => [{ label: "Mode", value: v.boot === 0 ? "download" : "run" }] } },
      ],
      build: {
        kind: "nets", title: "The minimum circuit", goal: "Connect everything the module needs to start. C1 belongs to EN. C2 and C3 steady the supply.",
        parts: bootParts, nets: ["3V3", "GND", "EN", "BOOT"], start: { nets: {}, values: {} }, checks: bootChecks,
        hints: ["Every part here has two ends, and one of them is on 3V3 or GND. Which pin does each one serve?", "R1: 3V3 to EN. C1 and SW1: EN to GND. R2: 3V3 to BOOT, with GPIO0 on BOOT. SW2: BOOT to GND. C2 and C3: 3V3 to GND."],
        solution: bootDone, after: "That's it — aside from a power supply, you just wired a working ESP32 computer! Everything else on your gadget is just extras on top.",
      },
      debug: {
        kind: "nets", title: "Stuck in download mode", goal: "This board always waits for a new program and never runs the one it has. It also resets itself now and then. Find **two** mistakes.",
        parts: bootParts, nets: ["3V3", "GND", "EN", "BOOT"], checks: bootChecks,
        start: wire({ U1: "3V3=3V3 GND=GND EN=EN GPIO0=BOOT", R1: "1=3V3 2=EN", R2: "1=GND 2=BOOT", C1: "1=3V3 2=GND", C2: "1=3V3 2=GND", C3: "1=3V3 2=GND", SW1: "1=EN 2=GND", SW2: "1=BOOT 2=GND" }),
        hints: ["What holds GPIO0 when nobody presses BOOT? And what's missing on EN?", "R2 pulls BOOT to GND, but should pull it to 3V3. And C1 sits on the supply, but belongs between EN and GND."],
        solution: bootDone, after: "EN and GPIO0 are behind most “help, my custom ESP32 won't boot!” posts online. Now you know the exact two pins to check first.",
      },
      recap: ["EN needs 10 kΩ up to 3V3 and 1 µF down to ground.", "GPIO0 HIGH runs your code; GPIO0 + GPIO46 LOW at reset enters download mode.", "Keep 10 µF and 100 nF capacitors close to the module's power pin."],
      book: [{ section: "13.1", title: "Basic Structure of a Microcontroller" }, { section: "13.2", title: "Example Microcontrollers" }],
    },
    {
      id: "pins", title: "Choosing pins", minutes: 12,
      board: "Plan every ESP32 pin on paper before you draw the board. Changing your mind after ordering means making a whole new PCB.",
      read: [
        { p: "The ESP32 is very flexible: an internal switchboard lets almost any signal use almost any pin, so you can pick whichever pin sits closest on your board. Still, picking pins is like seating people on a plane — a few seats have strict rules, so seat the picky ones first!" },
        { figure: "pinmap" },
        { p: "The built-in voltmeter inside the chip is called the **ADC** (analog-to-digital converter) — it turns a smooth voltage into a number your code can read. The ESP32-S3 has two ADCs. **ADC1 (GPIO1 to 10)** always works cleanly. **ADC2** shares internal parts with the Wi-Fi radio and can fail whenever Wi-Fi is on! Always put anything you want to **measure** (like the battery divider and knob) on GPIO1–10." },
        { p: "What about strapping pins? The ESP32 only checks them at the moment of startup, so you can reuse them — as long as whatever you wire to them never pulls them the wrong way during boot. If you have spare normal pins, leave strapping pins alone and save yourself the headache." },
        { p: "Follow this easy seating order: **1. USB first** (fixed on GPIO19 & 20 — no choice). **2. Analog voltage readings** (pick from GPIO1–10). **3. Data buses** (I²C, SPI, I²S). **4. Simple on/off parts** (buttons, LEDs, buzzers) take whatever normal pins are left over." },
      ],
      predict: [
        { ask: "You connect the battery divider to GPIO14. In your first test it works. Then you turn on Wi-Fi. What may happen?", options: ["Nothing changes", "The readings fail now and then", "The pin burns out"], answer: 1, why: "GPIO14 belongs to ADC2, which clashes with the Wi-Fi radio! Move battery sensing onto ADC1 (GPIO1 to 10) so Wi-Fi never gets in the way.", figure: "pinmap" },
        { ask: "A button on GPIO46 has a pull-up to 3.3 V. Why is that a bad idea?", options: ["GPIO46 can't be an input", "It holds a strapping pin HIGH at start-up", "It needs 5 V"], answer: 1, why: "Holding strapping pin GPIO46 HIGH blocks download mode when you try to upload code using GPIO0. Pick a plain pin with no secret second job.", figure: "pinmap" },
      ],
      build: {
        kind: "nets", title: "Plan the pins", goal: "Give each function a suitable pin on the ESP32. Some pins are traps, so leave those empty. The figure in the first step helps.", figure: "pinmap",
        parts: planParts, nets: planNets, fixed: planFixed, spare: planSpare, start: wire(planEnds), checks: planChecks,
        hints: ["Start with USB: there's only one right answer. Then find pins from 1 to 10 that aren't strapping pins for the battery and the knob.", "GPIO19 is USB_N and GPIO20 is USB_P. GPIO1 is BAT_SENSE, GPIO2 is KNOB, GPIO8 is SDA, GPIO9 is SCL and GPIO21 is BUZZER. Leave 3, 14, 36 and 46 empty."],
        solution: wire({ ...planEnds, U1: pinWiring(["BAT_SENSE", "KNOB", "SDA", "SCL", "USB_N", "USB_P", "BUZZER"]) }),
        after: "Copy your finished pin table right into the top of your code too — wiring one pin on the board and typing another in code is a classic mistake that wastes hours.",
      },
      debug: {
        kind: "nets", title: "Review a pin plan", goal: "A friend sends you this plan. **Three** functions sit on pins that will cause trouble. Move them.", figure: "pinmap",
        parts: planParts, nets: planNets, fixed: planFixed, spare: planSpare, checks: planChecks,
        start: wire({ ...planEnds, U1: "GPIO1=BAT_SENSE GPIO14=KNOB GPIO8=SDA GPIO36=SCL GPIO19=USB_N GPIO20=USB_P GPIO46=BUZZER" }),
        hints: ["Check each used pin against the table.", "KNOB on 14 clashes with Wi-Fi: move it to GPIO2. SCL on 36 may belong to extra memory: use GPIO9. BUZZER on 46 is a strapping pin: use GPIO21."],
        solution: wire({ ...planEnds, U1: pinWiring(["BAT_SENSE", "KNOB", "SDA", "SCL", "USB_N", "USB_P", "BUZZER"]) }),
        after: "Notice how sneaky those three traps are: a quick desk test passes fine, and the problems only show up weeks later when Wi-Fi or extra memory turns on.",
      },
      recap: ["Put analog voltage readings on ADC1 (GPIO1 to 10) so Wi-Fi doesn't get in the way.", "Avoid strapping pins, USB pins, and pins used by memory whenever you have spares.", "Lock down your pin map on paper before drawing the board."],
      book: [{ section: "13.5", title: "Interfacing with Microcontrollers" }],
    },
  ],
};

