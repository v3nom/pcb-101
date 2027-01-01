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
      board: "A PCB turns your schematic into real metal. Every named net becomes a flat ribbon of copper touching all its pins — and nothing else.",
      read: [
        { p: "Picture a basic circuit board as a sandwich: a stiff sheet of fibreglass in the middle with thin copper foil glued to both faces. At the factory, most of that copper gets eaten away, leaving behind only the metal roads you drew. Each copper road is called a **track** (or trace)." },
        { figure: "stack" },
        { p: "Over the copper goes a coat of coloured paint called the **solder mask** (usually green). It covers every road except the bare metal parking spots where component legs get soldered — those bare spots are **pads**. Finally, white ink called the **silkscreen** prints part names like `R1` and `+` signs on top like street labels." },
        { p: "Every part on your schematic needs a matching **footprint** — the exact pattern of pads that fits its real metal legs, like a shoe-print template. KiCad includes thousands of footprints. Picking the wrong size is the #1 beginner mistake, so always check your footprint against the package drawing in the datasheet." },
        { figure: "footprint" },
        { p: "Tiny surface-mount parts use four-digit size codes like **0603** or 0805 — their length and width in hundredths of an inch (0603 is just 1.6 × 0.8 mm!). For your first board, stick with 0805 or 0603: small, yet still big enough to handle with tweezers." },
        { p: "Copper tracks usually run straight or bend at neat 45-degree angles. While you lay out the board, thin guide lines stretch between pads that still need connecting — like rubber bands called the **ratsnest**. Your goal is to replace every rubber band with a real copper road until none remain." },
      ],
      predict: [
        { ask: "Two tracks of different nets touch somewhere. What is that on the real board?", options: ["Fine, if they're thin", "A short circuit", "A capacitor"], answer: 1, why: "Electricity doesn't read your schematic — it only follows copper! If two copper roads touch, they merge into a short circuit.", figure: "stack" },
        { ask: "What is the solder mask for?", options: ["It makes the board stronger", "It keeps solder on the pads only", "It carries the current"], answer: 1, why: "Solder mask keeps melted solder off the roads so it sticks neatly to the bare pads instead of spilling over and joining nearby tracks by mistake.", figure: "stack" },
      ],
      build: { ...first, title: "Your first tracks", goal: "Join the input, the resistor and the LED. Drag from pad to pad along the dashed lines, without letting two nets touch.", start: { at: firstAt, tracks: [], vias: [] },
        hints: ["Start with the shortest one, between R1 and D1. Then the other two.", "LIGHT goes along the top from J1 to R1. LED_A goes from R1 down to D1. GND takes the bottom way, from D1 back to J1."],
        solution: firstDone, after: "Three nets turned into three separate copper roads. Even a complex smartphone board is just this same idea repeated hundreds of times!" },
      debug: { ...first, title: "A short you can see", goal: "KiCad reports that two nets touch on this board. Find the spot with “What's wrong?”, tap the bad track, remove it and draw it again.",
        start: { at: firstAt, tracks: [track("LIGHT", 0, "1,3 2,2 6,2"), track("LED_A", 0, "8,2 8,6 9,6 11,4"), track("GND", 0, "13,4 11,6 2,6 1,5")], vias: [] },
        hints: ["Where do a vertical and a horizontal track meet?", "LED_A dips down onto the GND track. Remove LED_A and draw it straight from R1 to D1."],
        solution: firstDone, after: "Easy to spot with three tracks — nearly impossible by eye with 300! That is why KiCad checks every gap automatically." },
      recap: ["Schematic nets become copper tracks; part legs solder onto bare pads.", "Double-check every footprint against the datasheet's millimetre drawing.", "Different nets must never touch on copper."],
      book: [{ section: "7.2", title: "Constructing Circuits" }],
    },
    {
      id: "placement", title: "Placing the parts", minutes: 14,
      board: "Pro designers spend more time placing parts than drawing tracks. Place parts carefully, and the tracks almost draw themselves.",
      read: [
        { p: "Think of laying out a PCB like setting up a room: start with everything bolted to the walls first! Your USB socket must sit right at a board edge so a cable can plug in. Buttons, screen, and knob must line up with holes in your case. And your Wi-Fi antenna needs open sky." },
        { figure: "antenna" },
        { p: "Park the ESP32 module's antenna end right at the board edge (or sticking slightly past it), with **zero copper** above, below, or beside it. Metal near an antenna acts like a tin-foil wall blocking your radio signal — keep your metal battery well away from that corner too." },
        { p: "Next, put every **decoupling capacitor right beside its chip's power pin**. Remember the desk water bottle analogy? A chip's gulps last billionths of a second — putting its 100 nF bottle across the room forces the current down a long track and spoils the whole effect. Keep the regulator's input and output capacitors snug against its pins too." },
        { p: "Group teammates together in the natural order electricity flows: USB socket → protection → regulator → chips. And keep hot parts away from sensitive ones — just like you wouldn't put a room thermometer right above a heater, don't put a motion sensor beside a warm regulator or its readings will drift." },
        { p: "Spin and nudge parts until the dashed ratsnest lines look short and mostly untangled. Every crossing you untwist now saves a messy detour later." },
      ],
      predict: [
        { ask: "Where's the best place for the ESP32's 100 nF capacitor?", options: ["Next to the regulator", "Right beside the ESP32's 3V3 pin", "Anywhere on the 3V3 net"], answer: 1, why: "On a schematic, anywhere on 3V3 looks the same. On real copper, distance adds resistance and lag — keep the quick-gulp bottle right next to the thirsty chip!", figure: "antenna" },
        { ask: "The antenna sits in the middle of the board, with ground copper all around. What happens?", options: ["Better range", "Much worse range, or no connection", "Nothing"], answer: 1, why: "Copper around the antenna soaks up and blocks the radio signal. It might work next to your router and drop out completely across the room.", figure: "antenna" },
      ],
      build: { kind: "pcb", title: "Find a home for everything", goal: "Drag the parts into place. Only the distances in the checks matter, so there are many good answers.", cols: 20, rows: 16, parts: placeParts, can: { move: true }, start: at("U1@5,5 J1@8,6 U2@0,0 C1@15,1 C2@16,13 U3@1,12"),
        checks: [antenna, socket,
          { label: "C2 is within 2 dots of the ESP32's 3V3 pin", test: c => c.apart(["C2", "1"], ["U1", "3V3"]) <= 2, now: c => `${c.apart(["C2", "1"], ["U1", "3V3"]).toFixed(1)} dots` },
          { label: "C1 is within 3 dots of the regulator's IN", test: c => c.apart(["C1", "1"], ["U2", "IN"]) <= 3, now: c => `${c.apart(["C1", "1"], ["U2", "IN"]).toFixed(1)} dots` },
          nothing],
        hints: ["Big things first: the ESP32 at the top, the socket at an edge. Then the small ones around them.", "ESP32 at the top right, its 3V3 pin facing left, with C2 just left of it. USB at the bottom left, the regulator above it, and C1 in between."],
        solution: placed, after: "Look at those neat, short dashed lines — power flows smoothly from bottom-left up into the ESP32. Drawing the tracks for this board will be a breeze." },
      debug: { kind: "pcb", title: "Bad reception, odd readings", goal: "This layout connects to Wi-Fi only from one metre away, and the motion sensor drifts as the board warms up. Move the module, its capacitor and the sensor.", cols: 20, rows: 16, parts: placeParts, can: { move: true }, start: at("U1@8,5 J1@1,13 U2@1,8 C1@1,11 C2@4,8 U3@4,4"),
        checks: [antenna, socket,
          { label: "The motion sensor is at least 8 dots from the regulator", test: c => c.apart(["U3", "VDD"], ["U2", "OUT"]) >= 8, now: c => `${c.apart(["U3", "VDD"], ["U2", "OUT"]).toFixed(1)} dots` },
          { label: "C2 stays within 3 dots of the ESP32's 3V3 pin", test: c => c.apart(["C2", "1"], ["U1", "3V3"]) <= 3, now: c => `${c.apart(["C2", "1"], ["U1", "3V3"]).toFixed(1)} dots` },
          nothing],
        hints: ["What does the antenna need? And what's warm on this board?", "Move the ESP32 to the top edge, and take C2 along with it. Then put the sensor in the bottom right corner."],
        solution: placed, after: "Notice that neither of those bugs shows up on a schematic or in any automatic check! Good part placement is a real skill — and now you have it." },
      recap: ["Place fixed edge parts and the antenna first, then chips, then helper parts.", "Keep decoupling capacitors right next to their pins.", "Rotate and move parts until the ratsnest is short with few crossings."],
      book: [{ section: "17.2", title: "Breakout Boards and Modules" }],
    },
    {
      id: "layers", title: "Two layers and vias", minutes: 13,
      board: "On a flat one-sided board, two tracks can never cross without shorting. Using both sides of the board lets roads pass safely over and under each other.",
      read: [
        { p: "Sometimes pins sit in the exact opposite order and there is no way around on the front face. Just like a highway bridge and tunnel, one track dives down to the back side of the board, crosses safely underneath, and climbs back up to the front!" },
        { p: "The elevator between floors is a **via**: a tiny drilled hole (usually 0.3 mm wide on budget boards) lined inside with copper so electricity flows smoothly from front to back." },
        { figure: "stack" },
        { p: "Factories don't charge extra for vias, though each one takes a tiny bit of space and adds a tiny bit of resistance. Using a handful is completely normal — if one signal needs twenty vias, though, go back and adjust your part placement instead." },
        { p: "On a small two-layer board like yours, keep almost all your tracks on the front face, and use the back layer only for short underpasses. The very next lesson explains why keeping the back mostly open pays off so much." },
        { p: "**In this app:** finish drawing a track in an open spot, tap the layer button to flip to the back, and keep drawing from its tip — the via drops in automatically." },
      ],
      predict: [
        { ask: "A red track on the front crosses a blue one on the back. Are they connected?", options: ["Yes", "No, there's fibreglass between them"], answer: 1, why: "They sit on opposite sides of a 1.5 mm fibreglass board that blocks electricity — like a bridge and a tunnel. Only a via connects the two layers.", figure: "stack" },
        { ask: "How do you connect a part on the front to a track on the back?", options: ["With a via", "It happens by itself", "By soldering a wire"], answer: 0, why: "Surface-mount pads only sit on the front copper layer. Draw a short line off the pad, drop a via through the board, and keep going on the back.", figure: "stack" },
      ],
      build: { ...cross, title: "Untangle three lines", goal: "The pins on the right are in the **opposite order**. Connect all three nets. Route at least one connection through the back layer. Use at most 4 vias.", start: { at: crossAt, tracks: [], vias: [] },
        hints: ["Draw SCL straight across the front. Now one of the others has to pass under it, and the third can go around.", "SDA: a short track to the right, switch to Back, diagonally down under SCL, end in free space, switch to Front, and on to the pad. MOTION: go around the bottom and up on the far right."],
        solution: crossDone, after: "One road straight across, one ducking underneath, one curving around. With two layers and vias, you can untangle any pin order." },
      debug: { ...cross, title: "Almost finished", goal: "This board looks complete, but the software reports **two** problems: a short on the back, and a connection that's missing in plain sight.",
        start: { at: crossAt, vias: [via("SDA", 3, 1), via("MOTION", 3, 7), via("MOTION", 12, 1)],
          tracks: [track("SCL", 0, "1,4 14,4"), track("SDA", 0, "1,1 3,1"), track("SDA", 1, "3,1 5,1 11,7 12,7"), track("SDA", 0, "12,7 14,7"), track("MOTION", 0, "1,7 3,7"), track("MOTION", 1, "3,7 9,1 12,1"), track("MOTION", 0, "12,1 14,1")] },
        hints: ["Where do two blue tracks cross? And does the blue SDA track ever come back up to the front?", "Remove the blue MOTION track and lead MOTION around the bottom on the front instead. Then tap the blue SDA track and choose “End with a via”."],
        solution: crossDone, after: "A back-layer track ending right underneath a front-layer track looks joined from above, yet fibreglass keeps them apart! Always trust that last stubborn dashed ratsnest line." },
      recap: ["Front and back copper layers let tracks cross without touching.", "A via is a copper-lined hole connecting the front layer to the back.", "Keep most tracks on the front and save the back for short hops."],
      book: [{ section: "7.2", title: "Constructing Circuits" }],
    },
    {
      id: "ground", title: "Ground, power and the antenna", minutes: 14,
      board: "This is the lesson that turns a flaky hobby board into a rock-solid one.",
      read: [
        { p: "Remember Lesson 1: every drop of current leaving a chip has to return home through ground. If ground is just one long skinny sidewalk, every chip shares its resistance — so when the ESP32 takes a giant radio gulp, its return surge shakes everyone else's 0 V floor!" },
        { p: "The pro move is to turn almost the whole back side of the board into one giant solid sheet of ground copper — a **ground plane**. Think of replacing a narrow sidewalk with an open town square right underneath the whole city. Now any ground pad simply drops a short line and a via straight downstairs, reaching 0 V by the shortest, widest path possible." },
        { p: "Try not to cut that ground square in half! A long signal track cutting across the back forces return currents to take huge detours around the cut. That is why we kept the back mostly empty in the last lesson." },
        { p: "**Make power roads wide.** A thin copper track acts like a narrow pipe with real resistance — under heavy current, it warms up and steals voltage right when the chip needs it. Espressif recommends at least **0.6 mm** wide for the main 3.3 V track. Tiny data signals carry barely any current, so skinny **0.2 mm** tracks are plenty for them." },
        { figure: "antenna" },
        { p: "Keep one zone strictly empty: **no tracks, no ground plane, and no vias** near the antenna on either side of the board. Everywhere else around the module, a solid ground plane actually helps it work cleanly." },
        { p: "In KiCad, you create a ground plane by drawing a **filled zone** named `GND`. You can pour unused spaces on the front with GND too, and stitch front and back together with a few extra ground vias." },
      ],
      predict: [
        { ask: "Why is a full ground plane better than a ground track?", options: ["It looks more professional", "Everything reaches ground by a short, wide way", "It makes the board lighter"], answer: 1, why: "A wide copper sheet cuts down resistance, lowers electrical noise, spreads heat evenly, and saves you from drawing a maze of ground wires — just drop a via at each GND pad!", figure: "antenna" },
        { ask: "A 3V3 track is 0.15 mm wide and feeds the ESP32's 300 mA bursts. What's the risk?", options: ["None", "The voltage dips at every burst", "It's too heavy"], answer: 1, why: "A skinny copper line acts like a hidden resistor in series with your chip. During every 300 mA radio gulp, Ohm's law drops voltage across the track — eating into your safety margin until a dip resets the chip!",
          show: { label: "A thin track is a resistor", controls: [{ kind: "choice", id: "w", label: "Track, 10 cm long", options: ["0.15 mm", "0.6 mm"], start: 0 }], make: v => board(4, 4, [part("battery", "0,2 0,1", 3.3, { name: "3.3 V" }), wires("0,1 0,0 1,0"), part("resistor", "1,0 2,0", [0.33, 0.082][v.w], { id: "Track" }), wires("2,0 3,0 3,1"), part("resistor", "3,1 3,2", 11, { id: "ESP32" }), wires("3,2 3,3 0,3 0,2")], { gnd: [0, 3], rating: 2 }), readouts: s => [{ label: "ESP32 gets", value: fmt.volts(s.volts.get("3,1") ?? 0) }] } },
      ],
      build: { ...plane, title: "Power the ESP32", goal: "The blue back is all ground. Lead **5V** and **3V3** with **wide** tracks. Connect each GND pad to a ground via within **two grid steps**. Stay out of the antenna area.", start: { at: planeAt, tracks: [], vias: [] },
        hints: ["Tap Thin to switch to Wide for 5V and 3V3. For a GND pad: draw one or two dots away from it, then tap “End with a via”.", "5V: from USB straight up to the regulator, with a branch to C1. 3V3: from the regulator's OUT to C2 and on to the ESP32. Then six GND pads with a via each."],
        solution: planeDone, after: "Notice how easy grounding became once the whole back layer was a ground plane — just a tiny hop and a via per pad." },
      debug: { ...plane, title: "Resets when Wi-Fi starts", goal: "This board restarts whenever the radio switches on, and its range is poor. Three things are wrong with its **3V3 track** and **one capacitor**.",
        start: { at: planeAt, tracks: [...five, track("3V3", 0, "2,7 2,6 3,5 5,5 6,4"), track("3V3", 0, "6,4 8,2 10,2 10,3 9,4"), ...stubs, track("GND", 0, "4,4 4,3")], vias: drops },
        hints: ["Follow 3V3 from the regulator to the ESP32. Is it wide? Does it go where it shouldn't? And is every capacitor really connected to ground?", "Remove the track that runs through the antenna area and draw it straight and wide. Make the other 3V3 track wide too. Then tap C2's short GND track and end it with a via."],
        solution: planeDone, after: "The 100 nF capacitor was sitting right beside the chip, yet its ground line had no via to the ground plane! Disconnected on one leg, it couldn't help at all when Wi-Fi gulped power." },
      recap: ["Use the back layer for one solid, unbroken ground plane.", "Use wide tracks for power (0.6 mm+), thin tracks for signals (0.2 mm).", "Keep the antenna zone completely free of copper on both sides."],
      book: [{ section: "2.10", title: "Grounds" }, { section: "11.7", title: "Loose Ends" }],
    },
    {
      id: "order", title: "Checks, ordering and first power-up", minutes: 15,
      board: "The final step of the gadget course! After this, you know the whole journey from blank idea to holding your own working circuit board.",
      read: [
        { p: "Before sending files to a factory, KiCad runs a **design rules check (DRC)** — think of it like a building inspector measuring every hallway width, doorway gap, and drill hole against what the factory can actually make (grab those numbers from the factory's website). It also checks that your copper matches your schematic. Never order until DRC hits zero errors." },
        { demo: rules },
        { p: "Next, export your **Gerber files** (a set of black-and-white layer pictures — one per copper, mask, and silkscreen layer — plus a drill file for every hole). Open them in a viewer and check them with fresh eyes: are text labels readable? Does the USB port face outward? Even better, print the board at 100% scale on paper and set your real parts on top to check fit!" },
        { p: "Five small two-layer boards usually cost just a few euros. Many factories will even solder all the tiny parts for you — just upload your **BOM** (bill of materials: the shopping list of parts) plus a placement file saying where each part sits. For a first board with a tricky USB-C socket and ESP32 module, factory assembly is well worth it." },
        { h: "Your 9-step KiCad roadmap" },
        { p: "**1.** Draw the schematic block by block. **2.** Pick a footprint for every part. **3.** Run ERC. **4.** Pull parts onto the PCB and draw the board outline. **5.** Place edge connectors and antenna first, then chips and caps. **6.** Draw wide power tracks, then signals. **7.** Fill ground zones. **8.** Run DRC to zero errors. **9.** Export Gerbers and order!" },
        { h: "The first power-up" },
        { p: "Powering a brand-new board for the first time is like opening the main water valve in a freshly built house: crack it open gently while watching the flow meter, so a hidden leak can't flood the floor." },
        { warn: "Before turning on any power, use a multimeter to check for steady low resistance (shorts) from each supply rail to ground — a quick split-second beep is normal as capacitors charge. Leave USB and the battery unplugged, and hold EN LOW so the chip stays quiet. Power the right input from a bench supply with a safe **current limit** set for the idle board, and check each voltage rail. If voltage stays pinned low at the limit, turn off right away and hunt for a short or overload. Unplug the bench supply before testing USB, and always double-check battery polarity before plugging the cell in last." },
        { p: "One more pro habit: ask someone with experience to review your charging circuit before you order it. Even top engineers always get a second pair of eyes — especially on a battery-powered gadget for kids." },
      ],
      predict: [
        { ask: "You power a new board from a supply limited to 100 mA. It shows 0.4 V instead of 5 V, at exactly 100 mA. What does that mean?", options: ["The supply is broken", "The supply is limiting current", "It is safe to increase the limit"], answer: 1, why: "Your current limit just saved your board! While charging capacitors can cause a brief blip, staying pinned at 100 mA and 0.4 V screams “short circuit or heavy overload.” Shut power off and check before turning anything up.",
          show: { label: "One example with a 46 Ω series resistor", make: () => board(4, 4, [part("battery", "0,2 0,1", 5, { name: "5 V" }), wires("0,1 0,0"), part("resistor", "0,0 1,0", 46, { id: "Limit" }), wires("1,0 3,0 3,1"), part("resistor", "3,1 3,2", 4, { id: "Short" }), wires("3,2 3,3 0,3 0,2")], { gnd: [0, 3], rating: 2 }), readouts: s => [{ label: "Board gets", value: fmt.volts(s.volts.get("3,1") ?? 0) }, { label: "Current", value: fmt.amps(s.amps.get("BT1")!) }] } },
        { ask: "DRC shows no errors. Is the board guaranteed to work?", options: ["Yes", "No, it only checked the rules it knows"], answer: 1, why: "DRC is a building inspector, not a mind reader — it checks that the factory can build your copper, not that you picked the right sensor voltage or kept the antenna clear. Automatic checks catch small slips; human reviews catch bad ideas.", figure: "antenna" },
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
        solution: { w: 0.5, g: 0.2, h: 0.3 }, after: "Giving yourself extra room means almost any PCB factory can build your board cleanly. Save super-tight limits for boards that truly need them." },
      debug: {
        title: "First power-up", goal: "Here a 33 Ω resistor limits a short on a 3.3 V supply to 100 mA. The board reads **almost nothing** instead of about 3.25 V. Somewhere there's a **solder bridge**. Find it with the voltmeter and remove it.",
        start: bench(true), kit: [{ type: "wire" }], meter: { red: [3, 0], black: [0, 3] },
        checks: [
          { label: "The board gets 3.2 to 3.4 V", test: (c: Ctx) => between(c.across("Board"), 3.2, 3.4), now: (c: Ctx) => sayNum(c.across("Board"), fmt.volts) },
          { label: "The supply gives less than 50 mA", test: (c: Ctx) => c.amps("BT1") > 0.001 && c.amps("BT1") < 0.05, now: (c: Ctx) => sayNum(c.amps("BT1"), fmt.amps) },
        ],
        hints: ["The rail and ground are at almost the same voltage. Which piece of wire joins the two?", "The middle column runs down to ground. Remove the horizontal wire from there to the top of the capacitor."],
        solution: bench(false), after: "Look, measure, think, fix one thing, measure again. You just practised real-world first-time board testing — and went all the way from a battery and a lamp to designing your own PCB. Huge congratulations!" },
      recap: ["Run ERC, run DRC, then check your Gerbers with your own eyes.", "Print a 1:1 paper copy to check real part fit before ordering.", "First power-up: check for shorts first, leave the battery out, and use a current-limited supply."],
      book: [{ section: "7.1", title: "Safety" }, { section: "7.5", title: "The Electronics Laboratory" }],
    },
  ],
};
