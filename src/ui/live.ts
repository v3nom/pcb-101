import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { key, moves, type Board, type Pt } from "../engine/board";
import { Live, solve, type Meter, type Solution } from "../engine/engine";

export interface ScopeSpec { pads: { at: Pt; label: string }[]; seconds: number; volts: number }
export interface Trace { t: number; rows: number[][] }

/** A board where nothing changes still has voltages to show: flat lines. */
export const flatTrace = (sol: Solution, scope: ScopeSpec): Trace => {
  const row = scope.pads.map(p => (sol.short ? 0 : sol.volts.get(key(p.at)) ?? 0));
  return { t: scope.seconds, rows: [[0, ...row], [scope.seconds, ...row]] };
};

/** The board's readings: solved once if it's still, or stepped every frame if it moves. */
export function useSolution(b: Board, meter: Meter | null, scope?: ScopeSpec, paused = false): { sol: Solution; trace: Trace; restart(): void } {
  const alive = moves(b);
  const still = useMemo(() => (alive ? null : solve(b, meter)), [b, meter, alive]);
  const live = useRef<Live | null>(null), trace = useRef<Trace>({ t: 0, rows: [] });
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const [, draw] = useState(0);
  if (alive) {
    if (!live.current) live.current = new Live(b, meter);
    else if (live.current.board !== b) {
      live.current.change(b, meter);
      if (live.current.t === 0) trace.current = { t: 0, rows: [] };
    }
  } else live.current = null;
  const at = useRef(meter);
  if (live.current && at.current !== meter) live.current.change(b, meter);
  at.current = meter;

  const restart = () => {
    if (!live.current) return;
    live.current.restart();
    trace.current = { t: 0, rows: [] };
    draw(n => n + 1);
  };

  useEffect(() => {
    if (!alive) return;
    let raf = 0, last = performance.now(), odd = false;
    const gap = scope ? scope.seconds / 240 : 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      odd = !odd;
      if (odd || document.hidden || pausedRef.current) { last = now; return; }
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const l = live.current, tr = trace.current;
      if (!l) return;
      l.advance(dt, scope && ((t, v) => {
        if (t < tr.t) tr.rows = [];
        if (t - tr.t < gap && t >= tr.t) return;
        tr.t = t;
        tr.rows.push([t, ...scope.pads.map(p => v(p.at))]);
        if (tr.rows.length > 242) tr.rows.shift();
      }));
      draw(n => n + 1);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [alive]);
  const flat = useMemo(() => (still && scope ? flatTrace(still, scope) : null), [still, scope]);
  return { sol: still ?? live.current!.last, trace: flat ?? trace.current, restart };
}
