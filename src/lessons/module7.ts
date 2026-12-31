import { board, part, wires, type Board } from "../engine/board";
import * as fmt from "../ui/format";
import { track, via, type PcbCtx, type PcbExercise, type PcbPart, type PcbState } from "../pcb";
import { between, sayNum, type Ctx, type Demo, type Module } from "./types";

const lock = { locked: true, fixed: true };
const w = (path: string) => wires(path, { locked: true });
const pads = (s: string) => s.trim().split(/\s+/).map(p => { const [n, xy, net] = p.split("@"); const [x, y] = xy.split(",").map(Number); return { n, x, y, net: net ?? "" }; });
const done = [
  { label: "Every connection is made", test: (c: { allRouted(): boolean }) => c.allRouted() },
  { label: "No two nets touch", test: (c: { clashes(): unknown[]; s: PcbState }) => c.s.tracks.length > 0 && !c.clashes().length },
];

// ---- First tracks ----
const firstParts: PcbPart[] = [
  { id: "J1", name: "Input", w: 1, h: 3, look: "small", pads: pads("1@0,0@LIGHT 2@0,2@GND") },
  { id: "R1", name: "330 Ω", w: 3, h: 1, look: "small", pads: pads("1@0,0@LIGHT 2@2,0@LED_A") },
  { id: "D1", name: "LED", w: 3, h: 1, look: "small", pads: pads("A@0,0@LED_A K@2,0@GND") },
];
const firstAt: PcbState["at"] = { J1: [1, 3], R1: [6, 2], D1: [11, 4] };
const firstDone: PcbState = { at: firstAt, tracks: [track("LIGHT", 0, "1,3 2,2 6,2"), track("LED_A", 0, "8,2 9,2 11,4"), track("GND", 0, "13,4 11,6 2,6 1,5")], vias: [] };
const first = { kind: "pcb" as const, cols: 16, rows: 9, parts: firstParts, can: { route: true }, checks: done };

// ---- Placement ----
const placeParts: PcbPart[] = [
  { id: "U1", name: "ESP32-S3", w: 10, h: 9, look: "module", antenna: true, pads: pads("3V3@0,3@3V3 GND@0,5@GND SDA@9,3@SDA SCL@9,5@SCL") },
  { id: "J1", name: "USB", w: 4, h: 3, look: "usb", pads: pads("5V@0,0@5V GND@3,0@GND") },
  { id: "U2", name: "3.3 V", w: 3, h: 3, look: "chip", pads: pads("IN@0,2@5V GND@2,2@GND OUT@1,0@3V3") },
  { id: "C1", name: "10 µF", w: 3, h: 1, look: "small", pads: pads("1@0,0@5V 2@2,0@GND") },
  { id: "C2", name: "100 nF", w: 3, h: 1, look: "small", pads: pads("1@2,0@3V3 2@0,0@GND") },
  { id: "U3", name: "Motion", w: 3, h: 3, look: "chip", pads: pads("VDD@0,0@3V3 GND@2,0@GND SDA@0,2@SDA SCL@2,2@SCL") },
];
const at = (s: string): PcbState => ({ at: Object.fromEntries(s.trim().split(/\s+/).map(p => { const [id, xy] = p.split("@"); return [id, xy.split(",").map(Number) as unknown as [number, number]]; })), tracks: [], vias: [] });
const placed = at("U1@8,0 J1@1,13 U2@1,8 C1@1,11 C2@4,3 U3@14,11");
const antenna: PcbExercise["checks"][number] = { label: "The antenna end sits at a board edge, facing out", test: c => c.antennaAtEdge("U1") };
const socket: PcbExercise["checks"][number] = { label: "The USB socket sits at an edge", test: c => { const b = c.box("J1"); return b.x === 0 || b.y === 0 || b.x + b.w === 20 || b.y + b.h === 16; } };
const nothing: PcbExercise["checks"][number] = { label: "Nothing overlaps", test: c => !c.overlaps().length };

