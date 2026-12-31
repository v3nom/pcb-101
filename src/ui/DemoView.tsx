import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { board, key, withParts, withPins } from "../engine/board";
import { NOTHING, type Meter, type PinState } from "../engine/engine";
import type { Demo } from "../lessons/types";
import { BoardView } from "./BoardView";
import * as fmt from "./format";
import { useSolution } from "./live";
import { Plot, Scope } from "./Plot";

export function Range({ id, label, min, max, step, value, show, onInput }: { id: string; label: string; min: number; max: number; step: number; value: number; show: string; onInput(v: number): void }) {
  return (
    <label class="range" for={id}><span>{label}</span><output for={id}>{show}</output>
      <input id={id} type="range" min={min} max={max} step={step} value={value} style={{ "--at": `${((value - min) / (max - min)) * 100}%` }} onInput={e => onInput(Number(e.currentTarget.value))} />
    </label>
  );
}

export function MeterBar({ value, probe, onProbe }: { value: number | null; probe: "red" | "black"; onProbe(p: "red" | "black"): void }) {
  return (
    <div class="meter">
      <output aria-live="polite">{fmt.volts(value ?? 0)}</output>
      <div role="group" aria-label="Probe to move when you tap a pad">
        {(["red", "black"] as const).map(p => <button key={p} type="button" class={p} aria-pressed={probe === p} onClick={() => onProbe(p)}>{p === "red" ? "Red" : "Black"}</button>)}
      </div>
      <small>Drag a probe, or tap a pad to move the selected one.</small>
    </div>
  );
}

function Profile({ points }: { points: { label: string; v: number }[] }) {
  const max = Math.max(1, ...points.map(p => p.v)), W = 340, H = 120, step = (W - 20) / (points.length - 1);
  const x = (i: number) => 10 + i * step, y = (v: number) => 88 - (v / max) * 66;
  return (
    <figure class="profile">
      <figcaption>Voltage as height, once around the loop</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={points.map(p => `${p.label} ${fmt.volts(p.v)}`).join(", ")}>
        <path d={`M${x(0)} 88 ${points.map((p, i) => `L${x(i)} ${y(p.v)}`).join(" ")} L${x(points.length - 1)} 88Z`} fill="#ffe58a" />
        <path d={`M${points.map((p, i) => `${x(i)} ${y(p.v)}`).join("L")}`} fill="none" stroke="#ff5d4d" stroke-width="4" stroke-linejoin="round" stroke-linecap="round" />
        {points.slice(1).map((p, i) => <text key={i} x={x(i) + step / 2} y="108" text-anchor="middle">{p.label}</text>)}
        {points.map((p, i) => (p.v < 0.01 || p.v === points[i - 1]?.v ? null : <text key={"v" + i} x={x(i)} y={y(p.v) - 8} text-anchor="end" class="strong">{fmt.cell(p.v)}</text>))}
      </svg>
    </figure>
  );
}

/** The pin's reading over the last few seconds. A floating pin wanders. */
function Trace({ pin, state }: { pin: string; state: PinState }) {
  const [hist, setHist] = useState<number[]>(() => Array(48).fill(1));
  const now = useRef(state);
  now.current = state;
  useEffect(() => {
    const t = setInterval(() => setHist(h => {
      const s = now.current;
      return [...h.slice(1), s === "HIGH" ? 1 : s === "LOW" ? 0 : Math.random() < 0.35 ? 1 - Math.round(h[h.length - 1]) : h[h.length - 1]];
    }), 120);
    return () => clearInterval(t);
  }, []);
  const W = 340, dx = (W - 60) / hist.length, y = (v: number) => (v ? 16 : 54);
  let d = `M52 ${y(hist[0])}`;
  hist.forEach((v, i) => { d += `V${y(v)}H${52 + (i + 1) * dx}`; });
  return (
    <figure class="profile">
      <figcaption>What the ESP32 reads on {pin}: <b>{state === "floating" ? "random" : state}</b></figcaption>
      <svg viewBox={`0 0 ${W} 68`} role="img" aria-label={`${pin} reads ${state}`}>
        <text x="0" y="21">HIGH</text><text x="0" y="59">LOW</text>
        <path d={d} fill="none" stroke={state === "floating" ? "#ff5d4d" : "#3d8bfd"} stroke-width="4" stroke-linejoin="round" />
      </svg>
    </figure>
  );
}

