// A technical word must be explained, in bold, the first time a learner meets it.
import { expect, it } from "vitest";
import { lessons } from "../src/lessons";
import type { Block, Lesson } from "../src/lessons/types";

const block = (b: Block) => "p" in b ? b.p : "h" in b ? b.h : "warn" in b ? b.warn : "formula" in b ? b.say
  : "demo" in b ? [b.demo.label, b.demo.tip, ...(b.demo.controls ?? []).flatMap(c => (c.kind === "choice" ? [c.label, ...c.options] : [c.label]))].join("\n") : "";
const text = (l: Lesson) => [l.title, l.board, ...l.read.map(block), ...l.predict.flatMap(q => [q.ask, ...q.options, q.why]),
  ...[l.build, l.debug].flatMap(e => [e.title, e.goal, ...e.checks.map(c => c.label), ...e.hints, e.after]), ...l.recap].join("\n");

const WORDS: Record<string, RegExp> = {
  charge: /\bcharge\b/i, electron: /\belectrons?\b/i, coulomb: /\bcoulombs?\b/i, milliamp: /\bmA\b|milliamp/i, energy: /\benergy\b/i,
  "short circuit": /\bshort circuit/i, joule: /\bjoules?\b/i, cell: /\bcells?\b/i, supply: /\bsupply\b/i, multimeter: /\bmultimeter/i, probe: /\bprobes?\b/i,
  ohm: /\bohms\b|Ω/, kilohm: /\bkilohms?\b|kΩ/i, micro: /\bmicro|µA/i, mega: /\bmega|MΩ/i, series: /\bseries\b/i, parallel: /\bparallel\b/i,
  junction: /\bjunction/i, watt: /\bwatts?\b/i, load: /\bload(s|ed|ing)?\b/i, regulator: /\bregulators?\b/i, PCB: /\bPCB\b/, "milliamp-hour": /\bmAh\b|milliamp-hour/i,
  GPIO: /\bGPIO/, potentiometer: /\bpotentiometer/i, wiper: /\bwiper/i, floating: /\bfloat(s|ing)\b/i, "pull-up": /\bpull-ups?\b/i, schematic: /\bschematic/i, KiCad: /\bKiCad\b/, "3V3": /\b3V3\b/,
  farad: /\bfarads?\b/i, nanofarad: /\bnF\b|nanofarad/i, "decoupling capacitor": /\bdecoupling/i, "time constant": /\btime constants?\b/i, EN: /\bEN\b/,
  diode: /\bdiodes?\b/i, anode: /\banode/i, cathode: /\bcathode/i, LED: /\bLEDs?\b/, Schottky: /\bSchottky/i, "forward voltage": /\bforward voltage/i,
  transistor: /\btransistors?\b/i, base: /\bbase\b(?!-)/i, collector: /\bcollector/i, emitter: /\bemitter/i, MOSFET: /\bMOSFETs?\b/, gate: /\bgate\b/i, drain: /\bdrain\b(?! the)/i, "flyback diode": /\bflyback/i, coil: /\bcoils?\b/i,
  VBUS: /\bVBUS\b/, CC1: /\bCC1\b/, "ESD diode": /\bESD\b/, dropout: /\bdropout/i, LDO: /\bLDO\b/, "body diode": /\bbody diode/i, "power path": /\bpower path/i, "deep sleep": /\bdeep sleep/i,
  PWM: /\bPWM\b/, "duty cycle": /\bduty cycle/i, hertz: /\bhertz\b|\bk?Hz\b/i, "low-pass filter": /\blow-pass/i, ripple: /\bripple/i, SDA: /\bSDA\b/, SCL: /\bSCL\b/, bus: /\bbus\b/i, "open-drain": /\bopen-drain/i,
  SPI: /\bSPI\b/, MOSI: /\bMOSI\b/, "strapping pin": /\bstrapping/i, "download mode": /\bdownload mode/i, ADC: /\bADC\b/, datasheet: /\bdatasheets?\b/i, ERC: /\bERC\b/,
  track: /\btracks?\b/i, "solder mask": /\bsolder mask/i, silkscreen: /\bsilkscreen/i, footprint: /\bfootprint/i, ratsnest: /\bratsnest/i, via: /\bvias?\b/i, "ground plane": /\bground plane/i, DRC: /\bDRC\b/, Gerber: /\bGerber/i, BOM: /\bBOM\b/,
  "DC motor": /\bDC motor/i, "back-EMF": /\bback-EMF/i, "stall current": /\bstall/i, "H-bridge": /\bH-bridge/i, "shoot-through": /\bshoot-through/i, mixing: /\bmixing\b/i, failsafe: /\bfailsafe/i, servo: /\bservos?\b/i, "2S": /\b2S\b/,
};
// Lesson titles name what the lesson is about to explain.
const TITLES = new Set(lessons.map(l => l.lesson.title));

for (const [word, re] of Object.entries(WORDS)) it(`explains “${word}” at first use`, () => {
  const lines = lessons.flatMap(({ lesson }) => text(lesson).split("\n")).filter(t => !TITLES.has(t));
  const first = lines.find(t => re.test(t));
  expect(first, "never used").toBeTruthy();
  const bold = [...first!.matchAll(/\*\*([^*]+)\*\*/g)].some(m => re.test(m[1]));
  expect(bold, `first used unexplained in: ${first}`).toBe(true);
});