// ---- Two layers ----
const crossParts: PcbPart[] = [
  { id: "J1", name: "Sensor", w: 1, h: 7, look: "small", locked: true, pads: pads("1@0,0@SDA 2@0,3@SCL 3@0,6@MOTION") },
  { id: "J2", name: "ESP32", w: 1, h: 7, look: "small", locked: true, pads: pads("1@0,0@MOTION 2@0,3@SCL 3@0,6@SDA") },
];
const crossAt: PcbState["at"] = { J1: [1, 1], J2: [14, 1] };
const crossDone: PcbState = {
  at: crossAt, vias: [via("SDA", 3, 1), via("SDA", 12, 7)],
  tracks: [track("SCL", 0, "1,4 14,4"), track("SDA", 0, "1,1 3,1"), track("SDA", 1, "3,1 5,1 11,7 12,7"), track("SDA", 0, "12,7 14,7"), track("MOTION", 0, "1,7 3,9 14,9 15,8 15,2 14,1")],
};
const cross = { kind: "pcb" as const, cols: 17, rows: 11, parts: crossParts, can: { route: true, back: true }, checks: [...done, { label: "A connection uses the back between vias", test: (c: PcbCtx) => c.usesBack() }, { label: "At most 4 vias", test: (c: { s: PcbState }) => c.s.vias.length <= 4, now: (c: { s: PcbState }) => `${c.s.vias.length} vias` }] };

// ---- Power, ground, antenna ----
const planeParts: PcbPart[] = [
  { id: "U1", name: "ESP32-S3", w: 10, h: 10, look: "module", locked: true, pads: pads("3V3@0,4@3V3 GND@0,6@GND GND2@9,6@GND") },
  { id: "J1", name: "USB", w: 4, h: 3, look: "usb", locked: true, pads: pads("5V@0,0@5V GND@3,0@GND") },
  { id: "U2", name: "3.3 V", w: 3, h: 3, look: "chip", locked: true, pads: pads("IN@0,2@5V GND@2,2@GND OUT@1,0@3V3") },
  { id: "C1", name: "10 µF", w: 3, h: 1, look: "small", locked: true, pads: pads("1@0,0@5V 2@2,0@GND") },
  { id: "C2", name: "100 nF", w: 3, h: 1, look: "small", locked: true, pads: pads("1@2,0@3V3 2@0,0@GND") },
];
const planeAt: PcbState["at"] = { U1: [9, 0], J1: [1, 13], U2: [1, 7], C1: [5, 11], C2: [4, 4] };
const stubs = [track("GND", 0, "4,13 4,12"), track("GND", 0, "3,9 4,9"), track("GND", 0, "7,11 8,11"), track("GND", 0, "9,6 8,6"), track("GND", 0, "18,6 19,6")];
const drops = [via("GND", 4, 12), via("GND", 4, 9), via("GND", 8, 11), via("GND", 8, 6), via("GND", 19, 6)];
const five = [track("5V", 0, "1,13 1,9", true), track("5V", 0, "1,11 5,11", true)];
const planeDone: PcbState = { at: planeAt, tracks: [...five, track("3V3", 0, "2,7 2,6 3,5 5,5 6,4", true), track("3V3", 0, "6,4 9,4", true), ...stubs, track("GND", 0, "4,4 4,3")], vias: [...drops, via("GND", 4, 3)] };
const plane = {
  kind: "pcb" as const, cols: 20, rows: 16, parts: planeParts, can: { route: true, wide: true }, plane: true, keepout: { x: 9, y: 0, w: 10, h: 3, label: "Antenna: no copper" },
  checks: [...done, { label: "Every GND pad reaches a ground via within two steps", test: (c: PcbCtx) => c.groundReturns(2) }, { label: "5V and 3V3 are wide all the way", test: (c: { wide(n: string): boolean }) => c.wide("5V") && c.wide("3V3") }, { label: "No copper near the antenna", test: (c: { keepoutClear(): boolean; s: PcbState }) => c.s.tracks.length > 0 && c.keepoutClear() }],
};

