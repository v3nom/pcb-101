import { compressToEncodedURIComponent } from "lz-string";
import { useEffect, useMemo, useState } from "preact/hooks";
import { DEFAULTS, THREE, edgeKey, edgesOf, moves, nextId, partAt, withParts, withPins, type Board, type Part, type Pt } from "../engine/board";
import { looseEnds, solve, toCircuitJS, type Meter } from "../engine/engine";
import { Ctx, type CircuitExercise, type Exercise } from "../lessons/types";
import * as store from "../store";
import { Mini } from "./art";
import { ICONS, Icon, useSaved } from "./bits";
import { ExShell } from "./ExShell";
import { useSolution } from "./live";
import { NetsView } from "./NetsView";
import { PcbView } from "./PcbView";
import { Scope } from "./Plot";
import { TuneView } from "./TuneView";
import { BoardView, type Marks, type Tool } from "./BoardView";
import { MeterBar, Range } from "./DemoView";
import * as fmt from "./format";

export const NAMES = { wire: "Wire", battery: "Cell", resistor: "Resistor", lamp: "Lamp", switch: "Switch", button: "Button", pot: "Knob",
  capacitor: "Capacitor", diode: "Diode", led: "LED", coil: "Buzzer", npn: "NPN", nmos: "N-MOSFET", pmos: "P-MOSFET", ldo: "Regulator", motor: "Motor" } as const;
const SANDBOX = "https://pfalstad.github.io/circuitjs1/mobile.html?ctz=";
const list = (a: string[]) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`);

export function dirArrow(p: Part, signed: number) {
  if (Math.abs(signed) < 5e-7) return "";
  const s = Math.sign(signed), dx = (p.b[0] - p.a[0]) * s, dy = (p.b[1] - p.a[1]) * s;
  return Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? "→ " : "← ") : (dy > 0 ? "↓ " : "↑ ");
}

function diagnose(c: Ctx): { say: string; marks: Marks } {
  const none = { parts: [], pads: [] };
  if (c.sol.short) return { say: "Short circuit. Current can get from + to − without passing through any part that slows it down. The path is marked in red.", marks: { parts: c.sol.shortPath, pads: [] } };
  const burnt = c.sol.over.map(k => c.part(k)).filter(p => p?.type === "led");
  if (burnt.length) return { say: `${list(burnt.map(p => p!.id))} gets far too much current and burns out. Something has to limit it.`, marks: { parts: burnt.map(p => p!.id), pads: [] } };
  if (c.sol.over.length) return { say: `${list(c.sol.over)} has to deliver more current than an ESP32 pin survives.`, marks: none };
  const pins = [...c.sol.pins].filter(([, p]) => p.state === "floating").map(([k]) => k);
  const loose = looseEnds(c.board);
  const flowing = c.board.parts.some(p => p.type === "battery" && c.amps(p.id) > 5e-7);
  const open = c.of("switch", "button").filter(p => !p.closed);
  if (loose.length) return { say: `${loose.length === 1 ? "One end leads" : `${loose.length} ends lead`} nowhere. Look at the red circles. Is something missing there?`, marks: { parts: [], pads: loose } };
  if (pins.length) return { say: `${list(pins)} isn't held at any voltage, so it reads at random. Something has to connect it to 3.3 V or ground.`, marks: { parts: [], pads: c.board.pins!.filter(p => pins.includes(p.id)).map(p => p.at) } };
  if (!flowing && open.length) return { say: `No current flows right now. ${list(open.map(p => p.id))} is open, so close it and look again.`, marks: { parts: open.map(p => p.id), pads: [] } };
  if (!flowing) return { say: "No current flows. There's no complete path from + back to −.", marks: none };
  const hot = c.of("resistor").filter(p => (c.sol.watts.get(p.id) ?? 0) > (c.board.rating ?? 0.25) * 1.0001);
  if (hot.length) return { say: `${list(hot.map(p => `${p.id} makes ${fmt.watts(c.sol.watts.get(p.id)!)}`))}, but can only take ${fmt.watts(c.board.rating ?? 0.25)}.`, marks: { parts: hot.map(p => p.id), pads: [] } };
  return { say: "The wiring is complete, so nothing is loose or shorted. The values or the layout don't match the goal yet. Tap a part to see its numbers.", marks: none };
}

