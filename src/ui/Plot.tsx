import { useState } from "preact/hooks";
import type { Trace, ScopeSpec } from "./live";
import * as fmt from "./format";

export type Tone = "blue" | "coral" | "yellow" | "mint" | "grey";
export const TONES: Record<Tone, string> = { blue: "#3d8bfd", coral: "#ff5d4d", yellow: "#e8a90c", mint: "#1f9d6b", grey: "#9a96b0" };
export interface PlotData {
  title: string;
  /** Top-down path with equal scales. Final heading in degrees clockwise from up. */
  heading?: number;
  x: { min?: number; max: number; label: string; ticks?: [number, string][] };
  y: { min?: number; max: number; ticks: [number, string][] };
  lines: { label: string; tone: Tone; pts: [number, number][]; dash?: boolean }[];
  bands?: { from: number; to: number; label: string; tone: Tone }[];
}
const W = 340, L = 50, T = 12, B = 26;

export function Plot({ d, h = 170 }: { d: PlotData; h?: number }) {
  const left = d.x.min ?? 0, bottom = d.y.min ?? 0, width = W - L - 8;
  if (d.heading !== undefined) h = T + B + width * (d.y.max - bottom) / (d.x.max - left);
  const x = (v: number) => L + (v - left) / (d.x.max - left) * width;
  const y = (v: number) => T + (1 - (v - bottom) / (d.y.max - bottom)) * (h - T - B);
  const arrow = ([a, b]: [number, number], angle: number, colour: string, length: number) =>
    <path transform={`translate(${x(a)} ${y(b)}) rotate(${angle})`} d={`M0 0V-${length}m-5 6l5 -6 5 6`}
      stroke={colour} stroke-width="3" stroke-linecap="round" fill="none" />;
  return (
    <figure class="profile plot">
      <figcaption>{d.title}</figcaption>
      <svg viewBox={`0 0 ${W} ${h}`} role="img" aria-label={`${d.title}: ${d.lines.map(l => l.label).join(", ")}`}>
        {d.bands?.map(b => <g key={b.label}><rect x={L} width={W - L - 8} y={y(b.to)} height={y(b.from) - y(b.to)} fill={TONES[b.tone]} opacity=".16" /><text x={W - 12} y={(y(b.to) + y(b.from)) / 2 + 4} text-anchor="end">{b.label}</text></g>)}
        {d.y.ticks.map(([v, s]) => <g key={s}><path d={`M${L} ${y(v)}H${W - 8}`} stroke="#dfe7ee" stroke-width="1.5" /><text x={L - 6} y={y(v) + 4} text-anchor="end">{s}</text></g>)}
        {d.x.ticks?.map(([v, s]) => <text key={s} x={x(v)} y={h - 8} text-anchor={v >= d.x.max * 0.97 ? "end" : "middle"}>{s}</text>)}
        {d.lines.map(l => <path key={l.label} d={"M" + l.pts.map(p => `${x(p[0]).toFixed(1)} ${y(Math.min(d.y.max * 1.02, p[1])).toFixed(1)}`).join("L")} fill="none" stroke={TONES[l.tone]} stroke-width="3.5" stroke-linejoin="round" stroke-dasharray={l.dash ? "3 7" : undefined} stroke-linecap="round" />)}
        {d.heading !== undefined && <>
          {arrow(d.lines[0].pts[0], 0, TONES.blue, 24)}
          {arrow(d.lines[0].pts.at(-1)!, d.heading, "#ce5600", 15)}
        </>}
      </svg>
      <div class="key">{d.lines.map(l => <span key={l.label}><i style={{ background: TONES[l.tone] }} />{l.label}</span>)}{d.x.label && <em>{d.x.label}</em>}</div>
    </figure>
  );
}

const PENS: Tone[] = ["coral", "blue", "yellow"];
/** The last moments of a running circuit. */
export function Scope({ spec, trace, speed, paused, onPause, onRestart }: { spec: ScopeSpec; trace: Trace; speed: number; paused?: boolean; onPause?(): void; onRestart?(): void }) {
  const [cursor, setCursor] = useState<number | null>(null);
  const h = 120, t1 = trace.rows.length ? trace.rows[trace.rows.length - 1][0] : 0, t0 = Math.max(0, t1 - spec.seconds);
  const x = (t: number) => L + ((t - t0) / spec.seconds) * (W - L - 8), y = (v: number) => T + (1 - Math.max(-0.02, Math.min(1.05, v / spec.volts))) * (h - T - 10);
  const probe = (e: PointerEvent) => {
    if (!trace.rows.length) return;
    const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
    const sx = ((e.clientX - r.left) / r.width) * W;
    const t = t0 + Math.max(0, Math.min(1, (sx - L) / (W - L - 8))) * spec.seconds;
    let best = 0, d = Infinity;
    for (let i = 0; i < trace.rows.length; i++) { const k = Math.abs(trace.rows[i][0] - t); if (k < d) { d = k; best = i; } }
    setCursor(best);
  };
  const row = cursor !== null && trace.rows[cursor] ? trace.rows[cursor] : null;
  return (
    <figure class="profile plot">
      <figcaption class="scope-head">
        <span>Voltage over the last {fmt.seconds(spec.seconds)}</span>
        {(onPause || onRestart) && <span class="scope-btns">
          {onPause && <button type="button" class="mini-btn" aria-pressed={!!paused} onClick={onPause}>{paused ? "Resume" : "Pause"}</button>}
          {onRestart && <button type="button" class="mini-btn" onClick={onRestart}>Replay</button>}
        </span>}
      </figcaption>
      <svg viewBox={`0 0 ${W} ${h}`} role="img" aria-label="Voltage over time" onPointerMove={probe} onPointerDown={probe} onPointerLeave={() => setCursor(null)}>
        {[0, spec.volts].map(v => <g key={v}><path d={`M${L} ${y(v)}H${W - 8}`} stroke="#dfe7ee" stroke-width="1.5" /><text x={L - 6} y={y(v) + 4} text-anchor="end">{fmt.cell(v)}</text></g>)}
        {spec.pads.map((p, i) => trace.rows.length > 1 && <path key={p.label} d={"M" + trace.rows.map(r => `${x(r[0]).toFixed(1)} ${y(r[i + 1]).toFixed(1)}`).join("L")} fill="none" stroke={TONES[PENS[i]]} stroke-width="3" stroke-linejoin="round" />)}
        {row && <g>
          <path d={`M${x(row[0]).toFixed(1)} ${T}V${h - 10}`} stroke="#2b2650" stroke-width="1.5" stroke-dasharray="3 3" />
          {spec.pads.map((p, i) => <circle key={p.label} cx={x(row[0])} cy={y(row[i + 1])} r="4" fill={TONES[PENS[i]]} stroke="#fff" stroke-width="1.5" />)}
        </g>}
      </svg>
      <div class="key">
        {spec.pads.map((p, i) => <span key={p.label}><i style={{ background: TONES[PENS[i]] }} />{p.label}{row ? `: ${fmt.volts(row[i + 1])}` : ""}</span>)}
        {row ? <em>at {fmt.seconds(row[0])}</em> : speed < 1 && <em>Shown {Math.round(1 / speed)}× slower than life</em>}
      </div>
    </figure>
  );
}
