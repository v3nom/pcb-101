import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from "lz-string";
import { board, edgeKey, edgesOf, key, nextId, part, partAt, THREE, wires, withPins, type Board, type Part, type PartType, type Pt } from "../engine/board";
import type { Meter } from "../engine/engine";
import { BoardView } from "./BoardView";
import { dirArrow, NAMES } from "./ExerciseView";
import { MeterBar } from "./DemoView";
import { Scope } from "./Plot";
import { Mini } from "./art";
import * as fmt from "./format";
import { useSolution } from "./live";
import * as store from "../store";
import { useSaved } from "./bits";

const COLS = 6, ROWS = 5;

export const KIT: { type: PartType; values?: number[]; label?: string }[] = [
  { type: "wire" },
  { type: "battery", values: [1.5, 3, 3.3, 3.7, 4.2, 5, 6, 9] },
  { type: "resistor", values: [47, 100, 220, 330, 470, 1000, 2200, 4700, 10000, 47000, 100000] },
  { type: "capacitor", values: [1e-7, 1e-6, 1e-5, 1e-4, 1e-3] },
  { type: "lamp", values: [100] },
  { type: "led" },
  { type: "diode", values: [0, 1] },
  { type: "switch" },
  { type: "button" },
  { type: "pot", values: [10000] },
  { type: "npn" },
  { type: "nmos" },
  { type: "pmos" },
  { type: "ldo", values: [0.25, 1.1] },
  { type: "coil", values: [40] },
  { type: "motor", values: [40] },
];

const FLIPPABLE: PartType[] = ["battery", "diode", "led", "npn", "nmos", "pmos", "ldo", "motor"];

const PRESETS: { id: string; name: string; tip: string; make: () => Board; scopePad?: Pt }[] = [
  {
    id: "divider", name: "Voltage divider", tip: "Tap R1 or R2 to change values, or enable Voltages.",
    make: () => board(COLS, ROWS, [
      part("battery", "0,3 0,2", 5, { name: "5 V" }), wires("0,2 0,0 2,0"), wires("0,3 0,4 3,4"),
      part("resistor", "2,0 2,1", 10000), part("resistor", "2,1 2,2", 10000), wires("2,2 2,4"),
      wires("2,1 3,1"),
    ], { gnd: [0, 4], time: { dt: 5e-4, speed: 0.1 } }),
    scopePad: [3, 1],
  },
  {
    id: "led-npn", name: "Lamp + NPN switch", tip: "Tap the button to switch the 5 V lamp with tiny base current.",
    make: () => board(COLS, ROWS, [
      part("battery", "0,3 0,2", 5, { name: "5 V" }), wires("0,2 0,0 4,0"), wires("0,3 0,4 4,4"),
      part("button", "1,0 1,1", 0), wires("1,1 1,2"), part("resistor", "1,2 2,2", 1000), wires("2,2 3,2"),
      part("lamp", "4,0 4,1", 83, { rated: 0.3 }), part("npn", "4,1 4,3", 0), wires("4,3 4,4"),
    ], { gnd: [0, 4], time: { dt: 5e-4, speed: 0.1 } }),
    scopePad: [4, 1],
  },
  {
    id: "rc", name: "RC charge & delay", tip: "Toggle the switch and watch the capacitor charge on the scope.",
    make: () => board(COLS, ROWS, [
      part("battery", "0,3 0,2", 3.3, { name: "3.3 V" }), wires("0,2 0,0 1,0"), wires("0,3 0,4 4,4"),
      part("switch", "1,0 2,0", 0, { closed: true }), part("resistor", "2,0 3,0", 1000), wires("3,0 3,1"),
      part("capacitor", "3,1 3,2", 1e-3), wires("3,2 3,4"),
      wires("3,0 4,0 4,1"), part("resistor", "4,1 4,2", 10000), wires("4,2 4,4"),
    ], { gnd: [0, 4], time: { dt: 2e-3, speed: 1, restartOnClose: "SW1" } }),
    scopePad: [3, 1],
  },
  {
    id: "empty", name: "Blank board", tip: "Pick a part below and drag between two dots to place it.",
    make: () => board(COLS, ROWS, [part("battery", "0,3 0,2", 3.3, { name: "3.3 V" })], { gnd: [0, 4], time: { dt: 5e-4, speed: 0.1 } }),
    scopePad: [0, 2],
  },
];

interface SavedBoard { parts: Part[]; gnd?: Pt; scope?: Pt; time?: Board["time"] }