let serial = 0;
const EMPTY = board(2, 2, []);
export function DemoView({ demo, symbols, frozen, vals: outer, onVals }: { demo: Demo; symbols: boolean; frozen?: boolean; vals?: Record<string, number>; onVals?(v: Record<string, number>): void }) {
  const [id] = useState(() => `demo${++serial}`);
  const [inner, setInner] = useState<Record<string, number>>(() => Object.fromEntries((demo.controls ?? []).map(c => [c.id, c.start])));
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  const vals = outer ?? inner;
  const setVals = (k: string, x: number) => {
    if (demo.resetOnChoice) setClosed({});
    (onVals ?? setInner)({ ...vals, [k]: x });
  };
  const [levels, setLevels] = useState<Record<string, number>>({});
  const [meter, setMeter] = useState<Meter | null>(demo.meter ?? null);
  const [probe, setProbe] = useState<"red" | "black">("red");
  const [paused, setPaused] = useState(false);
  const b = useMemo(() => demo.make ? withPins(withParts(demo.make(vals), Object.fromEntries(Object.entries(closed).map(([k, v]) => [k, { closed: v }]))), levels) : EMPTY, [demo, vals, closed, levels]);
  const { sol, trace, restart } = useSolution(b, frozen ? null : meter, demo.scope, paused);
  if (frozen) return <div class="demo frozen"><div class="demo-board"><BoardView board={b} sol={NOTHING} symbols={symbols} label={demo.label} frozen /></div></div>;
  const reads = demo.readouts?.(sol, b, vals), bars = demo.bars?.(sol, b, vals);
  return (
    <div class={`demo${demo.make ? "" : " solo"}`}>
      {demo.make && <div class="demo-board">
        <BoardView board={b} sol={sol} symbols={symbols} label={demo.label} meter={meter} onMeter={meter ? setMeter : undefined} probe={probe}
          onToggle={(k, v) => setClosed(c => ({ ...c, [k]: v }))} onPin={(k, v) => setLevels(l => ({ ...l, [k]: v }))} />
      </div>}
      <div class="demo-side">
        <h3>{demo.label}</h3>
        {demo.tip && <p class="tip">{demo.tip}</p>}
        {meter && <MeterBar value={sol.meter} probe={probe} onProbe={setProbe} />}
        {demo.controls?.map(c => c.kind === "slider" ? (
          <Range key={c.id} id={`${id}-${c.id}`} label={c.label} min={c.min} max={c.max} step={c.step} value={vals[c.id]} show={c.show(vals[c.id])} onInput={v => setVals(c.id, v)} />
        ) : (
          <div key={c.id} class="choice" role="group" aria-label={c.label}><span>{c.label}</span>
            <div>{c.options.map((o, i) => <button key={o} type="button" aria-pressed={vals[c.id] === i} onClick={() => setVals(c.id, i)}>{o}</button>)}</div>
          </div>
        ))}
        {demo.plot && <Plot d={demo.plot(vals)} />}
        {bars && <div class="bars">{bars.map(x => (
          <div key={x.label}><span>{x.label}</span><b>{x.show}</b><i><u class={x.tone} style={{ width: `${Math.max(0, Math.min(100, (x.value / x.max) * 100))}%` }} /></i></div>
        ))}</div>}
        {reads && <dl class="reads">{reads.map(r => <div key={r.label}><dt>{r.label}</dt><dd>{r.value}</dd></div>)}</dl>}
        {demo.scope && <Scope spec={demo.scope} trace={trace} speed={b.time?.speed ?? 1} paused={paused} onPause={() => setPaused(p => !p)} onRestart={() => { setPaused(false); restart(); }} />}
        {demo.profile && <Profile points={demo.profile.map(p => ({ label: p.label, v: sol.volts.get(key(p.at)) ?? 0 }))} />}
        {demo.trace && <Trace pin={demo.trace} state={sol.pins.get(demo.trace)?.state ?? "floating"} />}
      </div>
    </div>
  );
}
