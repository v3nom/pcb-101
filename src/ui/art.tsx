// Part drawings. Each is drawn along the x axis from (0,0) to (L,0) and rotated into place.
import type { Part, PartType } from "../engine/board";
import { LAMP_WATTS, THREE } from "../engine/board";

export const L = 72;
const INK = "#2b2650";

const BANDS = ["#1d1a26", "#8a4b2a", "#e2483d", "#f58a1f", "#ffd43b", "#3aa655", "#3d7ff0", "#8a5bd6", "#8b8b96", "#ffffff"];
export function bands(r: number): string[] {
  if (r < 10) return [];
  const e = Math.floor(Math.log10(r)) - 1;
  const d = Math.round(r / 10 ** e);
  return [BANDS[Math.floor(d / 10)], BANDS[d % 10], BANDS[e], "#c9a227"];
}

/** How bright a lamp looks, 0 to about 1.3. */
export const glow = (p: Part, w: number) => Math.min(1.3, Math.sqrt(Math.max(0, w) / (p.rated ?? LAMP_WATTS)));

/** Where the leads end and the body starts, measured from each side. */
export const LEAD: Record<PartType, number> = { wire: L / 2, battery: 10, resistor: 16, lamp: 17, switch: 14, button: 14, pot: 0,
  capacitor: 24, diode: 18, led: 19, coil: 14, npn: 26, nmos: 26, pmos: 26, ldo: 24, motor: 12 };

interface Props { p: Part; symbol: boolean; watts: number; hot: boolean; amps?: number; burnt?: boolean }

