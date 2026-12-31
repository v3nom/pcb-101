import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { PcbCtx, ck, rotDim, route, type Cell, type PcbExercise, type PcbState, type Track } from "../pcb";
import * as store from "../store";
import { Icon, ICONS } from "./bits";
import { ExShell } from "./ExShell";

const S = 18, FRONT = "#e4483b", BACK = "#3d7ff0";
const c = (v: number) => v * S + S / 2;

/** Shows which end of a module has to face off the board. */
function Antenna({ w, h, box, turn }: { w: number; h: number; box: { x: number; y: number; w: number; h: number }; turn: number }) {
  const n = 8, step = (w * S - 24) / n;
  const wave = Array.from({ length: n }, (_, i) => `${i % 2 ? "V8" : "V20"}h${step}`).join("");
  return (
    <g transform={`translate(${(box.x + box.w / 2) * S} ${(box.y + box.h / 2) * S}) rotate(${turn * 90}) translate(${-w * S / 2} ${-h * S / 2})`} pointer-events="none">
      <path d={`M12 8${wave}`} fill="none" stroke="#e4a11b" stroke-width="3" stroke-linejoin="round" />
      <text x={w * S / 2} y="34" text-anchor="middle" class="net">antenna</text>
    </g>
  );
}

export function PcbView({ ex, id, onSolved }: { ex: PcbExercise; id: string; onSolved(): void }) {
  const [s, setS] = useState<PcbState>(() => {
    const d = store.get().drafts[id] as unknown as PcbState | undefined;
    return d && d.at && Array.isArray(d.tracks) && Array.isArray(d.vias) && ex.parts.every(p => d.at[p.id]) ? d : ex.start;
  });
  const [past, setPast] = useState<PcbState[]>([]);
  const [layer, setLayer] = useState<0 | 1>(0);
  const [wide, setWide] = useState(false);
  const [sel, setSel] = useState<Track | null>(null);
  const [selPart, setSelPart] = useState<string | null>(null);
  const [hoverPad, setHoverPad] = useState<{ part: string; n: string; net: string } | null>(null);
  const [say, setSay] = useState<{ t: string; bad?: boolean; at?: Cell[] } | null>(null);
  const [draft, setDraft] = useState<Track | null>(null);
  const [held, setHeld] = useState<{ id: string; at: Cell } | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const press = useRef<{ x: number; y: number; net?: string; from?: Cell; via?: boolean; part?: string; off?: Cell; moved: boolean } | null>(null);

  const now: PcbState = held ? { ...s, at: { ...s.at, [held.id]: held.at } } : s;
  const ctx = useMemo(() => new PcbCtx(ex, now), [s, held]);
  const passed = ex.checks.map(k => k.test(ctx));
  const actual = ex.checks.map(k => k.now?.(ctx));
  if (!held && passed.every(Boolean) && !store.get().solved[id]) queueMicrotask(onSolved);
  const save = (n: PcbState) => { setS(n); store.set(o => ({ drafts: { ...o.drafts, [id]: n as never } })); };
  const change = (n: PcbState) => { setPast(h => [...h.slice(-40), s]); save(n); };
  const undo = () => { if (past.length) { save(past[past.length - 1]); setPast(past.slice(0, -1)); setSel(null); setSay(null); } };

  const rotatePart = (pid: string) => {
    const p = ex.parts.find(q => q.id === pid);
    if (!p || p.locked || !ex.can.move) return;
    const nextRot = ((s.rot?.[pid] ?? 0) + 1) % 4;
    const { w, h } = rotDim(p, nextRot);
    const [px, py] = s.at[pid];
    const clamped: Cell = [Math.max(0, Math.min(ex.cols - w, px)), Math.max(0, Math.min(ex.rows - h, py))];
    change({ ...s, at: { ...s.at, [pid]: clamped }, rot: { ...(s.rot ?? {}), [pid]: nextRot } });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input,textarea,select")) return;
      const k = e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && k === "z") { e.preventDefault(); undo(); return; }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (k === "r" && selPart && ex.can.move) rotatePart(selPart);
      else if (k === "l" && ex.can.back) setLayer(l => (l ? 0 : 1));
      else if (k === "w" && ex.can.wide) setWide(v => !v);
      else if ((e.key === "Delete" || e.key === "Backspace") && sel) {
        e.preventDefault();
        change({ ...s, tracks: s.tracks.filter(t => t !== sel), vias: s.vias.filter(v => !sel.path.some(q => q[0] === v.x && q[1] === v.y) || s.tracks.some(t => t !== sel && t.net === v.net && t.path.some(q => q[0] === v.x && q[1] === v.y))) });
        setSel(null);
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [s, past, sel, selPart, ex.can]);

  const at = (e: PointerEvent): [number, number] => { const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse()); return [p.x / S - 0.5, p.y / S - 0.5]; };
  const cellOf = ([x, y]: [number, number]): Cell => [Math.max(0, Math.min(ex.cols - 1, Math.round(x))), Math.max(0, Math.min(ex.rows - 1, Math.round(y)))];
  /** The nearest pad, via or track end a finger could mean. */
  const grab = (x: number, y: number): { net: string; at: Cell; layers: (0 | 1)[] } | null => {
    const c = new PcbCtx(ex, s), all: { net: string; at: Cell; layers: (0 | 1)[]; d: number }[] = [];
    const add = (net: string, px: number, py: number, layers: (0 | 1)[], bias: number) => { const d = Math.hypot(px - x, py - y) + bias; if (net && d < 1.7) all.push({ net, at: [px, py], layers, d }); };
    for (const p of c.pads()) add(p.net, p.x, p.y, [0], 0);
    for (const v of s.vias) add(v.net, v.x, v.y, [0, 1], 0);
    for (const t of s.tracks) for (const [i, p] of t.path.entries()) add(t.net, p[0], p[1], [t.layer], i === 0 || i === t.path.length - 1 ? 0.1 : 0.5);
    return all.sort((a, b) => a.d - b.d)[0] ?? null;
  };
  const isPad = (p: Cell) => ctx.pads().some(q => q.x === p[0] && q.y === p[1]);

  const down = (e: PointerEvent) => {
    if (e.button) return;
    const [x, y] = at(e);
    svg.current!.setPointerCapture(e.pointerId);
    setSay(null);
    if (ex.can.route) {
      const g = grab(x, y);
      if (g) {
        const via = !g.layers.includes(layer);
        if (via && isPad(g.at)) { setSay({ t: "Pads sit on the front. Draw a short track away from the pad first, then switch layer and carry on from its end.", bad: true }); return; }
        press.current = { x, y, net: g.net, from: g.at, via, moved: false };
        setSelPart(null);
        return;
      }
    }
    if (ex.can.move) {
      const p = [...ex.parts].reverse().find(p => { const b = ctx.box(p.id); return !p.locked && x >= b.x - 0.9 && x < b.x + b.w - 0.1 && y >= b.y - 0.9 && y < b.y + b.h - 0.1; });
      if (p) {
        setSelPart(p.id);
        setSel(null);
        press.current = { x, y, part: p.id, off: [x - s.at[p.id][0], y - s.at[p.id][1]] as Cell, moved: false };
        setHeld({ id: p.id, at: s.at[p.id] });
        return;
      }
    }
    setSelPart(null);
    press.current = { x, y, moved: false };
  };
  const move = (e: PointerEvent) => {
    const [x, y] = at(e);
    const p = press.current;
    if (!p) {
      const near = ctx.pads().map(d => ({ ...d, dist: Math.hypot(d.x - x, d.y - y) })).filter(d => d.dist < 0.85).sort((a, b) => a.dist - b.dist)[0];
      setHoverPad(near ? { part: near.part, n: near.n, net: near.net } : null);
      return;
    }
    if (Math.hypot(x - p.x, y - p.y) > 0.7) p.moved = true;
    if (p.part) {
      const b = ctx.box(p.part);
      setHeld({ id: p.part, at: [Math.max(0, Math.min(ex.cols - b.w, Math.round(x - p.off![0]))), Math.max(0, Math.min(ex.rows - b.h, Math.round(y - p.off![1])))] });
      return;
    }
    if (!p.net || !p.moved) return;
    // Snap onto a pad of the same net when close to one.
    const target = grab(x, y);
    const own = !!target && target.at[0] === p.from![0] && target.at[1] === p.from![1];
    const to = target && !own && target.net === p.net && target.layers.includes(layer) && Math.hypot(target.at[0] - x, target.at[1] - y) < 1.2 ? target.at : cellOf([x, y]);
    const path = route(ex, s, p.net, layer, p.from!, to);
    if (path) setDraft({ net: p.net, layer, wide, path });
  };
  const up = () => {
    const p = press.current;
    press.current = null;
    if (held) { if (p?.moved) change({ ...s, at: { ...s.at, [held.id]: held.at } }); setHeld(null); return; }
    const d = draft;
    setDraft(null);
    if (p?.net && d && d.path.length > 1) {
      const vias = p.via ? [...s.vias, { x: p.from![0], y: p.from![1], net: p.net }] : s.vias;
      const n = { ...s, tracks: [...s.tracks, d], vias };
      change(n);
      const end = d.path[d.path.length - 1], c = new PcbCtx(ex, n);
      const lands = c.pads().some(q => q.net === d.net && q.x === end[0] && q.y === end[1]) || s.vias.some(v => v.net === d.net && v.x === end[0] && v.y === end[1]) || s.tracks.some(t => t.net === d.net && t.layer === d.layer && t.path.some(q => q[0] === end[0] && q[1] === end[1]));
      setSel(lands ? null : d);
      return;
    }
    if (p && !p.moved) {
      const [x, y] = cellOf([p.x, p.y]);
      const t = [...s.tracks].reverse().find(t => t.path.some(q => Math.abs(q[0] - x) + Math.abs(q[1] - y) === 0)) ?? s.tracks.find(t => t.path.some(q => Math.hypot(q[0] - p.x, q[1] - p.y) < 0.9));
      setSel(t && t !== sel ? t : null);
    }
  };

  const activeNet = draft?.net ?? sel?.net ?? hoverPad?.net ?? null;
  const end = sel?.path[sel.path.length - 1], canVia = sel && end && ex.can.back !== false && (ex.can.back || ex.plane) && !isPad(end) && !s.vias.some(v => v.x === end[0] && v.y === end[1])
    && [...(ctx.copper(sel.layer ? 0 : 1).get(ck(...end)) ?? [])].every(n => n === sel.net);
  const air = useMemo(() => ctx.nets().flatMap(net => {
    const g = ctx.groups(net), out: [Cell, Cell, string][] = [];
    const left = g.slice(1); let joined = [...(g[0] ?? [])];
    while (left.length) {
      let best = { d: 1e9, i: 0, a: joined[0], b: left[0][0] };
      left.forEach((h, i) => h.forEach(b => joined.forEach(a => { const d = Math.hypot(a.x - b.x, a.y - b.y); if (d < best.d) best = { d, i, a, b }; })));
      out.push([[best.a.x, best.a.y], [best.b.x, best.b.y], net]);
      joined = [...joined, ...left.splice(best.i, 1)[0]];
    }
    return out;
  }), [ctx]);
  const line = (p: Cell[]) => "M" + p.map(q => `${c(q[0])} ${c(q[1])}`).join("L");
  const drawn = (l: 0 | 1) => [...now.tracks, ...(draft ? [draft] : [])].filter(t => t.layer === l).map((t, i) => (
    <path key={`${l}${i}`} d={line(t.path)} fill="none" stroke={t === sel || (activeNet && t.net === activeNet && t === draft) ? "#ffb020" : l ? BACK : FRONT} stroke-width={t.wide ? 11 : 5.5} stroke-linecap="round" stroke-linejoin="round" opacity={activeNet && t.net !== activeNet ? 0.35 : l !== layer && ex.can.back ? 0.5 : 0.95} />
  ));
  const wrong = () => {
    const clash = ctx.clashes(), over = ctx.overlaps(), miss = ctx.missing();
    if (clash.length) return setSay({ t: "Two different nets touch at the marked spots. On a real board that's a short circuit.", bad: true, at: clash });
    if (over.length) return setSay({ t: `${over.join(" and ")} overlap${over.length > 1 ? "" : "s something"} or hang${over.length > 1 ? "" : "s"} off the board.`, bad: true });
    if (ex.keepout && !ctx.keepoutClear()) return setSay({ t: "There's copper in the antenna area.", bad: true });
    if (ex.can.route && miss.length) return setSay({ t: `Still to join: ${miss.join(", ")}. Follow the thin dashed lines.${ex.plane && miss.includes("GND") ? " A ground pad only needs a short track and a via, because the back is all ground." : ""}`, bad: true });
    setSay({ t: "Nothing overlaps or shorts. Go through the checks above that aren't ticked yet.", bad: true });
  };
  const activePart = selPart ? ex.parts.find(p => p.id === selPart) : undefined;

  return (
    <ExShell ex={ex} passed={passed} actual={actual} onWrong={wrong} onSolution={() => { change(ex.solution); setSel(null); setSelPart(null); setSay(null); }}>
      <div class="tools">
        {ex.can.back && <button type="button" class="layer" aria-pressed={layer === 1} onClick={() => setLayer(layer ? 0 : 1)} title="Switch layer (L)"><i style={{ background: layer ? BACK : FRONT }} />{layer ? "Back" : "Front"}</button>}
        {ex.can.wide && <button type="button" class="layer" aria-pressed={wide} onClick={() => setWide(!wide)} title="Toggle track width (W)"><i style={{ background: "currentColor", height: wide ? "10px" : "4px" }} />{wide ? "Wide" : "Thin"}</button>}
        {ex.can.move && activePart && <button type="button" onClick={() => rotatePart(activePart.id)} title="Rotate 90° (R)">Rotate 90°</button>}
        {!ex.can.back && !ex.can.wide && !activePart && <p class="tool-tip">{ex.can.route ? "Drag from a pad to draw a track." : "Drag parts to place, or tap one to rotate 90°."}</p>}
        <span class="gap" />
        <button type="button" class="square" disabled={!past.length} aria-label="Undo" title="Undo (Ctrl+Z)" onClick={undo}><Icon d="M9 6L4 11l5 5M4 11h10a5 5 0 0 1 0 10h-3" /></button>
        <button type="button" class="square" aria-label="Start over" title="Start over" onClick={() => { change(ex.start); setSel(null); setSelPart(null); setSay(null); }}><Icon d={ICONS.reset} /></button>
      </div>
      <svg ref={svg} viewBox={`-4 -4 ${ex.cols * S + 8} ${ex.rows * S + 8}`} class="board editable pcb" role="group" aria-label={ex.title}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={() => setHoverPad(null)} onPointerCancel={() => { press.current = null; setDraft(null); setHeld(null); }}>
        <rect x="-2" y="-2" width={ex.cols * S + 4} height={ex.rows * S + 4} rx="10" fill={ex.plane ? "#cfe0fb" : "#dcf5ea"} stroke="#8fc7b0" stroke-width="3" />
        {[...Array(ex.cols * ex.rows)].map((_, i) => <circle key={i} cx={c(i % ex.cols)} cy={c(Math.floor(i / ex.cols))} r="1" fill="#9db9c2" />)}
        {ex.keepout && <g><rect x={ex.keepout.x * S} y={ex.keepout.y * S} width={ex.keepout.w * S} height={ex.keepout.h * S} fill="#fff" stroke="#ff5d4d" stroke-width="2" stroke-dasharray="5 5" /></g>}
        {ex.parts.map(p => { const b = ctx.box(p.id), picked = held?.id === p.id || selPart === p.id; return (
          <g key={p.id} class={ex.can.move && !p.locked ? "grab" : ""}>
            <rect x={b.x * S + 1} y={b.y * S + 1} width={b.w * S - 2} height={b.h * S - 2} rx="5" fill={p.look === "module" ? "#e8e6f0" : p.look === "usb" ? "#d5d9e2" : "#fff"} fill-opacity=".85" stroke={picked ? "#ffb020" : "#2b2650"} stroke-width={picked ? 3 : 1.6} />
            {p.antenna && <Antenna w={p.w} h={p.h} box={b} turn={ctx.rot(p.id)} />}
          </g>); })}
        {ex.keepout && <text x={(ex.keepout.x + ex.keepout.w / 2) * S} y={(ex.keepout.y + ex.keepout.h / 2) * S + 4} text-anchor="middle" fill="#b3261e">{ex.keepout.label}</text>}
        {layer ? <>{drawn(0)}{drawn(1)}</> : <>{drawn(1)}{drawn(0)}</>}
        {air.map(([a, b, net], i) => <path key={i} d={line([a, b])} stroke={activeNet === net ? "#ffb020" : "#6b6590"} stroke-width={activeNet === net ? 2.4 : 1.4} stroke-dasharray="3 4" class="air" />)}
        {ctx.pads().map(p => {
          const lit = !!activeNet && p.net === activeNet;
          return <g key={p.part + p.n}>
            {lit && <circle cx={c(p.x)} cy={c(p.y)} r="10.5" fill="none" stroke="#ffb020" stroke-width="3" />}
            <rect x={c(p.x) - 6.5} y={c(p.y) - 6.5} width="13" height="13" rx="3" fill={lit ? "#ffe066" : "#ecbb45"} stroke={lit ? "#2b2650" : "#a87b16"} stroke-width={lit ? 1.8 : 1} />
          </g>;
        })}
        {now.vias.map((v, i) => <g key={i}><circle cx={c(v.x)} cy={c(v.y)} r="7.5" fill={activeNet === v.net ? "#ffe066" : "#ecbb45"} stroke={activeNet === v.net ? "#2b2650" : "#a87b16"} /><circle cx={c(v.x)} cy={c(v.y)} r="3" fill="#2b2650" /></g>)}
        {ex.parts.map(p => { const b = ctx.box(p.id), small = b.w * b.h <= 8; return <text key={p.id} x={(b.x + b.w / 2) * S} y={small ? b.y * S - 3 : (b.y + b.h / 2) * S + 5} text-anchor="middle" class="ref">{small ? p.id : p.name}</text>; })}
        {ctx.pads().filter(p => p.net).map(p => { const b = ctx.box(p.part); if (b.w * b.h <= 8 && !ex.can.move && ex.cols > 16) return null; const l = p.x - b.x < b.w / 3, r = p.x - b.x > (2 * b.w) / 3 - 1; return b.w >= 5 ? <text key={p.part + p.n + "t"} x={c(p.x) + (l ? 10 : r ? -10 : 0)} y={c(p.y) + (l || r ? 4 : p.y - b.y < b.h / 2 ? 18 : -10)} text-anchor={l ? "start" : r ? "end" : "middle"} class="net">{p.net}</text> : null; })}
        {say?.at?.map(([x, y], i) => <circle key={i} cx={c(x)} cy={c(y)} r="13" class="mark" />)}
      </svg>
      <div class={`panel${say?.bad ? " bad" : ""}`}>
        {say ? <p role="status">{say.t}</p> : sel ? <>
          <div class="panel-top"><b>{sel.net} track</b><span class="figures"><span>{sel.layer ? "back" : "front"}</span><span>{sel.wide ? "wide" : "thin"}</span></span></div>
          <div class="panel-row">
            {canVia && <button type="button" onClick={() => { change({ ...s, vias: [...s.vias, { x: end![0], y: end![1], net: sel.net }] }); setSel(null); }}>End with a via</button>}
            {ex.can.wide && <button type="button" onClick={() => { const t = { ...sel, wide: !sel.wide }; change({ ...s, tracks: s.tracks.map(q => (q === sel ? t : q)) }); setSel(t); }}>{sel.wide ? "Make thin" : "Make wide"}</button>}
            <button type="button" onClick={() => { change({ ...s, tracks: s.tracks.filter(t => t !== sel), vias: s.vias.filter(v => !sel.path.some(q => q[0] === v.x && q[1] === v.y) || s.tracks.some(t => t !== sel && t.net === v.net && t.path.some(q => q[0] === v.x && q[1] === v.y))) }); setSel(null); }} title="Remove (Del)">Remove</button>
          </div>
        </> : activePart ? <>
          <div class="panel-top"><b>{activePart.id} — {activePart.name}</b><span class="figures"><span>{ctx.rot(activePart.id) * 90}°</span></span></div>
          <div class="panel-row">
            <button type="button" onClick={() => rotatePart(activePart.id)} title="Rotate 90° (R)">Rotate 90°</button>
            <small>Pads: {activePart.pads.map(d => `${d.n}=${d.net}`).join(", ")}</small>
          </div>
        </> : hoverPad ? <p><b>{hoverPad.part}</b> pad <b>{hoverPad.n}</b>{hoverPad.net ? <> · net <code>{hoverPad.net}</code></> : " · unconnected"}</p>
          : <p>{ex.can.route ? `Hover any pad to see its net. Drag from pad to pad along the dashed lines.${ex.can.back ? " To change side: end a track in free space, switch layer, and carry on." : ""}` : "Dashed lines show which pads belong together. Drag parts or tap one to rotate 90°."}</p>}
      </div>
    </ExShell>
  );
}