/** Links made before the timing was included, or with nonsense in it, get a middling speed. */
function timing(t: unknown): Board["time"] {
  const { dt, speed, restartOnClose } = (t ?? {}) as Record<string, unknown>;
  const ok = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;
  if (!ok(dt) || !ok(speed)) return { dt: 1e-3, speed: 0.2 };
  return { dt, speed, ...(typeof restartOnClose === "string" ? { restartOnClose } : {}) };
}

export function encodeWorkbench(b: Board, scopePad: Pt | null): string {
  const payload: SavedBoard = { parts: b.parts, gnd: b.gnd, scope: scopePad ?? undefined, time: b.time };
  return compressToEncodedURIComponent(JSON.stringify(payload));
}

export function decodeWorkbench(encoded: string): { board: Board; scopePad: Pt } | null {
  try {
    const raw = decompressFromEncodedURIComponent(encoded);
    if (!raw) return null;
    const data = JSON.parse(raw) as SavedBoard;
    if (!Array.isArray(data.parts)) return null;
    const validParts = data.parts.filter(p =>
      p && typeof p.id === "string" && typeof p.type === "string" &&
      Array.isArray(p.a) && Array.isArray(p.b) && typeof p.value === "number"
    );
    const b: Board = {
      cols: COLS, rows: ROWS, parts: validParts,
      gnd: Array.isArray(data.gnd) ? data.gnd : [0, 4],
      time: timing(data.time),
    };
    return { board: b, scopePad: Array.isArray(data.scope) ? data.scope : [3, 1] };
  } catch {
    return null;
  }
}

