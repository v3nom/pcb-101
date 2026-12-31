import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  LEGS, THREE, type Board, type Part, type PartType, type Pt, edgeKey, edgesOf, key, mid, partAt, same, unkey,
} from "../engine/board";
import type { Meter, Solution } from "../engine/engine";
import { Body, Ground, L, LEAD } from "./art";
import * as fmt from "./format";

export interface Marks { parts: string[]; pads: Pt[] }
export interface Tool { type: PartType }
interface Props {
  board: Board;
  sol: Solution;
  symbols: boolean;
  label: string;
  /** Without these the board is for looking at, though switches still work. */
  edit?: {
    tool: Tool | null;
    selected: string | null;
    onPlace(edge: [Pt, Pt]): void;
    onWire(path: Pt[]): void;
    onSelect(id: string | null): void;
  };
  onToggle?(id: string, closed: boolean): void;
  meter?: Meter | null;
  onMeter?(m: Meter): void;
  probe?: "red" | "black";
  marks?: Marks | null;
  /** Flip an ESP32 output. */
  onPin?(id: string, level: number): void;
  /** Hide everything that would give the answer away. */
  frozen?: boolean;
  /** Label every connected pad with its voltage. */
  showVolts?: boolean;
  /** Optional override when a pad is tapped (e.g. picking a scope probe pad). */
  onPad?(pt: Pt): void;
}

const LEFT = 32, TOP = 34;
const pos = (p: Pt) => ({ x: LEFT + p[0] * L, y: TOP + p[1] * L });

const LOW = [61, 139, 253], MIDDLE = [155, 107, 232], HIGH = [255, 93, 77];
function tint(t: number) {
  const [a, b, f] = t < 0.5 ? [LOW, MIDDLE, t * 2] : [MIDDLE, HIGH, t * 2 - 1];
  return `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * f)).join(" ")})`;
}
const NEUTRAL = "#aeb4c6";
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Dots per second along the wire. Grows with current, but stays watchable. */
const speed = (i: number) => (Math.abs(i) < 5e-7 ? 0 : Math.sign(i) * Math.min(95, Math.max(5, 12 * Math.sqrt(Math.abs(i) * 1000))));

function text(p: Part): [string, string] {
  switch (p.type) {
    case "wire": return ["", ""];
    case "battery": return [p.name ?? fmt.cell(p.value), ""];
    case "resistor": return [fmt.ohms(p.value), p.id];
    case "pot": return [fmt.ohms(p.value), p.name ?? p.id];
    case "capacitor": return [fmt.farads(p.value), p.id];
    case "npn": return ["NPN", p.id];
    case "nmos": return ["N-MOS", p.id];
    case "pmos": return ["P-MOS", p.id];
    case "ldo": return ["", ""];
    case "coil": return [p.name ?? "Buzzer", ""];
    default: return [p.name ?? p.id, ""];
  }
}

/** Wires at the bottom, three-legged parts on top. */
const layerOf = (p: Part) => (p.type === "wire" ? 0 : THREE.includes(p.type) ? 2 : 1);