export function ExerciseView(p: { ex: Exercise; id: string; symbols: boolean; onSolved(): void }) {
  const { ex, ...rest } = p;
  return ex.kind === "nets" ? <NetsView ex={ex} {...rest} /> : ex.kind === "pcb" ? <PcbView ex={ex} {...rest} /> : ex.kind === "tune" ? <TuneView ex={ex} {...rest} /> : <CircuitView ex={ex} {...rest} />;
}

function CircuitView({ ex, id, symbols, onSolved }: { ex: CircuitExercise; id: string; symbols: boolean; onSolved(): void }) {
  const saved = useSaved();
  const fresh = (): Board => {
    const draft = store.get().drafts[id];
    const ok = Array.isArray(draft) && ex.start.parts.filter(p => p.locked).every(p => draft.some(q => q.id === p.id && q.type === p.type && (!p.fixed || q.value === p.value)));
    return ok ? { ...ex.start, parts: draft } : ex.start;
  };
  const [b, setB] = useState<Board>(fresh);
  const [past, setPast] = useState<Part[][]>([]);
  const [tool, setTool] = useState<Tool | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [meter, setMeter] = useState<Meter | null>(null);
  const [probe, setProbe] = useState<"red" | "black">("red");
  const [levels, setLevels] = useState<Record<string, number>>({});
  const [found, setFound] = useState<ReturnType<typeof diagnose> | null>(null);
  const [paused, setPaused] = useState(false);

  const shown = useMemo(() => withPins(b, levels), [b, levels]);
  const { sol, trace, restart } = useSolution(shown, meter, ex.scope, paused);
  const ctx = useMemo(() => new Ctx(shown, solve(shown)), [shown]);
  const read = moves(shown) ? new Ctx(shown, sol) : ctx;
  const passed = useMemo(() => ex.checks.map(k => k.test(ctx)), [ctx]);
  const actual = useMemo(() => ex.checks.map((k, i) => (passed[i] ? undefined : k.now?.(ctx))), [ctx, passed]);
  const solved = passed.every(Boolean), was = !!store.get().solved[id];
  if (solved && !was) queueMicrotask(onSolved);

  const save = (parts: Part[]) => { setB(o => ({ ...o, parts })); store.set(s => ({ drafts: { ...s.drafts, [id]: parts } })); };
  const change = (parts: Part[]) => { setPast(h => [...h.slice(-40), b.parts]); setFound(null); save(parts); };
  const undo = () => { if (past.length) { save(past[past.length - 1]); setPast(past.slice(0, -1)); setSel(null); setFound(null); } };
  const reset = (to: Board) => { change(to.parts); setSel(null); setTool(null); };

  const place = ([p, q]: [Pt, Pt]) => {
    const there = partAt(b, edgeKey(p, q));
    if (there) { if (there.locked) setSel(there.id); else { change(b.parts.filter(x => x !== there)); setSel(null); } return; }
    if (!tool) { setSel(null); return; }
    const k = ex.kit.find(k => k.type === tool.type)!;
    const three = THREE.includes(tool.type);
    let [p0, q0] = [p, q];
    if (three) {
      // Three legs need two slots in a row: try the next one, then the one before.
      const taken = new Set(b.parts.flatMap(edgesOf)), inside = (x: Pt) => x[0] >= 0 && x[1] >= 0 && x[0] < b.cols && x[1] < b.rows;
      const d: Pt = [q[0] - p[0], q[1] - p[1]], after: Pt = [q[0] + d[0], q[1] + d[1]], before: Pt = [p[0] - d[0], p[1] - d[1]];
      if (inside(after) && !taken.has(edgeKey(q, after))) q0 = after;
      else if (inside(before) && !taken.has(edgeKey(before, p))) p0 = before;
      else { setNote("This part has three legs in a row, so it needs two free slots in a line."); return; }
    }
    // Cells go in with + at the top or right.
    const [a, z] = three ? [p0, q0] : tool.type === "battery" && p[1] !== q[1] ? [q, p] : [p, q];
    const values = k.values ?? [];
    const last = [...b.parts].reverse().find(x => x.type === tool.type && !x.locked);
    const part: Part = { id: nextId(b.parts, tool.type), type: tool.type, a, b: z, value: last && values.includes(last.value) ? last.value : values[Math.floor((values.length - 1) / 2)] ?? DEFAULTS[tool.type], closed: false, ...(k.name && { name: k.name }), ...(k.rated && { rated: k.rated }) };
    setNote("");
    change([...b.parts, part]);
    if (tool.type !== "wire") { setTool(null); setSel(part.id); }
  };
  const wire = (path: Pt[]) => {
    const parts = [...b.parts];
    for (let i = 1; i < path.length; i++)
      if (!partAt({ ...b, parts }, edgeKey(path[i - 1], path[i]))) parts.push({ id: nextId(parts, "wire"), type: "wire", a: path[i - 1], b: path[i], value: 0 });
    if (parts.length !== b.parts.length) change(parts);
    setSel(null);
  };
  const [note, setNote] = useState("");
  const part = b.parts.find(p => p.id === sel);
  const kit = part && ex.kit.find(k => k.type === part.type);
  const edit = (c: Partial<Part>) => change(withParts(b, { [part!.id]: c }).parts);
  const knob = ex.knob ? b.parts.find(p => p.id === ex.knob) : undefined;
  const values = kit?.values && !part!.fixed && kit.values.length > 1 ? kit.values : null;
  const shorted = sol.short;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input,textarea,select")) return;
      const k = e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && k === "z") { e.preventDefault(); undo(); return; }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (k === "w" && ex.kit.some(x => x.type === "wire")) { setTool(t => t?.type === "wire" ? null : { type: "wire" }); setSel(null); }
      else if (k === "s") store.set(s => ({ symbols: !s.symbols }));
      else if (k === "v") store.set(s => ({ volts: !s.volts }));
      else if (k === "f" && part && !part.locked && ["battery", "diode", "led", "npn", "nmos", "pmos", "ldo", "motor"].includes(part.type)) edit({ a: part.b, b: part.a });
      else if ((e.key === "Delete" || e.key === "Backspace") && part && !part.locked) { e.preventDefault(); change(b.parts.filter(p => p !== part)); setSel(null); }
      else if (e.key === " " && part?.type === "switch") { e.preventDefault(); save(withParts(b, { [part.id]: { closed: !part.closed } }).parts); }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [b, past, part, ex.kit]);

  const signedAmps = part ? (read.sol.amps.get(part.id) ?? 0) : 0;

  return (
    <ExShell ex={ex} passed={passed} actual={actual} onWrong={() => { setSel(null); setFound(diagnose(ctx)); }} onSolution={() => reset(ex.solution)}>
        <div class="tools" role="toolbar" aria-label="Parts">
          {ex.kit.map(k => (
            <button key={k.type} type="button" class="kit" aria-pressed={tool?.type === k.type} onClick={() => { setTool(tool?.type === k.type ? null : { type: k.type }); setSel(null); setFound(null); setNote(""); }}>
              <Mini type={k.type} value={k.values?.[Math.floor((k.values.length - 1) / 2)] ?? 0} symbol={symbols} /><span>{k.name ?? NAMES[k.type]}</span>
            </button>
          ))}
          <span class="gap" />
          <button type="button" class="square" onClick={undo} disabled={!past.length} aria-label="Undo" title="Undo (Ctrl+Z)"><Icon d="M9 6L4 11l5 5M4 11h10a5 5 0 0 1 0 10h-3" /></button>
          <button type="button" class="square" onClick={() => reset(ex.start)} aria-label="Start over" title="Start over"><Icon d={ICONS.reset} /></button>
        </div>
        <BoardView board={shown} sol={sol} onPin={(k, v) => { setFound(null); setLevels(l => ({ ...l, [k]: v })); }} symbols={symbols} showVolts={saved.volts} label={ex.title} marks={found?.marks} meter={meter} onMeter={setMeter} probe={probe}
          onToggle={(k, closed) => { setFound(null); save(withParts(b, { [k]: { closed } }).parts); }}
          edit={{ tool, selected: sel, onPlace: place, onWire: wire, onSelect: s => { setSel(s); setFound(null); if (s) setTool(null); } }} />
        <div class={`panel${shorted || found ? " bad" : ""}`}>
          {found ? <p role="status">{found.say}</p>
            : shorted ? <p><b>Short circuit!</b> + and − are joined with nothing in between. A real battery would get very hot here.</p>
            : part ? (
              <>
                <div class="panel-top">
                  <b>{part.type === "wire" ? "Wire" : `${NAMES[part.type]} ${part.id}`}</b>
                  <span class="figures">
                    {part.type !== "wire" && part.type !== "switch" && part.type !== "button" && <span>{fmt.volts(read.across(part.id) || 0)}</span>}
                    <span>{dirArrow(part, signedAmps)}{fmt.amps(read.amps(part.id) || 0)}{part.type === "battery" && signedAmps < -5e-4 ? " (into +)" : ""}</span>
                    {["resistor", "lamp", "ldo"].includes(part.type) && <span>{fmt.watts(read.sol.watts.get(part.id) ?? 0)}</span>}
                  </span>
                </div>
                <div class="panel-row">
                  {values && (() => { const at = values.indexOf(part.value); return (
                    <div class="stepper"><button type="button" aria-label="Smaller value" disabled={at <= 0} onClick={() => edit({ value: values[at - 1] })}><Icon d={ICONS.minus} /></button><output>{part.type === "capacitor" ? fmt.farads(part.value) : part.type === "ldo" ? `needs ${fmt.cell(part.value)} extra` : fmt.ohms(part.value)}</output><button type="button" aria-label="Bigger value" disabled={at === values.length - 1} onClick={() => edit({ value: values[at + 1] })}><Icon d={ICONS.plus} /></button></div>
                  ); })()}
                  {["battery", "diode", "led", "npn", "nmos", "pmos", "ldo", "motor"].includes(part.type) && !part.locked && <button type="button" onClick={() => edit({ a: part.b, b: part.a })} title="Flip (F)">Flip</button>}
                  {part.type === "switch" && <button type="button" onClick={() => save(withParts(b, { [part.id]: { closed: !part.closed } }).parts)}>{part.closed ? "Open" : "Close"}</button>}
                  {!part.locked ? <button type="button" onClick={() => { change(b.parts.filter(p => p !== part)); setSel(null); }} title="Remove (Del)">Remove</button> : <small>Fixed in place</small>}
                </div>
              </>
            ) : note ? <p>{note}</p> : tool ? <p>{tool.type === "wire" ? "Drag from pad to pad, or tap a dashed slot. Tap a wire to take it out." : `Tap a dashed slot to put the ${/[A-Z]{2}/.test(NAMES[tool.type]) ? NAMES[tool.type] : NAMES[tool.type].toLowerCase()} there.`}</p>
            : <p>Drag from pad to pad to draw wire. Tap a part to see its numbers.</p>}
        </div>
        {ex.scope && <Scope spec={ex.scope} trace={trace} speed={b.time?.speed ?? 1} paused={paused} onPause={() => setPaused(p => !p)} onRestart={() => { setPaused(false); restart(); }} />}
        {knob && <Range id={`knob-${id.replace(":", "-")}`} label="Turn the knob" min={0} max={1} step={0.05} value={knob.turn ?? 0.5} show={`${Math.round((knob.turn ?? 0.5) * 100)}%`} onInput={turn => save(withParts(b, { [knob.id]: { turn } }).parts)} />}
        {meter && <MeterBar value={sol.meter} probe={probe} onProbe={setProbe} />}
        <div class="bench-foot">
          <button type="button" aria-pressed={!!meter} onClick={() => setMeter(meter ? null : ex.meter ?? { red: b.parts[0].b, black: b.parts[0].a })}>{meter ? "Put meter away" : "Voltmeter"}</button>
          <button type="button" aria-pressed={symbols} onClick={() => store.set(s => ({ symbols: !s.symbols }))} title="Symbols (S)">Symbols</button>
          <button type="button" aria-pressed={saved.volts} onClick={() => store.set(s => ({ volts: !s.volts }))} title="Pad voltages (V)">Voltages</button>
          {!b.parts.some(p => p.type === "ldo") && <a href={SANDBOX + compressToEncodedURIComponent(toCircuitJS(shown))} target="_blank" rel="noopener">Open in sandbox</a>}
        </div>
    </ExShell>
  );
}