export function Body({ p, symbol, watts, hot, amps = 0, burnt }: Props) {
  const m = L / 2;
  const line = { stroke: INK, "stroke-width": 3.5, "stroke-linecap": "round", "stroke-linejoin": "round", fill: "none" } as const;
  switch (p.type) {
    case "wire": return null;
    case "battery":
      return symbol ? (
        <g {...line}>
          <path d={`M10 0H30M42 0H62`} /><path d="M30 -9V9" stroke-width="6" /><path d="M42 -17V17" />
          <path d="M52 -17v8M48 -13h8" stroke-width="2.5" />
        </g>
      ) : (
        <g>
          <rect x="58" y="-6" width="6" height="12" rx="2" fill="#b9b5c9" />
          <rect x="9" y="-14" width="50" height="28" rx="6" fill="#4a4470" />
          <path d="M40 -14h13a6 6 0 0 1 6 6V8a6 6 0 0 1 -6 6H40z" fill="#ff7a59" />
          <rect x="13" y="-10" width="42" height="5" rx="2.5" fill="#fff" opacity=".22" />
          <path d="M49 -5V5M44 0H54" stroke="#fff" stroke-width="3" stroke-linecap="round" />
        </g>
      );
    case "resistor":
      return symbol ? (
        <path {...line} stroke={hot ? "#d92d20" : INK} d="M10 0h6l4 -11 7 22 7 -22 7 22 7 -22 4 11h10" />
      ) : (
        <g>
          {hot && <ellipse cx={m} cy="0" rx="30" ry="21" fill="#ff5d4d" opacity=".35" />}
          <path d="M18 -11q4 -3 9 0h18q5 -3 9 0q4 4 4 11t-4 11q-4 3 -9 0H27q-5 3 -9 0q-4 -4 -4 -11t4 -11z" fill={hot ? "#ff9a7a" : "#f3d6a2"} stroke={hot ? "#d92d20" : "#c79f5e"} stroke-width="1.5" />
          {bands(p.value).map((c, i) => <rect key={i} x={[21, 30, 37, 49][i]} y="-10" width="4.5" height="20" fill={c} stroke={c === "#ffffff" ? "#c79f5e" : "none"} stroke-width=".6" />)}
        </g>
      );
    case "lamp": {
      const g = glow(p, watts);
      return (
        <g>
          {g > 0.05 && <circle cx={m} cy="0" r={18 + 14 * g} fill="#ffc21a" opacity={0.42 * Math.min(1, g)} />}
          {g > 0.05 && <circle cx={m} cy="0" r={18 + 6 * g} fill="#ffdc5e" opacity={0.7 * Math.min(1, g)} />}
          <circle cx={m} cy="0" r="18" fill={g > 0.05 ? `color-mix(in srgb, #ffd84a ${Math.round(100 * Math.min(1, g))}%, #fff)` : "#fff"} stroke={INK} stroke-width="3" />
          {symbol ? <path {...line} d="M23.5 -12.5l25 25M23.5 12.5l25 -25" />
            : <path d="M19 0h7l4 -7 4 14 4 -14 4 14 4 -7h7" fill="none" stroke={g > 0.05 ? "#e8730c" : "#a8a3bd"} stroke-width="2.5" stroke-linejoin="round" />}
        </g>
      );
    }
    case "switch":
      return (
        <g>
          {!symbol && <rect x="8" y="-13" width="56" height="26" rx="9" fill="#fff" stroke="#c9c5da" stroke-width="2" />}
          <path d={p.closed ? "M18 0H54" : "M18 0L49 -21"} stroke={symbol ? INK : "#ff7a59"} stroke-width={symbol ? 3.5 : 7} stroke-linecap="round" />
          <circle cx="18" cy="0" r="4.5" fill={INK} /><circle cx="54" cy="0" r="4.5" fill={INK} />
        </g>
      );
    case "button":
      return symbol ? (
        <g {...line}>
          <circle cx="20" cy="0" r="4" fill="#fff" /><circle cx="52" cy="0" r="4" fill="#fff" />
          <path d={p.closed ? "M16 -5H56M36 -5V-15" : "M16 -12H56M36 -12V-22"} />
        </g>
      ) : (
        <g>
          <rect x="14" y="-22" width="44" height="44" rx="7" fill="#4a4470" />
          <circle cx={m} cy="0" r={p.closed ? 13 : 15} fill={p.closed ? "#e2483d" : "#ff7a59"} stroke="#fff" stroke-width="2.5" />
        </g>
      );
    case "capacitor":
      return symbol ? <path {...line} d="M10 0H31M41 0H62M31 -15V15M41 -15V15" />
        : <g><rect x="22" y="-15" width="28" height="30" rx="9" fill="#5b8def" /><rect x="26" y="-11" width="6" height="22" rx="3" fill="#fff" opacity=".35" /><path d="M41 -6v12" stroke="#fff" stroke-width="3" stroke-linecap="round" /></g>;
    case "diode":
      return symbol ? <g {...line}><path d="M10 0H62" /><path d="M26 -12L46 0 26 12z" fill="#fff" /><path d={p.value === 1 ? "M46 -13V13M46 -13h-5v4M46 13h5v-4" : "M46 -13V13"} /></g>
        : <g><rect x="16" y="-10" width="40" height="20" rx="5" fill={p.value === 1 ? "#33415c" : "#3a3450"} /><rect x="44" y="-10" width="6" height="20" fill="#e9e6f2" /></g>;
    case "led": {
      const g = Math.min(1.2, Math.sqrt(Math.max(0, amps) / 0.008));
      return (
        <g>
          {g > 0.08 && !burnt && <circle cx={m} cy="0" r={16 + 14 * g} fill="#ff5d4d" opacity={0.35 * Math.min(1, g)} />}
          {symbol ? <g {...line}><path d="M10 0H62" /><path d="M26 -12L46 0 26 12z" fill={g > 0.08 ? "#ff8a7a" : "#fff"} /><path d="M46 -13V13M40 -17l8 -8m-6 0h6v6M50 -13l8 -8m-6 0h6v6" stroke-width="2.6" /></g>
            : <g><path d="M22 -13h18a13 13 0 0 1 0 26H22z" fill={burnt ? "#5c5668" : g > 0.08 ? "#ff5d4d" : "#e9a29b"} /><rect x="18" y="-16" width="6" height="32" rx="2" fill={burnt ? "#3f3a4a" : "#c9473c"} /><path d="M46 -9v18" stroke="#fff" stroke-width="2.5" opacity=".7" /></g>}
        </g>
      );
    }
    case "coil":
      return symbol ? <g {...line}><path d="M10 0H18M54 0H62" /><path d="M18 0v-14h36V0M18 -14a18 18 0 0 1 36 0" fill="#fff" /></g>
        : <g><circle cx={m} cy="0" r="23" fill="#33304a" /><circle cx={m} cy="0" r="17" fill="none" stroke="#6d678a" stroke-width="2" /><circle cx={m} cy="0" r="5" fill="#110f1c" />{Math.abs(amps) > 0.01 && <path d="M62 -16a22 22 0 0 1 0 32M68 -22a30 30 0 0 1 0 44" fill="none" stroke="#ff7a59" stroke-width="3" stroke-linecap="round" />}</g>;
    case "motor":
      return (
        <g>
          <circle cx={m} cy="0" r="24" fill={symbol ? "#fff" : "#c9cede"} stroke={INK} stroke-width="3" />
          <g transform={`translate(${m} 0)`}><g data-spin={amps} data-k={`m${p.id}`}><path d="M0 -19V19M-19 0H19" stroke={symbol ? "#d6d1ea" : "#8d93ab"} stroke-width="4" /><circle cx="0" cy="-15" r="4.5" fill="#ff5d4d" /></g></g>
          <circle cx={m} cy="0" r="8" fill={symbol ? "#fff" : "#ffcb3d"} stroke={INK} stroke-width="2.5" />
        </g>
      );
    case "npn": case "nmos": case "pmos": {
      if (!symbol) return (
        <g>
          <path d={`M${L} 0V-10`} stroke="#a8a3bd" stroke-width="6" />
          <path d={`M30 -8H114V14a10 10 0 0 1 -10 10H40a10 10 0 0 1 -10 -10z`} transform="translate(0 -8)" fill="#3a3450" />
          <rect x="36" y="-12" width="72" height="5" rx="2.5" fill="#fff" opacity=".18" />
        </g>
      );
      const mos = p.type !== "npn";
      return (
        <g {...line}>
          <circle cx={L} cy="-12" r="27" fill="#fff" stroke-width="2" />
          {mos ? <>
            <path d={`M${L} 0V-8M${L - 14} -8H${L + 14}M${L - 17} -15h9M${L - 4} -15h8M${L + 8} -15h9`} />
            <path d={`M26 0H42V-26H${L - 13}V-15M118 0H102V-26H${L + 13}V-15M${L} -15V-26H${p.type === "nmos" ? L + 13 : L - 13}`} />
            <path d={p.type === "nmos" ? `M${L} -16l-4 -6h8z` : `M${L} -25l-4 6h8z`} fill={INK} stroke-width="1.5" />
          </> : <>
            <path d={`M${L} 0V-9M${L - 16} -9H${L + 16}`} /><path d={`M26 0H42V-26H${L - 20}L${L - 8} -10M118 0H102V-26H${L + 20}L${L + 8} -10`} />
            <path d={`M${L + 18} -23l-8 2 6 6z`} fill={INK} stroke-width="1.5" />
          </>}
        </g>
      );
    }
    case "ldo":
      return <g><path d={`M${L} 0V14`} stroke="#a8a3bd" stroke-width="6" /><rect x="22" y="-24" width="100" height="42" rx="7" fill={symbol ? "#fff" : hot ? "#8a3b34" : "#3a3450"} stroke={INK} stroke-width={symbol ? 3 : 0} /></g>;
    case "pot": {
      const t = p.turn ?? 0.5;
      return symbol ? (
        <g {...line}>
          <path d="M8 0H44l5 -11 9 22 9 -22 9 22 9 -22 9 22 5 -11H136" stroke-linejoin="round" />
          <path d={`M${50 + 44 * t} -26V-13m-5 -5l5 6 5 -6`} />
        </g>
      ) : (
        <g>
          <rect x="22" y="-26" width="100" height="52" rx="12" fill="#6fc3ff" stroke="#3a95d6" stroke-width="2" />
          <circle cx={L} cy="0" r="21" fill="#fff" stroke="#3a95d6" stroke-width="2" />
          <g transform={`translate(${L} 0) rotate(${-135 + 270 * t})`}><path d="M0 -4V-16" stroke="#ff5d4d" stroke-width="5" stroke-linecap="round" /></g>
        </g>
      );
    }
  }
}

/** A small stand-alone drawing for palettes and tables. */
export function Mini({ type, value = 0, symbol, closed }: { type: PartType; value?: number; symbol: boolean; closed?: boolean }) {
  const p: Part = { id: "", type, a: [0, 0], b: [1, 0], value, closed };
  const w = THREE.includes(type) ? 2 * L : L;
  const lead = LEAD[type];
  return (
    <svg viewBox={`0 -28 ${w} 56`} class="mini" aria-hidden="true">
      {type === "wire" ? <path d={`M8 0H${L - 8}`} stroke="#3d8bfd" stroke-width="7" stroke-linecap="round" />
        : <path d={`M2 0H${lead}M${w - lead} 0H${w - 2}`} stroke={symbol ? INK : "#a8a3bd"} stroke-width="3.5" />}
      <Body p={p} symbol={symbol} watts={0} hot={false} />
    </svg>
  );
}

export const Ground = ({ x, y }: { x: number; y: number }) => (
  <path d={`M${x} ${y}v14m-14 0h28m-23 6h18m-13 6h8`} stroke={INK} stroke-width="3" stroke-linecap="round" fill="none" />
);