// ---- Factory rules ----
/** Temperature rise of an outer track, IPC-2221, 35 µm copper. */
const warm = (amps: number, mm: number) => Math.pow(amps / (0.048 * Math.pow(mm * 39.37 * 1.378, 0.725)), 1 / 0.44);
const rules: Demo = {
  label: "Design rules", tip: "These go into KiCad once, and then it checks every track for you.",
  controls: [{ kind: "slider", id: "w", label: "Width of power tracks", min: 0.1, max: 1, step: 0.05, start: 0.1, show: v => `${v.toFixed(2)} mm` }, { kind: "slider", id: "g", label: "Gap between tracks", min: 0.05, max: 0.3, step: 0.05, start: 0.05, show: v => `${v.toFixed(2)} mm` }, { kind: "slider", id: "h", label: "Via hole", min: 0.1, max: 0.6, step: 0.1, start: 0.1, show: v => `${v.toFixed(1)} mm` }],
  plot: v => ({ title: "How warm a 1 A track gets", x: { max: 1, label: "Track width in mm", ticks: [[0.1, "0.1"], [0.5, "0.5"], [1, "1"]] }, y: { max: 40, ticks: [[0, "0 °C"], [20, "+20 °C"], [40, "+40 °C"]] }, bands: [{ from: 0, to: 5, label: "", tone: "mint" }],
    lines: [{ label: "1 amp", tone: "coral", pts: [...Array(46)].map((_, i) => [0.1 + i * 0.02, Math.min(40, warm(1, 0.1 + i * 0.02))]) }, { label: "Your width", tone: "blue", dash: true, pts: [[v.w, 0], [v.w, 40]] }] }),
  readouts: (_s, _b, v) => [{ label: "Your track warms by", value: `${warm(1, v.w) >= 40 ? "over 40" : warm(1, v.w).toFixed(1)} °C` }],
};
const bench = (bridge: boolean): Board => board(5, 4, [
  part("battery", "0,2 0,1", 3.3, { ...lock, name: "3.3 V" }), w("0,1 0,0"),
  part("resistor", "0,0 1,0", 33, { ...lock, id: "Limit" }), w("1,0 4,0"), w("0,2 0,3 4,3"),
  w("2,1 2,3"), w("3,0 3,1"), part("capacitor", "3,1 3,2", 1e-5, lock), w("3,2 3,3"),
  part("resistor", "4,0 4,1", 2200, { ...lock, id: "Board" }), w("4,1 4,3"),
  bridge ? wires("2,1 3,1") : [],
], { gnd: [0, 3], rating: 2, time: { dt: 1e-4, speed: 0.05 } });