export function WorkbenchView({ initial, onBack }: { initial?: string; onBack(): void }) {
  const saved = useSaved();
  // A link opens its own circuit. Otherwise carry on with the learner's last one.
  const boot = useMemo(() => {
    const linked = initial ? decodeWorkbench(initial) : null;
    if (linked) return { ...linked, linked: true, note: "This circuit came from a link. Your own one is still saved." };
    const own = store.get().bench ? decodeWorkbench(store.get().bench) : null;
    if (own) return { ...own, linked: false, note: null };
    return { board: PRESETS[0].make(), scopePad: PRESETS[0].scopePad ?? ([3, 1] as Pt), linked: false, note: PRESETS[0].tip };
  }, []);

  const [b, setB] = useState<Board>(boot.board);
  const [past, setPast] = useState<Part[][]>([]);
  const [tool, setTool] = useState<{ type: PartType; value?: number } | null>({ type: "wire" });
  const [sel, setSel] = useState<string | null>(null);
  const [meter, setMeter] = useState<Meter | null>(null);
  const [probe, setProbe] = useState<"red" | "black">("red");
  const [showScope, setShowScope] = useState(true);
  const [scopePad, setScopePad] = useState<Pt>(boot.scopePad);
  const [pickingScope, setPickingScope] = useState(false);
  const [paused, setPaused] = useState(false);
  const [note, setNote] = useState<string | null>(boot.note);
  const [copied, setCopied] = useState(false);

  const scopeSpec = useMemo(() => showScope ? { pads: [{ at: scopePad, label: `Pad ${scopePad[0]},${scopePad[1]}` }], seconds: 4, volts: 9 } : undefined, [showScope, scopePad]);
  const shown = useMemo(() => withPins(b, {}), [b]);
  const { sol, trace, restart } = useSolution(shown, meter, scopeSpec, paused);

  // Keep every change: a linked circuit in its link, the learner's own in this browser.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const code = encodeWorkbench(b, scopePad);
    if (!boot.linked) store.set(() => ({ bench: code }));
    else try { history.replaceState(null, "", `#workbench/${code}`); } catch { /* the browser limits how often */ }
  }, [b, scopePad]);

  const change = (parts: Part[]) => { setPast(h => [...h.slice(-40), b.parts]); setB(o => ({ ...o, parts })); };
  const undo = () => { if (past.length) { setB(o => ({ ...o, parts: past[past.length - 1] })); setPast(past.slice(0, -1)); setSel(null); } };

  const place = ([p, q]: [Pt, Pt]) => {
    const there = partAt(b, edgeKey(p, q));
    if (there) { setSel(there.id); return; }
    if (!tool) { setSel(null); return; }
    const k = KIT.find(k => k.type === tool.type)!;
    const three = THREE.includes(tool.type);
    let [p0, q0] = [p, q];
    if (three) {
      const taken = new Set(b.parts.flatMap(edgesOf)), inside = (x: Pt) => x[0] >= 0 && x[1] >= 0 && x[0] < b.cols && x[1] < b.rows;
      const d: Pt = [q[0] - p[0], q[1] - p[1]], after: Pt = [q[0] + d[0], q[1] + d[1]], before: Pt = [p[0] - d[0], p[1] - d[1]];
      if (inside(after) && !taken.has(edgeKey(q, after))) q0 = after;
      else if (inside(before) && !taken.has(edgeKey(before, p))) p0 = before;
      else { setNote("Three-leg parts need two free slots in a straight line."); return; }
    }
    if (tool.type === "battery" && (q0[1] > p0[1] || q0[0] < p0[0])) [p0, q0] = [q0, p0];
    const id = nextId(b.parts, tool.type);
    const val = tool.value ?? k.values?.[0] ?? 0;
    change([...b.parts, { id, type: tool.type, a: p0, b: q0, value: val, ...(tool.type === "pot" ? { turn: 0.5 } : {}) }]);
    setSel(tool.type === "wire" ? null : id);
    setNote(null);
  };

  const wirePath = (path: Pt[]) => {
    const used = new Set(b.parts.flatMap(edgesOf));
    const added: Part[] = [];
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], c = path[i];
      if (used.has(edgeKey(a, c))) continue;
      used.add(edgeKey(a, c));
      added.push({ id: nextId([...b.parts, ...added], "wire"), type: "wire", a, b: c, value: 0 });
    }
    if (added.length) change([...b.parts, ...added]);
  };

  const chosen = b.parts.find(p => p.id === sel);
  const kitFor = chosen ? KIT.find(k => k.type === chosen.type) : undefined;
  const edit = (fn: (p: Part) => Part) => { if (chosen) change(b.parts.map(p => (p.id === chosen.id ? fn(p) : p))); };
  const remove = () => { if (chosen) { change(b.parts.filter(p => p.id !== chosen.id)); setSel(null); } };
  const setSwitch = (id: string, closed: boolean) => setB(o => ({ ...o, parts: o.parts.map(p => (p.id === id ? { ...p, closed } : p)) }));

  const share = async () => {
    const code = encodeWorkbench(b, scopePad);
    const url = `${location.origin}${location.pathname}#workbench/${code}`;
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2200); }
    catch { setNote(`Copy this link: ${url}`); }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) return;
      const k = e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && k === "z") { e.preventDefault(); undo(); return; }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if ((k === "delete" || k === "backspace") && chosen) { e.preventDefault(); remove(); }
      else if (k === "f" && chosen && FLIPPABLE.includes(chosen.type)) { e.preventDefault(); edit(p => ({ ...p, a: p.b, b: p.a })); }
      else if (k === "w") { e.preventDefault(); setTool(t => (t?.type === "wire" ? null : { type: "wire" })); }
      else if (k === "s") { e.preventDefault(); store.set(s => ({ symbols: !s.symbols })); }
      else if (k === "v") { e.preventDefault(); store.set(s => ({ volts: !s.volts })); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const pots = b.parts.filter(p => p.type === "pot");
  const cur = chosen ? sol.amps.get(chosen.id) ?? 0 : 0;
  const va = chosen ? sol.volts.get(key(chosen.a)) : undefined;
  const vb = chosen ? sol.volts.get(key(chosen.b)) : undefined;
  const drop = va != null && vb != null ? Math.abs(va - vb) : undefined;

  return (
    <main class="tool-page">
      <div class="tool-head">
        <button class="ghost" onClick={onBack}>← Course map</button>
        <h1 class="tool-title">Free-build workbench</h1>
        <button class="btn primary" onClick={share}>{copied ? "Link copied!" : "Copy share link"}</button>
      </div>

      <p class="tool-sub">Build any circuit on a 6×5 board, inspect node voltages, watch live waveforms, and share your circuit as a link.</p>

      <div class="preset-row">
        <span class="preset-label">Starter circuits:</span>
        {PRESETS.map(p => (
          <button key={p.id} class="chip" onClick={() => { setPast(h => [...h.slice(-40), b.parts]); setB(p.make()); setSel(null); setScopePad(p.scopePad ?? [3, 1]); setNote(p.tip); restart(); }}>
            {p.name}
          </button>
        ))}
      </div>

      <div class="ex wb-card">
        <div class="actions">
          <button class={`chip ${saved.symbols ? "on" : ""}`} onClick={() => store.set(s => ({ symbols: !s.symbols }))}>Symbols</button>
          <button class={`chip ${saved.volts ? "on" : ""}`} onClick={() => store.set(s => ({ volts: !s.volts }))}>Voltages</button>
          <button class={`chip ${meter ? "on" : ""}`} onClick={() => setMeter(m => (m ? null : { red: [2, 1], black: [0, 4] }))}>Multimeter</button>
          <button class={`chip ${showScope ? "on" : ""}`} onClick={() => setShowScope(s => !s)}>Scope</button>
          {showScope && (
            <button class={`chip ${pickingScope ? "on" : ""}`} onClick={() => setPickingScope(p => !p)}>
              {pickingScope ? "Tap any pad…" : `Scope pad (${scopePad[0]},${scopePad[1]})`}
            </button>
          )}
          <button class="chip" disabled={!past.length} onClick={undo}>Undo</button>
        </div>

        <BoardView
          board={shown} sol={sol} symbols={saved.symbols} showVolts={saved.volts}
          label="Free-build 6 by 5 circuit workbench"
          edit={{ tool, selected: sel, onPlace: place, onWire: wirePath, onSelect: id => { setSel(id); setPickingScope(false); } }}
          meter={meter} probe={probe} onMeter={setMeter}
          onPad={pickingScope ? pt => { setScopePad(pt); setPickingScope(false); restart(); } : undefined}
          onToggle={setSwitch}
        />

        {meter && <MeterBar value={sol.meter} probe={probe} onProbe={setProbe} />}

        {pots.map(pot => (
          <label key={pot.id} class="ctrl">
            <span>{pot.id} knob</span>
            <input type="range" min={0} max={1} step={0.05} value={pot.turn ?? 0.5}
              onInput={e => { const turn = Number((e.target as HTMLInputElement).value); setB(o => ({ ...o, parts: o.parts.map(p => (p.id === pot.id ? { ...p, turn } : p)) })); }} />
            <strong>{Math.round((pot.turn ?? 0.5) * 100)}%</strong>
          </label>
        ))}

        {showScope && scopeSpec && (
          <Scope spec={scopeSpec} trace={trace} speed={b.time?.speed ?? 1} paused={paused} onPause={() => setPaused(p => !p)} onRestart={() => { setPaused(false); restart(); }} />
        )}

        <div class="kit" role="toolbar" aria-label="Workbench parts">
          {KIT.map(k => {
            const on = tool?.type === k.type;
            return (
              <button key={k.type} class={`tool ${on ? "on" : ""}`} onClick={() => { setTool(on ? null : { type: k.type, value: k.values?.[0] }); setSel(null); }}>
                <Mini type={k.type} symbol={saved.symbols} />
                <span>{NAMES[k.type]}</span>
              </button>
            );
          })}
        </div>

        {chosen && (
          <div class="inspect">
            <div>
              <strong>{chosen.id}</strong> · {NAMES[chosen.type]}
              {chosen.type === "resistor" && <> ({fmt.ohms(chosen.value)})</>}
              {chosen.type === "capacitor" && <> ({fmt.farads(chosen.value)})</>}
              {chosen.type === "battery" && <> ({fmt.cell(chosen.value)})</>}
              {chosen.type === "ldo" && <> (dropout {fmt.volts(chosen.value)})</>}
              {chosen.type === "diode" && <> ({chosen.value === 1 ? "Schottky" : "silicon"})</>}
              {!sol.short && (
                <span class="ins-val">
                  {drop !== undefined && <> · {fmt.volts(drop)} across</>}
                  <> · {dirArrow(chosen, cur)}{fmt.amps(cur)}</>
                  {chosen.type === "battery" && cur < -1e-4 && " (into +)"}
                  {(sol.watts.get(chosen.id) ?? 0) > 1e-4 && <> · {fmt.watts(sol.watts.get(chosen.id)!)}</>}
                </span>
              )}
            </div>
            <div class="ins-btns">
              {kitFor?.values && kitFor.values.length > 1 && (
                <div class="vals">
                  {kitFor.values.map(v => (
                    <button key={v} class={`chip ${chosen.value === v ? "on" : ""}`} onClick={() => edit(p => ({ ...p, value: v }))}>
                      {chosen.type === "resistor" ? fmt.ohms(v)
                        : chosen.type === "capacitor" ? fmt.farads(v)
                        : chosen.type === "battery" ? fmt.cell(v)
                        : chosen.type === "diode" ? (v === 1 ? "Schottky" : "Silicon")
                        : fmt.volts(v)}
                    </button>
                  ))}
                </div>
              )}
              {FLIPPABLE.includes(chosen.type) && (
                <button class="chip" onClick={() => edit(p => ({ ...p, a: p.b, b: p.a }))}>Flip</button>
              )}
              <button class="chip danger" onClick={remove}>Remove</button>
            </div>
          </div>
        )}

        {note && <p class="note">{note}</p>}
        <p class="kbd-hint">Shortcuts: <kbd>W</kbd> wire · <kbd>F</kbd> flip · <kbd>Del</kbd> remove · <kbd>S</kbd> symbols · <kbd>V</kbd> voltages · <kbd>Ctrl/⌘Z</kbd> undo</p>
      </div>
    </main>
  );
}
