import type { ComponentChildren } from "preact";

function Smile({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M-7 -2v2m14-2v2" stroke-width="3.6" />
      <path d="M-2.5 3q2.5 3 5 0" stroke-width="2.2" />
    </g>
  );
}

const art: Record<string, ComponentChildren> = {
  basics: <g transform="rotate(-10 32 32)">
    <path d="M32 3v4M8 28h-5m58 0h-5M10 8l5 5m39-5-5 5M8 45l5-4m43 4-5-4" stroke="#dc8b00" stroke-width="3.6" />
    <rect x="26" y="46" width="12" height="14" rx="5" fill="#6f679a" />
    <rect x="23" y="42" width="18" height="13" rx="5" fill="#dbd6fa" />
    <path d="M23 51l18-3" />
    <path d="M24 45c0-6-10-6-10-18a18 18 0 1 1 36 0c0 12-10 12-10 18z" fill="var(--yellow)" />
    <path d="M21 23q1-5 7-7" stroke="white" stroke-width="4" />
    <Smile x={32} y={29} />
  </g>,
  signals: <g transform="rotate(6 32 32)">
    <path d="M14 48v6m36-6v6" stroke-width="6" />
    <rect x="3" y="10" width="58" height="40" rx="8" fill="var(--sky)" />
    <rect x="9" y="16" width="33" height="28" rx="4" fill="#443d78" />
    <path d="M13 31h5l4-10 6 18 4-12 3 4h3" stroke="#76f3bf" />
    <circle cx="51" cy="23" r="5" fill="var(--yellow)" />
    <path d="M51 23l2-3m-4 15h4m-4 6h4" />
  </g>,
  parts: <g transform="rotate(12 32 32)">
    <path d="M25 42v19m14-19v13" stroke-width="5" />
    <path d="M16 40V26a16 16 0 1 1 32 0v14z" fill="#ff8274" />
    <path d="M23 23q1-4 5-6" stroke="white" stroke-width="4" />
    <rect x="12" y="37" width="40" height="8" rx="3" fill="var(--coral)" />
    <path d="M4 28h5m-2-15 5 4M20 3l2 3m38 22h-5m2-15-5 4M44 3l-2 3" stroke="#eb553d" />
    <Smile x={32} y={28} />
  </g>,
  power: <g transform="rotate(-12 32 32)">
    <rect x="24" y="3" width="16" height="10" rx="3" fill="#8279ae" />
    <rect x="14" y="10" width="36" height="50" rx="8" fill="#64dbb2" />
    <path d="M14 21v-4a7 7 0 0 1 7-7h22a7 7 0 0 1 7 7v4z" fill="white" />
    <path d="M35 26 22 42h9l-2 12 13-17h-9z" fill="var(--yellow)" stroke-width="2.5" />
  </g>,
  digital: <g transform="rotate(9 32 32)">
    <path d="M5 19h53M5 32h53M5 45h53M19 5v53M32 5v53M45 5v53" stroke-width="6" />
    <rect x="11" y="11" width="42" height="42" rx="7" fill="#554c83" />
    <rect x="17" y="17" width="30" height="30" rx="4" fill="#b9a7ff" />
    <path d="M22 24h4" stroke="white" />
    <Smile x={32} y={34} />
  </g>,
  "schematic-design": <g transform="rotate(-6 32 32)">
    <rect x="9" y="6" width="39" height="51" rx="5" fill="white" />
    <path d="M18 17h12v26H18m12-13h8" />
    <circle cx="18" cy="17" r="4" fill="var(--yellow)" />
    <circle cx="18" cy="43" r="4" fill="#64dbb2" />
    <g transform="rotate(34 46 36)">
      <path d="M40 17a6 6 0 0 1 12 0v30l-6 10-6-10z" fill="#ffac5f" />
      <path d="M40 21h12m-12 26h12l-6 10z" fill="white" />
    </g>
  </g>,
  pcb: <g transform="rotate(-9 32 32)">
    <rect x="5" y="10" width="54" height="44" rx="7" fill="#55cfd9" />
    <path d="M5 23h10l8 8m5 5v8l-10 10M32 10v17m5 6h9l7-7h6" />
    <rect x="19" y="22" width="20" height="18" rx="3" fill="#443d78" />
    <path d="M24 27h3" stroke="white" />
    <circle cx="47" cy="19" r="4" fill="var(--yellow)" />
    <circle cx="47" cy="44" r="4" fill="var(--yellow)" />
  </g>,
  "rc-car": <>
    <path d="M15 30 9 10" />
    <circle cx="9" cy="10" r="4" fill="var(--yellow)" />
    <path d="M14 32 23 19h15l10 13z" fill="var(--sky)" />
    <path d="M31 19v13" />
    <rect x="4" y="31" width="56" height="16" rx="6" fill="#f78fb3" />
    <path d="M53 37h5" stroke="white" />
    <circle cx="17" cy="47" r="9" fill="#554c83" />
    <circle cx="47" cy="47" r="9" fill="#554c83" />
    <path d="M17 47h.1m30 0h.1" stroke="white" stroke-width="6" />
  </>,
};

export function ModuleArt({ id }: { id: string }) {
  return (
    <svg class="module-art" viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="currentColor"
      stroke-width="3" stroke-linecap="round" stroke-linejoin="round">{art[id]}</svg>
  );
}