export function BoardView(props: Props) {
  const { board, sol, symbols, edit, meter } = props;
  const svg = useRef<SVGSVGElement>(null);
  const [draft, setDraft] = useState<Pt[] | null>(null);
  const [drag, setDrag] = useState<{ probe: "red" | "black"; x: number; y: number } | null>(null);
  const press = useRef<{ x: number; y: number; from: Pt | null; path: Pt[]; button?: string; moved: boolean } | null>(null);

  const W = LEFT + (board.cols - 1) * L + (board.pins?.length ? 82 : 70);
  const H = TOP + (board.rows - 1) * L + (board.gnd ? 48 : 36);

  const hue = useMemo(() => {
    const vs = [...sol.volts.values()].filter((v): v is number => v !== null);
    const lo = Math.min(...vs, 0), hi = Math.max(...vs, 0);
    return (p: Pt) => {
      const v = sol.volts.get(key(p));
      return v === null || v === undefined || hi - lo < 1e-6 ? NEUTRAL : tint((v - lo) / (hi - lo));
    };
  }, [sol]);

  // ---- Current dots ----
  useEffect(() => {
    if (calm()) return;
    let raf = 0, last = performance.now();
    const off = new Map<string, number>();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      svg.current?.querySelectorAll<SVGPathElement>("[data-amps]").forEach(el => {
        const id = el.dataset.k!, o = (off.get(id) ?? 0) - speed(Number(el.dataset.amps)) * dt;
        off.set(id, o % 14);
        el.setAttribute("stroke-dashoffset", String(o % 14));
      });
      svg.current?.querySelectorAll<SVGGElement>("[data-spin]").forEach(el => {
        const id = el.dataset.k!, i = Number(el.dataset.spin);
        const o = ((off.get(id) ?? 0) + Math.sign(i) * Math.min(700, Math.abs(i) * 4000) * dt) % 360;
        off.set(id, o);
        el.setAttribute("transform", `rotate(${o})`);
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  // ---- Touch ----
  const at = (e: PointerEvent) => {
    const m = svg.current!.getScreenCTM()!.inverse();
    return new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
  };
  const padNear = (x: number, y: number, r: number): Pt | null => {
    const p: Pt = [Math.round((x - LEFT) / L), Math.round((y - TOP) / L)];
    if (p[0] < 0 || p[1] < 0 || p[0] >= board.cols || p[1] >= board.rows) return null;
    const c = pos(p);
    return Math.hypot(c.x - x, c.y - y) <= r ? p : null;
  };
  const edgeNear = (x: number, y: number): [Pt, Pt] | null => {
    const gx = (x - LEFT) / L, gy = (y - TOP) / L;
    const rx = Math.round(gx), ry = Math.round(gy), fx = Math.floor(gx), fy = Math.floor(gy);
    const across = { d: Math.abs(gy - ry), e: [[fx, ry], [fx + 1, ry]] as [Pt, Pt] };
    const down = { d: Math.abs(gx - rx), e: [[rx, fy], [rx, fy + 1]] as [Pt, Pt] };
    const inside = (e: [Pt, Pt]) => e.every(p => p[0] >= 0 && p[1] >= 0 && p[0] < board.cols && p[1] < board.rows);
    const best = [across, down].filter(c => c.d < 0.42 && inside(c.e)).sort((a, b) => a.d - b.d)[0];
    return best?.e ?? null;
  };
  const handle = (which: "red" | "black") => {
    if (drag?.probe === which) return { x: drag.x, y: drag.y };
    const c = pos(meter![which]);
    return which === "red" ? { x: c.x - 19, y: c.y - 23 } : { x: c.x + 21, y: c.y + 23 };
  };

  const down = (e: PointerEvent) => {
    if (e.button) return;
    const { x, y } = at(e);
    if (meter && props.onMeter) for (const w of ["red", "black"] as const) {
      const h = handle(w);
      if (Math.hypot(h.x - x, h.y - y) < 22) {
        svg.current!.setPointerCapture(e.pointerId);
        setDrag({ probe: w, ...h });
        return;
      }
    }
    const edge = edgeNear(x, y);
    const p = edge && !padNear(x, y, 13) ? partAt(board, edgeKey(...edge)) : undefined;
    press.current = { x, y, from: padNear(x, y, 27), path: [], moved: false };
    if (p?.type === "button" && props.onToggle) { press.current.button = p.id; props.onToggle(p.id, true); }
    if (edit || p?.type === "button") svg.current!.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    if (drag) { const { x, y } = at(e); setDrag({ ...drag, x, y }); return; }
    const s = press.current;
    if (!s) return;
    const { x, y } = at(e);
    if (Math.hypot(x - s.x, y - s.y) > 12) s.moved = true;
    if (!edit || !s.from || s.button || !s.moved) return;
    if (!s.path.length) s.path = [s.from];
    const n = padNear(x, y, 32), end = s.path[s.path.length - 1];
    if (!n || same(n, end)) return;
    if (s.path.length > 1 && same(n, s.path[s.path.length - 2])) s.path.pop();
    else {
      if (Math.abs(n[0] - end[0]) + Math.abs(n[1] - end[1]) !== 1) return;
      const there = partAt(board, edgeKey(n, end));
      if (there && there.type !== "wire") return;
      s.path.push(n);
    }
    setDraft([...s.path]);
  };
  const up = (e: PointerEvent) => {
    if (drag) {
      const { x, y } = at(e);
      // The handle hangs off the tip, so look near where the tip would be.
      const dx = drag.probe === "red" ? 19 : -21, dy = drag.probe === "red" ? 23 : -23;
      const p = padNear(x + dx, y + dy, 40) ?? padNear(x, y, 40);
      if (p) props.onMeter!({ ...meter!, [drag.probe]: p });
      setDrag(null);
      return;
    }
    const s = press.current;
    press.current = null;
    setDraft(null);
    if (!s) return;
    if (s.button) { props.onToggle!(s.button, false); if (edit && !s.moved) edit.onSelect(s.button); return; }
    if (s.path.length > 1) { edit!.onWire(s.path); return; }
    if (s.moved) return;
    const pad = padNear(s.x, s.y, 15);
    if (props.onPad && pad) { props.onPad(pad); return; }
    if (meter && props.onMeter && pad) { props.onMeter({ ...meter, [props.probe ?? "red"]: pad }); return; }
    if (props.onPin) for (const pin of board.pins ?? []) {
      const c = pos(pin.at);
      if (pin.kind === "output" && !pin.fixed && s.x > c.x - 80 && s.x < c.x - 9 && Math.abs(s.y - c.y) < 24) { props.onPin(pin.id, pin.level ? 0 : 1); return; }
    }
    const edge = edgeNear(s.x, s.y);
    if (!edge) { edit?.onSelect(null); return; }
    const p = partAt(board, edgeKey(...edge));
    if (p?.type === "switch" && !edit?.tool) props.onToggle?.(p.id, !p.closed);
    if (!edit) return;
    if (!p || (edit.tool?.type === "wire" && p.type === "wire")) edit.onPlace(edge); else edit.onSelect(p.id);
  };
  const cancel = () => {
    if (press.current?.button) props.onToggle!(press.current.button, false);
    press.current = null; setDraft(null); setDrag(null);
  };

  // ---- Drawing ----
  const place = (a: Pt, b: Pt) => {
    const c = pos(a);
    return `translate(${c.x} ${c.y}) rotate(${(Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI})`;
  };
  const rating = board.rating ?? 0.25;
  const isHot = (p: Part) => (p.type === "resistor" && (sol.watts.get(p.id) ?? 0) > rating * 1.0001) || (p.type === "ldo" && (sol.watts.get(p.id) ?? 0) > 0.5);
  const marked = new Set(props.marks?.parts ?? []);
  const shorted = new Set(sol.shortPath);
  const free: [Pt, Pt][] = [];
  if (edit?.tool) {
    const used = new Set(board.parts.flatMap(edgesOf));
    for (let x = 0; x < board.cols; x++) for (let y = 0; y < board.rows; y++)
      for (const n of [[x + 1, y], [x, y + 1]] as Pt[])
        if (n[0] < board.cols && n[1] < board.rows && !used.has(edgeKey([x, y], n))) free.push([[x, y], n]);
  }
  const lineOf = (a: Pt, b: Pt) => { const p = pos(a), q = pos(b); return `M${p.x} ${p.y}L${q.x} ${q.y}`; };

  return (
    <svg ref={svg} viewBox={`0 0 ${W} ${H}`} class={`board${edit ? " editable" : ""}`} role="group" aria-label={props.label}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel}>
      <rect x="1.5" y="1.5" width={W - 3} height={H - 3} rx="20" fill="#dcf5ea" stroke="#b4e3cf" stroke-width="3" />

      {free.map(([a, b]) => <path key={edgeKey(a, b)} d={lineOf(a, b)} class="slot" />)}

      {[...Array(board.cols * board.rows)].map((_, i) => {
        const c = pos([i % board.cols, Math.floor(i / board.cols)]);
        return <circle key={i} cx={c.x} cy={c.y} r="6" fill="#fff" stroke="#e6b642" stroke-width="4" />;
      })}

      {[...board.parts].sort((p, q) => layerOf(p) - layerOf(q)).map(p => {
        const three = THREE.includes(p.type), n = three ? 2 * L : L, lead = LEAD[p.type], m = mid(p);
        const on = edit?.selected === p.id, bad = marked.has(p.id) || shorted.has(p.id);
        const i = sol.amps.get(p.id) ?? 0;
        const open = (p.type === "switch" || p.type === "button") && !p.closed;
        return (
          <g key={p.id} transform={place(p.a, p.b)}>
            {(on || bad) && <rect x="-7" y="-17" width={n + 14} height="34" rx="17" fill={bad ? "#ffd0ca" : "#fff3b8"} stroke={bad ? "#ff5d4d" : "#ffcb3d"} stroke-width="2.5" />}
            {p.type === "wire" ? <path d={`M0 0H${n}`} stroke={hue(p.a)} stroke-width="9" stroke-linecap="round" />
              : p.type === "pot" ? <><path d={`M0 0H24`} stroke={hue(p.a)} stroke-width="7" /><path d={`M${n - 24} 0H${n}`} stroke={hue(p.b)} stroke-width="7" /></>
              : <><path d={`M0 0H${lead + 4}`} stroke={hue(p.a)} stroke-width="7" stroke-linecap="round" /><path d={`M${n - lead - 4} 0H${n}`} stroke={hue(p.b)} stroke-width="7" stroke-linecap="round" />{three && symbols && <circle cx={L} cy="0" r="5" fill={hue(m)} />}</>}
            {speed(i) !== 0 && !open && p.type !== "pot" && (
              <path d={`M0 0H${n}`} data-amps={i} data-k={p.id} class="flow" stroke-dasharray="0.1 13.9" />
            )}
            <Body p={p} symbol={symbols} watts={sol.watts.get(p.id) ?? 0} hot={isHot(p)} amps={i} burnt={sol.over.includes(p.id)} />
            {props.frozen && ["lamp", "led", "motor", "coil"].includes(p.type) && <circle cx={L / 2} cy="0" r="13" fill="#fff" stroke="#ffcb3d" stroke-width="3" />}
            {p.type === "pot" && <circle cx={L} cy="0" r="4" fill={hue(m)} />}
          </g>
        );
      })}

      {draft && draft.length > 1 && <path d={"M" + draft.map(p => `${pos(p).x} ${pos(p).y}`).join("L")} class="draft" />}

      {board.gnd && <><Ground {...pos(board.gnd)} /><text x={pos(board.gnd).x + 20} y={pos(board.gnd).y + 28} class="tag">GND</text></>}

      {board.pins?.map(pin => {
        const c = pos(pin.at), r = sol.pins.get(pin.id);
        const says = props.frozen ? "?" : pin.kind === "output" ? (pin.hertz && pin.level! > 0 && pin.level! < 1 ? `${Math.round(pin.level! * 100)}%` : pin.level ? "HIGH" : "LOW") : !r ? "off" : r.state === "floating" ? "floats" : pin.kind === "analog" ? fmt.volts(r.volts) : r.state === "between" ? fmt.volts(r.volts) : r.state;
        const bad = !props.frozen && pin.kind !== "output" && r?.state === "floating", drives = pin.kind === "output";
        return (
          <g key={pin.id} transform={drives ? `translate(${c.x - 83} ${c.y - 20})` : `translate(${c.x + 9} ${c.y - 20})`} class={drives && props.onPin && !pin.fixed ? "tap" : ""}>
            <path transform={drives ? "matrix(-1 0 0 1 74 0)" : undefined} d="M0 20l9 -8V8a8 8 0 0 1 8 -8H58a8 8 0 0 1 8 8V32a8 8 0 0 1 -8 8H17a8 8 0 0 1 -8 -8V28z" fill={bad ? "#fff" : drives ? "#6a4fd0" : "#2b2650"} stroke="#2b2650" stroke-width="2" stroke-dasharray={bad ? "4 3" : undefined} />
            <text x="37" y="16" class="pin" fill={bad ? "#2b2650" : "#cfe9ff"}>{pin.id}</text>
            <text x="37" y="32" class="pin strong" fill={bad ? "#b3261e" : "#fff"}>{says}</text>
          </g>
        );
      })}

      {board.parts.map(p => {
        const [one, two] = text(p);
        if (!one) return null;
        const a = pos(p.a), b = pos(p.b), x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
        const flat = p.a[1] === p.b[1], big = p.type === "pot" ? 32 : ["npn", "nmos", "pmos"].includes(p.type) ? (symbols ? 46 : 23) : ["lamp", "button", "coil", "motor"].includes(p.type) ? 28 : 19;
        return flat ? (
          <g key={p.id} class="name"><text x={x} y={p.type === "switch" ? y + big + 10 : y - big} text-anchor="middle">{one}</text>{two && <text x={x} y={y + big + 10} text-anchor="middle" class="id">{two}</text>}</g>
        ) : p.type === "pot" ? (
          <g key={p.id} class="name"><text x={x - big} y={y - 2} text-anchor="end">{one}</text><text x={x - big} y={y + 14} text-anchor="end" class="id">{two}</text></g>
        ) : (() => {
          // Names go on the right, or on the left when a part stands close by on the right.
          const col = p.a[0], rows = [Math.min(p.a[1], p.b[1]), Math.max(p.a[1], p.b[1])];
          const beside = (dx: number) => board.parts.some(q => q !== p && q.type !== "wire" && q.a[0] === col + dx && q.b[0] === col + dx && Math.min(q.a[1], q.b[1]) < rows[1] && Math.max(q.a[1], q.b[1]) > rows[0]);
          const tag = board.pins?.some(q => q.kind === "output" && q.at[0] === col && q.at[1] >= rows[0] && q.at[1] <= rows[1]);
          const left = col > 0 && beside(1) && !beside(-1) && !tag, sx = left ? x - big : x + big;
          return <g key={p.id} class="name"><text x={sx} y={two ? y - 2 : y + 5} text-anchor={left ? "end" : "start"}>{one}</text>{two && <text x={sx} y={y + 14} text-anchor={left ? "end" : "start"} class="id">{two}</text>}</g>;
        })();
      })}

      {board.parts.map(p => {
        const legs = LEGS[p.type];
        if (!legs) return null;
        const flat = p.a[1] === p.b[1], a = pos(p.a), b = pos(p.b), c = pos(mid(p)), reg = p.type === "ldo";
        // Unit vector towards the side the body leans to, after rotation.
        const lean = flat ? [0, -Math.sign(b.x - a.x)] : [Math.sign(b.y - a.y), 0];
        const at = (q: { x: number; y: number }, k: number, off: number) => ({ x: q.x + (c.x - q.x) * k + lean[0] * off, y: q.y + (c.y - q.y) * k + lean[1] * off + 5 });
        const [k, off] = reg ? [0.58, 3] : symbols ? [0.2, -14] : [0.62, 0];
        const spots = [at(a, k, off), reg ? at(c, 0, -10) : symbols ? { x: at(c, 0, -13).x, y: at(c, 0, -13).y + 13 } : at(c, 0, 0), at(b, k, off)];
        return (
          <g key={p.id} class={`legs${symbols ? " on-paper" : ""}`}>
            {spots.map((q, i) => <text key={i} x={q.x} y={q.y}>{legs[i]}</text>)}
            {reg && <text x={at(c, 0, 13).x} y={at(c, 0, 13).y} class="strong">3.3 V</text>}
          </g>
        );
      })}

      {props.frozen && board.parts.filter(p => ["lamp", "led", "motor", "coil"].includes(p.type)).map(p => {
        const c = pos(p.a), d = pos(p.b);
        return <text key={p.id} x={(c.x + d.x) / 2} y={(c.y + d.y) / 2 + 6} text-anchor="middle" class="strong" fill="#2b2650">?</text>;
      })}

      {props.marks?.pads.map(p => <circle key={key(p)} cx={pos(p).x} cy={pos(p).y} r="16" class="mark" />)}

      {props.showVolts && !props.frozen && !sol.short && [...sol.volts.entries()].map(([k, v]) => {
        if (v === null) return null;
        const p = unkey(k), c = pos(p);
        const label = Math.abs(v) < 0.005 ? "0 V" : `${v.toFixed(Math.abs(v) < 10 ? 2 : 1)} V`;
        return (
          <g key={"v" + k} class="pad-v" transform={`translate(${c.x} ${c.y - 14})`}>
            <rect x="-22" y="-11" width="44" height="17" rx="6" fill="#2b2650" opacity=".88" />
            <text x="0" y="1" text-anchor="middle" fill="#fff">{label}</text>
          </g>
        );
      })}

      {meter && (["black", "red"] as const).map(w => {
        const t = pos(meter[w]), h = handle(w);
        const c = w === "red" ? "#e2483d" : "#2b2650";
        return (
          <g key={w} class="probe">
            {drag?.probe !== w && <path d={`M${t.x} ${t.y}L${h.x} ${h.y}`} stroke={c} stroke-width="5" stroke-linecap="round" />}
            {drag?.probe !== w && <circle cx={t.x} cy={t.y} r="4" fill={c} />}
            <circle cx={h.x} cy={h.y} r="13" fill={c} stroke="#fff" stroke-width="3" />
            <text x={h.x} y={h.y + 5} text-anchor="middle" fill="#fff" class="pin strong">{w === "red" ? "+" : "−"}</text>
          </g>
        );
      })}
    </svg>
  );
}

export { unkey };
