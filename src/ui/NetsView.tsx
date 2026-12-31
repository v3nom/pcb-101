import { useMemo, useState } from "preact/hooks";
import { NONE, NetCtx, pinsOf, reviewNets, type NetPart, type NetsExercise, type Wiring } from "../nets";
import * as store from "../store";
import { Icon, ICONS } from "./bits";
import { ExShell } from "./ExShell";
import * as fmt from "./format";

const INKS = ["#ffd7a8", "#bfe3ff", "#c9f0dc", "#e3d9ff", "#ffd0dc", "#fff0a8", "#c8eef2", "#f1d6c4", "#dfe8b8", "#d8dcf4"];
const FIXED: Record<string, string> = { "3V3": "#ffb8ad", "5V": "#ff9f8f", GND: "#cfccdc", BAT: "#ffd36b", VSYS: "#ffc48a" };
const value = (p: NetPart, v: number) => (p.look === "capacitor" ? fmt.farads(v) : fmt.ohms(v));

export function NetsView({ ex, id, onSolved }: { ex: NetsExercise; id: string; onSolved(): void }) {
  const [w, setW] = useState<Wiring>(() => {
    const d = store.get().drafts[id] as unknown as Wiring | undefined;
    if (!d?.nets || !d.values) return ex.start;
    const valid = new Set(ex.parts.flatMap(p => pinsOf(p).map(n => p.id + "." + n)));
    if (Object.keys(d.nets).some(pin => !valid.has(pin))) return ex.start;
    const nets = { ...d.nets };
    for (const pin of ex.fixed ?? []) nets[pin] = ex.start.nets[pin];
    return { ...d, nets };
  });
  const [past, setPast] = useState<Wiring[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [found, setFound] = useState<ReturnType<typeof reviewNets> | null>(null);
  const ctx = useMemo(() => new NetCtx(ex, w), [w]);
  const passed = ex.checks.map(c => c.test(ctx));
  const actual = ex.checks.map(c => c.now?.(ctx));
  if (passed.every(Boolean) && !store.get().solved[id]) queueMicrotask(onSolved);

  const save = (n: Wiring) => { setW(n); store.set(s => ({ drafts: { ...s.drafts, [id]: n as never } })); };
  const change = (n: Wiring) => { setPast(h => [...h.slice(-40), w]); setFound(null); save(n); };
  const signals = [...new Set([...ex.nets, ...Object.values(ex.start.nets)])].filter(n => !FIXED[n]);
  const tone = (net?: string) => !net ? "#fff" : net === NONE ? "#fff" : FIXED[net] ?? INKS[Math.max(0, signals.indexOf(net)) % INKS.length];
  const fixed = (k: string) => !!ex.fixed?.includes(k);
  const mates = sel && ctx.net(sel) ? ctx.pinsOn(ctx.net(sel)!).filter(k => k !== sel) : [];
  const say = (k: string) => { const [pid, pin] = k.split("."), p = ex.parts.find(p => p.id === pid)!; return p.look === "chip" ? `${p.name} ${pin}` : pinsOf(p).length === 2 ? p.id : `${p.id} ${pin}`; };

  const flag = (p: NetPart, pin: string) => {
    const k = `${p.id}.${pin}`, net = w.nets[k];
    return (
      <button key={k} type="button" class={`flag${sel === k ? " on" : ""}${mates.includes(k) ? " mate" : ""}${found?.pins.includes(k) ? " bad" : ""}`} style={{ background: tone(net) }}
        disabled={fixed(k)} aria-label={`${say(k)}: ${net ?? "not set"}`} onClick={() => { setSel(sel === k ? null : k); setFound(null); }}>{net === NONE ? "✕" : net ? net.split("_").map((t, i) => <span key={i}>{i ? "_" : ""}{t}</span>) : "…"}</button>
    );
  };
  const card = (p: NetPart) => {
    const v = ctx.value(p.id), at = p.values?.indexOf(v) ?? -1;
    return (
      <div key={p.id} class={`net-part ${p.look === "chip" ? "chip" : "small"}${p.right ? "" : " half"}`}>
        {p.look === "chip" ? <>
          <div class="pins">{p.left.map(n => <div key={n}>{flag(p, n)}<b>{n}</b></div>)}</div>
          <strong>{p.name}{p.note && <small>{p.note}</small>}</strong>
          {p.right && <div class="pins right">{p.right.map(n => <div key={n}><b>{n}</b>{flag(p, n)}</div>)}</div>}
        </> : <>
          {flag(p, p.left[0])}
          <b>{p.id}<small>{p.value ? value(p, v) : p.name}</small></b>
          {pinsOf(p).slice(1).map(n => pinsOf(p).length > 2 ? <span key={n} class="leg"><small>{n}</small>{flag(p, n)}</span> : flag(p, n))}
          {p.values && p.values.length > 1 && <div class="stepper"><button type="button" aria-label={`Smaller ${p.id}`} disabled={at <= 0} onClick={() => change({ ...w, values: { ...w.values, [p.id]: p.values![at - 1] } })}><Icon d={ICONS.minus} /></button><output>{value(p, v)}</output><button type="button" aria-label={`Bigger ${p.id}`} disabled={at >= p.values.length - 1} onClick={() => change({ ...w, values: { ...w.values, [p.id]: p.values![at + 1] } })}><Icon d={ICONS.plus} /></button></div>}
        </>}
      </div>
    );
  };
  return (
    <ExShell ex={ex} passed={passed} actual={actual} onWrong={() => { setSel(null); setFound(reviewNets(ex, ctx)); }} onSolution={() => { change(ex.solution); setSel(null); }}>
      <div class="tools"><p class="tool-tip">Tap a flag, then pick a name. Pins with the same name are joined.</p><span class="gap" />
        <button type="button" class="square" disabled={!past.length} aria-label="Undo" onClick={() => { save(past[past.length - 1]); setPast(past.slice(0, -1)); setFound(null); }}><Icon d="M9 6L4 11l5 5M4 11h10a5 5 0 0 1 0 10h-3" /></button>
        <button type="button" class="square" aria-label="Start over" onClick={() => { change(ex.start); setSel(null); }}><Icon d={ICONS.reset} /></button></div>
      <div class="net-board">{ex.parts.filter(p => p.look === "chip").map(card)}<div class="net-small">{ex.parts.filter(p => p.look !== "chip").map(card)}</div></div>
      <div class={`panel nets${found ? " bad" : ""}`}>
        {found ? <p role="status">{found.say}</p> : sel ? <>
          <p><b>{say(sel)}</b>{mates.length ? <> is joined to {mates.map(say).join(", ")}</> : ctx.net(sel) ? " is alone on this name so far" : " isn't connected yet"}</p>
          <div class="net-pick">{ex.nets.map(n => <button key={n} type="button" aria-pressed={w.nets[sel] === n} style={{ background: w.nets[sel] === n ? undefined : tone(n) }} onClick={() => change({ ...w, nets: { ...w.nets, [sel]: n } })}>{n}</button>)}
            <button type="button" onClick={() => { const nets = { ...w.nets }; delete nets[sel]; change({ ...w, nets }); }}>Clear</button></div>
        </> : <p>Pick any pin to start.</p>}
      </div>
    </ExShell>
  );
}