export const module7: Module = {
  id: "pcb", title: "The circuit board", tone: "aqua",
  lessons: [
    {
      id: "copper", title: "From drawing to copper", minutes: 13,
      board: "A PCB is your schematic turned into metal. Every net becomes a piece of copper that touches all its pins and nothing else.",
      read: [
        { p: "A simple board is a sheet of fibreglass with copper on both sides. Most of the copper gets removed, and what's left are your connections. A line of copper is called a **track** or trace." },
        { figure: "stack" },
        { p: "On top lies the coloured **solder mask**, a lacquer that covers everything except the spots you solder to. Those spots are the **pads**. The white printing, with names like R1, is the **silkscreen**." },
        { p: "Every part needs a **footprint**: the exact pattern of pads that fits its legs. KiCad comes with thousands. Choosing the wrong one is the most common beginner's mistake, so compare it with the package drawing in the datasheet." },
        { figure: "footprint" },
        { p: "Small parts have sizes such as **0603** or 0805, their length and width in hundredths of an inch. 0603 is 1.6 × 0.8 mm. For your first board take 0805 or 0603: small, but you can still place them with tweezers." },
        { p: "Tracks may run straight or at 45 degrees. While you work, thin lines show which pads still belong together. They're called the **ratsnest**, and your job is to make them all disappear." },
      ],
      predict: [
        { ask: "Two tracks of different nets touch somewhere. What is that on the real board?", options: ["Fine, if they're thin", "A short circuit", "A capacitor"], answer: 1, why: "Copper is copper. Where two nets touch, they become one, whatever the schematic says.", figure: "stack" },
        { ask: "What is the solder mask for?", options: ["It makes the board stronger", "It keeps solder on the pads only", "It carries the current"], answer: 1, why: "Without it, solder would run along the copper and bridge neighbouring pads.", figure: "stack" },
      ],
      build: { ...first, title: "Your first tracks", goal: "Join the input, the resistor and the LED. Drag from pad to pad along the dashed lines, without letting two nets touch.", start: { at: firstAt, tracks: [], vias: [] },
        hints: ["Start with the shortest one, between R1 and D1. Then the other two.", "LIGHT goes along the top from J1 to R1. LED_A goes from R1 down to D1. GND takes the bottom way, from D1 back to J1."],
        solution: firstDone, after: "Three nets, three pieces of copper. A real board is the same thing a hundred times." },
      debug: { ...first, title: "A short you can see", goal: "KiCad reports that two nets touch on this board. Find the spot with “What's wrong?”, tap the bad track, remove it and draw it again.",
        start: { at: firstAt, tracks: [track("LIGHT", 0, "1,3 2,2 6,2"), track("LED_A", 0, "8,2 8,6 9,6 11,4"), track("GND", 0, "13,4 11,6 2,6 1,5")], vias: [] },
        hints: ["Where do a vertical and a horizontal track meet?", "LED_A dips down onto the GND track. Remove LED_A and draw it straight from R1 to D1."],
        solution: firstDone, after: "On screen it's obvious. On a board with 300 tracks it isn't, and that's why the software checks it." },
      recap: ["Nets become tracks, legs become pads.", "Check every footprint against the datasheet.", "Different nets must never touch."],
      book: [{ section: "7.2", title: "Constructing Circuits" }],
    },
    {
      id: "placement", title: "Placing the parts", minutes: 14,
      board: "Professionals spend more time placing than routing. Good placement makes the tracks draw themselves.",
      read: [
        { p: "Start with everything that has **no choice**. The USB socket must reach the edge. The buttons, screen and knob must match the case. And the antenna needs free air." },
        { figure: "antenna" },
        { p: "The ESP32 module's antenna should **hang over the edge** of the board, or at least sit right at it, with no copper above, below or beside it. Metal near an antenna swallows the signal. Your battery is metal too, so keep it away from that corner." },
        { p: "Then place each **decoupling capacitor right beside the pin** it serves. It covers gulps that last billionths of a second, and every extra millimetre of track slows it down. The same goes for the capacitors at the regulator." },
        { p: "Next, keep parts that work together close together, in the order the current flows: socket, protection, regulator, chips. And keep warm parts away from sensitive ones. A motion sensor next to a hot regulator drifts." },
        { p: "Turn and move parts until the ratsnest has short lines and few crossings. Every crossing you remove now is a detour you don't need later." },
      ],
      predict: [
        { ask: "Where's the best place for the ESP32's 100 nF capacitor?", options: ["Next to the regulator", "Right beside the ESP32's 3V3 pin", "Anywhere on the 3V3 net"], answer: 1, why: "In the schematic all three look the same. On copper, distance matters, and the gulps happen at the chip.", figure: "antenna" },
        { ask: "The antenna sits in the middle of the board, with ground copper all around. What happens?", options: ["Better range", "Much worse range, or no connection", "Nothing"], answer: 1, why: "The copper catches the radio waves. It may still work across the table, and fail in the next room.", figure: "antenna" },
      ],
      build: { kind: "pcb", title: "Find a home for everything", goal: "Drag the parts into place. Only the distances in the checks matter, so there are many good answers.", cols: 20, rows: 16, parts: placeParts, can: { move: true }, start: at("U1@5,5 J1@8,6 U2@0,0 C1@15,1 C2@16,13 U3@1,12"),
        checks: [antenna, socket,
          { label: "C2 is within 2 dots of the ESP32's 3V3 pin", test: c => c.apart(["C2", "1"], ["U1", "3V3"]) <= 2, now: c => `${c.apart(["C2", "1"], ["U1", "3V3"]).toFixed(1)} dots` },
          { label: "C1 is within 3 dots of the regulator's IN", test: c => c.apart(["C1", "1"], ["U2", "IN"]) <= 3, now: c => `${c.apart(["C1", "1"], ["U2", "IN"]).toFixed(1)} dots` },
          nothing],
        hints: ["Big things first: the ESP32 at the top, the socket at an edge. Then the small ones around them.", "ESP32 at the top right, its 3V3 pin facing left, with C2 just left of it. USB at the bottom left, the regulator above it, and C1 in between."],
        solution: placed, after: "Look at the dashed lines: power comes in at the bottom left and flows up to the ESP32. Now routing will be easy." },
      debug: { kind: "pcb", title: "Bad reception, odd readings", goal: "This layout connects to Wi-Fi only from one metre away, and the motion sensor drifts as the board warms up. Move the module, its capacitor and the sensor.", cols: 20, rows: 16, parts: placeParts, can: { move: true }, start: at("U1@8,5 J1@1,13 U2@1,8 C1@1,11 C2@4,8 U3@4,4"),
        checks: [antenna, socket,
          { label: "The motion sensor is at least 8 dots from the regulator", test: c => c.apart(["U3", "VDD"], ["U2", "OUT"]) >= 8, now: c => `${c.apart(["U3", "VDD"], ["U2", "OUT"]).toFixed(1)} dots` },
          { label: "C2 stays within 3 dots of the ESP32's 3V3 pin", test: c => c.apart(["C2", "1"], ["U1", "3V3"]) <= 3, now: c => `${c.apart(["C2", "1"], ["U1", "3V3"]).toFixed(1)} dots` },
          nothing],
        hints: ["What does the antenna need? And what's warm on this board?", "Move the ESP32 to the top edge, and take C2 along with it. Then put the sensor in the bottom right corner."],
        solution: placed, after: "Neither problem is visible in the schematic, and no rule check finds them. Placement is where experience shows, and now you have some." },
      recap: ["Edges and antenna first, then chips, then small parts.", "Decoupling capacitors touch their pin, nearly.", "Short dashed lines, few crossings."],
      book: [{ section: "17.2", title: "Breakout Boards and Modules" }],
    },
    {
      id: "layers", title: "Two layers and vias", minutes: 13,
      board: "On one side of a board, two lines can never cross. On two sides, they can.",
      read: [
        { p: "Sometimes the pins sit in the wrong order and no path around is left. Then a track has to dive to the other side, pass underneath, and come up again." },
        { p: "It does that through a **via**: a tiny drilled hole with copper on its wall, joining front and back. On a cheap board the hole is 0.3 mm wide." },
        { figure: "stack" },
        { p: "Vias cost nothing extra, but each one takes space and adds a little resistance. A few are fine. If you need dozens for one signal, look at your placement again." },
        { p: "A habit that keeps boards tidy: on the front, run mostly left and right. On the back, mostly up and down. On a small board like yours, do nearly everything on the front and use the back only for short hops. The next lesson shows why." },
        { p: "**In this app:** end a track in free space, tap the layer button, and carry on from its end. The via appears by itself." },
      ],
      predict: [
        { ask: "A red track on the front crosses a blue one on the back. Are they connected?", options: ["Yes", "No, there's fibreglass between them"], answer: 1, why: "They pass each other, 1.5 mm apart. Only a via would join them.", figure: "stack" },
        { ask: "How do you connect a part on the front to a track on the back?", options: ["With a via", "It happens by itself", "By soldering a wire"], answer: 0, why: "A small part's pads exist only on its own side. A short piece of track leads to a via, and the via goes through.", figure: "stack" },
      ],
      build: { ...cross, title: "Untangle three lines", goal: "The pins on the right are in the **opposite order**. Connect all three nets. Route at least one connection through the back layer. Use at most 4 vias.", start: { at: crossAt, tracks: [], vias: [] },
        hints: ["Draw SCL straight across the front. Now one of the others has to pass under it, and the third can go around.", "SDA: a short track to the right, switch to Back, diagonally down under SCL, end in free space, switch to Front, and on to the pad. MOTION: go around the bottom and up on the far right."],
        solution: crossDone, after: "One line straight, one under, one around. Any order of pins can be solved this way." },
      debug: { ...cross, title: "Almost finished", goal: "This board looks complete, but the software reports **two** problems: a short on the back, and a connection that's missing in plain sight.",
        start: { at: crossAt, vias: [via("SDA", 3, 1), via("MOTION", 3, 7), via("MOTION", 12, 1)],
          tracks: [track("SCL", 0, "1,4 14,4"), track("SDA", 0, "1,1 3,1"), track("SDA", 1, "3,1 5,1 11,7 12,7"), track("SDA", 0, "12,7 14,7"), track("MOTION", 0, "1,7 3,7"), track("MOTION", 1, "3,7 9,1 12,1"), track("MOTION", 0, "12,1 14,1")] },
        hints: ["Where do two blue tracks cross? And does the blue SDA track ever come back up to the front?", "Remove the blue MOTION track and lead MOTION around the bottom on the front instead. Then tap the blue SDA track and choose “End with a via”."],
        solution: crossDone, after: "A track that ends exactly under another one looks connected from above, and isn't. That's what the dashed line was telling you." },
      recap: ["Two layers let tracks cross.", "A via joins front and back.", "Mostly front, with short hops on the back."],
      book: [{ section: "7.2", title: "Constructing Circuits" }],
    },
    {
      id: "ground", title: "Ground, power and the antenna", minutes: 14,
      board: "This is the lesson that separates boards that work from boards that mostly work.",
      read: [
        { p: "Every current that leaves a chip has to come back through ground. If ground is a long thin line, all chips share its resistance, and one chip's gulps shake everybody else's 0 V." },
        { p: "So we turn the whole back of the board into one big ground area, a **ground plane**. Any ground pad then needs only a short track and a via, and it's connected by the shortest way possible." },
        { p: "Don't cut the plane into pieces. A long track across the back forces currents to go around it. That's why you keep the back nearly empty." },
        { p: "**Power tracks must be wide.** A thin one has resistance, so it gets warm and loses voltage. Espressif asks for at least 0.6 mm for the main 3.3 V track. Signals carry next to nothing, so 0.2 mm is plenty for them." },
        { figure: "antenna" },
        { p: "And nothing goes near the antenna: no tracks, no ground, no vias, on either side. Everywhere else around the module, plenty of ground is good for it." },
        { p: "In KiCad you draw the plane as a **filled zone** on the net GND. Fill the front as well, wherever there's room, and tie the two together with a few extra vias." },
      ],
      predict: [
        { ask: "Why is a full ground plane better than a ground track?", options: ["It looks more professional", "Everything reaches ground by a short, wide way", "It makes the board lighter"], answer: 1, why: "Less resistance, less noise, and heat spreads better. It's also less work: one via per pad instead of a maze.", figure: "antenna" },
        { ask: "A 3V3 track is 0.15 mm wide and feeds the ESP32's 300 mA bursts. What's the risk?", options: ["None", "The voltage dips at every burst", "It's too heavy"], answer: 1, why: "A thin track is a small resistor in series with the chip. By Ohm's law, it drops voltage exactly when the chip needs it most, leaving less margin. Here the chip still gets about 3.20 V. A further dip could reset it.",
          show: { label: "A thin track is a resistor", controls: [{ kind: "choice", id: "w", label: "Track, 10 cm long", options: ["0.15 mm", "0.6 mm"], start: 0 }], make: v => board(4, 4, [part("battery", "0,2 0,1", 3.3, { name: "3.3 V" }), wires("0,1 0,0 1,0"), part("resistor", "1,0 2,0", [0.33, 0.082][v.w], { id: "Track" }), wires("2,0 3,0 3,1"), part("resistor", "3,1 3,2", 11, { id: "ESP32" }), wires("3,2 3,3 0,3 0,2")], { gnd: [0, 3], rating: 2 }), readouts: s => [{ label: "ESP32 gets", value: fmt.volts(s.volts.get("3,1") ?? 0) }] } },
      ],
      build: { ...plane, title: "Power the ESP32", goal: "The blue back is all ground. Lead **5V** and **3V3** with **wide** tracks. Connect each GND pad to a ground via within **two grid steps**. Stay out of the antenna area.", start: { at: planeAt, tracks: [], vias: [] },
        hints: ["Tap Thin to switch to Wide for 5V and 3V3. For a GND pad: draw one or two dots away from it, then tap “End with a via”.", "5V: from USB straight up to the regulator, with a branch to C1. 3V3: from the regulator's OUT to C2 and on to the ESP32. Then six GND pads with a via each."],
        solution: planeDone, after: "Look how little ground work was left. That's the ground plane doing its job." },
      debug: { ...plane, title: "Resets when Wi-Fi starts", goal: "This board restarts whenever the radio switches on, and its range is poor. Three things are wrong with its **3V3 track** and **one capacitor**.",
        start: { at: planeAt, tracks: [...five, track("3V3", 0, "2,7 2,6 3,5 5,5 6,4"), track("3V3", 0, "6,4 8,2 10,2 10,3 9,4"), ...stubs, track("GND", 0, "4,4 4,3")], vias: drops },
        hints: ["Follow 3V3 from the regulator to the ESP32. Is it wide? Does it go where it shouldn't? And is every capacitor really connected to ground?", "Remove the track that runs through the antenna area and draw it straight and wide. Make the other 3V3 track wide too. Then tap C2's short GND track and end it with a via."],
        solution: planeDone, after: "The capacitor was there, but its ground wasn't. So it did nothing, and every radio burst pulled the supply down." },
      recap: ["Make the whole back ground.", "Wide power tracks, thin signals.", "Keep all copper away from the antenna."],
      book: [{ section: "2.10", title: "Grounds" }, { section: "11.7", title: "Loose Ends" }],
    },
    {
      id: "order", title: "Checks, ordering and first power-up", minutes: 15,
      board: "The last lesson of the gadget course. After this you know every step from an idea to a board in your hand.",
      read: [
        { p: "Before you order, KiCad runs the **design rules check (DRC)**. It compares every gap, width and hole with the limits you set, and it compares the board with your schematic. Take the limits from the factory's website. Zero errors, or no order." },
        { demo: rules },
        { p: "Then export the **Gerber files**, one picture per layer, plus a drill file for the holes. Open them in a viewer once more and look at them like a stranger. Are the names readable? Is the USB socket the right way round? Print the board at full size and lay your parts on it." },
        { p: "Five small two-layer boards cost a few euros. Many factories also solder the small parts for you. For that they need two lists: the **BOM**, or bill of materials, and the positions of the parts. For a first board with a USB-C socket and a module, that's money well spent." },
        { h: "Your way through KiCad" },
        { p: "**1.** Draw the schematic, block by block. **2.** Give every part a footprint. **3.** Run ERC. **4.** Move everything to the board and draw the outline. **5.** Place, edges and antenna first. **6.** Route power, then signals. **7.** Fill the ground zones. **8.** Run DRC. **9.** Export and order." },
        { h: "The first power-up" },
        { warn: "With all power disconnected, check for persistent low resistance from each supply to ground. A brief beep can be capacitors charging. Leave USB and the battery disconnected and hold EN LOW. Use one bench supply at the intended input with a **current limit** suitable for the disabled board. Verify the rails. If voltage stays low at the limit, switch off and check for shorts or excess load. Disconnect the bench supply before trying USB. Check battery polarity before connecting it last." },
        { p: "And have someone experienced look over your charging circuit before you build it. That's normal practice, not a sign of weakness, and this gadget is for children." },
      ],
      predict: [
        { ask: "You power a new board from a supply limited to 100 mA. It shows 0.4 V instead of 5 V, at exactly 100 mA. What does that mean?", options: ["The supply is broken", "The supply is limiting current", "It is safe to increase the limit"], answer: 1, why: "Charging capacitors can briefly draw extra current. If the voltage stays low, switch off and investigate a possible short or overload. This drawing uses a series resistor to reproduce one reading.",
          show: { label: "One example with a 46 Ω series resistor", make: () => board(4, 4, [part("battery", "0,2 0,1", 5, { name: "5 V" }), wires("0,1 0,0"), part("resistor", "0,0 1,0", 46, { id: "Limit" }), wires("1,0 3,0 3,1"), part("resistor", "3,1 3,2", 4, { id: "Short" }), wires("3,2 3,3 0,3 0,2")], { gnd: [0, 3], rating: 2 }), readouts: s => [{ label: "Board gets", value: fmt.volts(s.volts.get("3,1") ?? 0) }, { label: "Current", value: fmt.amps(s.amps.get("BT1")!) }] } },
        { ask: "DRC shows no errors. Is the board guaranteed to work?", options: ["Yes", "No, it only checked the rules it knows"], answer: 1, why: "It can't know that the sensor needs 3V3 or that the antenna is badly placed. Rules catch slips. Reviews catch wrong ideas.", figure: "antenna" },
      ],
      build: {
        kind: "tune", title: "Set the rules", goal: "The factory needs gaps of at least **0.15 mm** and holes of at least **0.3 mm**. Your 1 A power tracks shouldn't warm up by more than **5 °C**. Don't make tracks wider than 0.8 mm, or they won't fit.",
        demo: rules, start: { w: 0.1, g: 0.05, h: 0.1 },
        checks: [
          { label: "Power tracks warm up by 5 °C or less", test: v => warm(1, v.w) <= 5, now: v => `${warm(1, v.w) >= 40 ? "over 40" : warm(1, v.w).toFixed(1)} °C` },
          { label: "Power tracks no wider than 0.8 mm", test: v => v.w <= 0.8001, now: v => `${v.w.toFixed(2)} mm` },
          { label: "Gaps the factory can make", test: v => v.g >= 0.1499, now: v => `${v.g.toFixed(2)} mm` },
          { label: "Holes the factory can drill", test: v => v.h >= 0.2999, now: v => `${v.h.toFixed(1)} mm` },
        ],
        hints: ["Start with the width and watch the curve. Then the two factory limits.", "0.5 mm wide, with 0.2 mm gaps and 0.3 mm holes, is a comfortable choice."],
        solution: { w: 0.5, g: 0.2, h: 0.3 }, after: "With a bit of reserve everywhere, any factory can make it. Only go to the limits when you have to.",
      },
      debug: {
        title: "First power-up", goal: "Here a 33 Ω resistor limits a short on a 3.3 V supply to 100 mA. The board reads **almost nothing** instead of about 3.25 V. Somewhere there's a **solder bridge**. Find it with the voltmeter and remove it.",
        start: bench(true), kit: [{ type: "wire" }], meter: { red: [3, 0], black: [0, 3] },
        checks: [
          { label: "The board gets 3.2 to 3.4 V", test: (c: Ctx) => between(c.across("Board"), 3.2, 3.4), now: (c: Ctx) => sayNum(c.across("Board"), fmt.volts) },
          { label: "The supply gives less than 50 mA", test: (c: Ctx) => c.amps("BT1") > 0.001 && c.amps("BT1") < 0.05, now: (c: Ctx) => sayNum(c.amps("BT1"), fmt.amps) },
        ],
        hints: ["The rail and ground are at almost the same voltage. Which piece of wire joins the two?", "The middle column runs down to ground. Remove the horizontal wire from there to the top of the capacitor."],
        solution: bench(false), after: "Look, measure, think, change one thing, measure again. You'll do exactly this on your real board, and now you know what to expect. Well done. You've gone from a battery and a lamp to a circuit board.",
      },
      recap: ["ERC, then DRC, then your own eyes.", "Print it at full size before you order.", "First power-up: no battery, limited current, meter in hand."],
      book: [{ section: "7.1", title: "Safety" }, { section: "7.5", title: "The Electronics Laboratory" }],
    },
  ],
};
