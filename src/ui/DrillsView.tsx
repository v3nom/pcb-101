import { useEffect, useState } from "preact/hooks";
import * as fmt from "./format";
import { COLOR_HEX, COLOR_NAMES } from "./ToolsView";
import { ToolPicker } from "./ToolPicker";

export type DrillCategory = "all" | "ohm" | "bands" | "divider" | "led" | "rc" | "power";

export interface DrillQuestion {
  category: Exclude<DrillCategory, "all">;
  prompt: string;
  bands?: [number, number, number];
  options: string[];
  answer: number;
  why: string;
}

function pick<T>(arr: readonly T[], rng: () => number): T {
  return arr[Math.floor(rng() * arr.length)];
}

function shuffleWithAnswer(correct: string, distractors: string[], rng: () => number): { options: string[]; answer: number } {
  const uniq = [correct];
  for (const d of distractors) if (!uniq.includes(d)) uniq.push(d);
  const items = uniq.slice(0, 4);
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return { options: items, answer: items.indexOf(correct) };
}

export function makeDrill(cat: DrillCategory, rng: () => number = Math.random): DrillQuestion {
  const cats: Exclude<DrillCategory, "all">[] = ["ohm", "bands", "divider", "led", "rc", "power"];
  const c = cat === "all" ? pick(cats, rng) : cat;

  if (c === "ohm") {
    const v = pick([3.3, 5, 6, 9, 12], rng);
    const r = pick([100, 220, 330, 470, 1000, 2200, 4700, 10000], rng);
    const i = v / r;
    const { options, answer } = shuffleWithAnswer(fmt.amps(i), [fmt.amps(i * 10), fmt.amps(i / 10), fmt.amps(i * 2), fmt.amps(i / 2)], rng);
    return {
      category: "ohm",
      prompt: `There is ${fmt.cell(v)} across a ${fmt.ohms(r)} resistor. How much current flows?`,
      options, answer,
      why: `By Ohm's law, I = V ÷ R = ${v} V ÷ ${fmt.ohms(r)} = ${fmt.amps(i)}. (Shortcut: volts ÷ kilohms = milliamps.)`,
    };
  }

  if (c === "bands") {
    const pairs: [number, number][] = [[1, 0], [1, 5], [2, 2], [3, 3], [4, 7], [6, 8], [5, 1]];
    const [d1, d2] = pick(pairs, rng);
    const mult = pick([0, 1, 2, 3, 4], rng);
    const val = (d1 * 10 + d2) * (10 ** mult);
    const { options, answer } = shuffleWithAnswer(
      fmt.ohms(val),
      [fmt.ohms(val * 10), fmt.ohms(Math.max(1, val / 10)), fmt.ohms((d2 * 10 + d1) * (10 ** mult)), fmt.ohms(val * 100)],
      rng,
    );
    return {
      category: "bands",
      prompt: `What value is a resistor with bands ${COLOR_NAMES[d1]}, ${COLOR_NAMES[d2]}, ${COLOR_NAMES[mult]} (and gold)?`,
      bands: [d1, d2, mult],
      options, answer,
      why: `${COLOR_NAMES[d1]} = ${d1}, ${COLOR_NAMES[d2]} = ${d2}, ${COLOR_NAMES[mult]} = ${mult} zero${mult === 1 ? "" : "s"} → ${d1}${d2} × 10^${mult} = ${fmt.ohms(val)}.`,
    };
  }

  if (c === "divider") {
    const vin = pick([3.3, 4.2, 5, 6, 9, 12], rng);
    const [r1, r2] = pick([[10000, 10000], [10000, 20000], [20000, 10000], [30000, 10000], [10000, 30000], [100000, 100000]] as const, rng);
    const vout = vin * (r2 / (r1 + r2));
    const wrong1 = vin * (r1 / (r1 + r2));
    const wrong2 = vin * (r2 / r1);
    const { options, answer } = shuffleWithAnswer(
      fmt.volts(vout),
      // Equal resistors make the first few guesses the same, so keep spares.
      [wrong1, vin / 2, Math.min(vin, wrong2), vout / 2, vin * 2 / 3, vin / 3].map(fmt.volts),
      rng,
    );
    return {
      category: "divider",
      prompt: `A divider has Vin = ${fmt.cell(vin)}, top resistor R1 = ${fmt.ohms(r1)}, bottom resistor R2 = ${fmt.ohms(r2)}. What is Vout?`,
      options, answer,
      why: `Vout = Vin × R2 ÷ (R1 + R2) = ${vin} × ${fmt.ohms(r2)} ÷ ${fmt.ohms(r1 + r2)} = ${fmt.volts(vout)}.`,
    };
  }

  if (c === "led") {
    const vs = pick([3.3, 5, 9], rng);
    const vf = pick([1.8, 2.0, 3.0], rng);
    const ma = pick([5, 10, 15, 20], rng);
    const r = Math.round((vs - vf) / (ma / 1000));
    const wrongNoDrop = Math.round(vs / (ma / 1000));
    const { options, answer } = shuffleWithAnswer(
      fmt.ohms(r),
      [fmt.ohms(wrongNoDrop), fmt.ohms(Math.round(r / 2)), fmt.ohms(r * 2), fmt.ohms(r * 10)],
      rng,
    );
    return {
      category: "led",
      prompt: `You drive an LED (Vf = ${vf.toFixed(1)} V) from ${fmt.cell(vs)} at ${ma} mA. What ideal resistor value do you need?`,
      options, answer,
      why: `R = (Vsupply − VLED) ÷ I = (${vs} − ${vf}) ÷ ${ma} mA = ${(vs - vf).toFixed(1)} V ÷ ${ma} mA = ${fmt.ohms(r)}.`,
    };
  }

  if (c === "rc") {
    const rK = pick([1, 2.2, 4.7, 10, 22, 47, 100], rng);
    const cUf = pick([0.1, 1, 10, 100], rng);
    const tau = rK * 1000 * cUf * 1e-6;
    const { options, answer } = shuffleWithAnswer(
      fmt.seconds(tau),
      [fmt.seconds(tau * 10), fmt.seconds(tau / 10), fmt.seconds(tau * 100), fmt.seconds(tau / 100)],
      rng,
    );
    return {
      category: "rc",
      prompt: `What is the time constant τ of ${fmt.ohms(rK * 1000)} and ${fmt.farads(cUf * 1e-6)}?`,
      options, answer,
      why: `τ = R × C. Shortcut: kilohms × microfarads = milliseconds → ${rK} × ${cUf} = ${+(rK * cUf).toFixed(3)} ms = ${fmt.seconds(tau)}.`,
    };
  }

  // Power / LDO heat
  const vin = pick([5, 6, 9, 12], rng);
  const vout = 3.3;
  const ma = pick([100, 200, 300, 500], rng);
  const heat = (vin - vout) * (ma / 1000);
  const loadW = vout * (ma / 1000);
  const totalW = vin * (ma / 1000);
  const { options, answer } = shuffleWithAnswer(
    fmt.watts(heat),
    [fmt.watts(loadW), fmt.watts(totalW), fmt.watts(heat / 2), fmt.watts(heat * 2)],
    rng,
  );
  return {
    category: "power",
    prompt: `A linear regulator (LDO) steps ${fmt.cell(vin)} down to 3.3 V while supplying ${ma} mA. How much heat does the regulator make?`,
    options, answer,
    why: `An LDO drops (Vin − Vout) = ${(vin - vout).toFixed(1)} V across itself at the full load current: P = ${(vin - vout).toFixed(1)} V × ${ma} mA = ${fmt.watts(heat)}.`,
  };
}

const CATS: { id: DrillCategory; label: string }[] = [
  { id: "all", label: "Mixed" },
  { id: "ohm", label: "Ohm's law" },
  { id: "bands", label: "Colour bands" },
  { id: "divider", label: "Dividers" },
  { id: "led", label: "LED resistors" },
  { id: "rc", label: "RC timing" },
  { id: "power", label: "LDO heat" },
];

export function DrillsView() {
  const [cat, setCat] = useState<DrillCategory>("all");
  const [q, setQ] = useState<DrillQuestion>(() => makeDrill("all"));
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [total, setTotal] = useState(0);
  const [streak, setStreak] = useState(0);

  const next = (nextCat = cat) => { setQ(makeDrill(nextCat)); setPicked(null); };
  const choose = (i: number) => {
    if (picked !== null) return;
    setPicked(i);
    setTotal(t => t + 1);
    if (i === q.answer) { setScore(s => s + 1); setStreak(st => st + 1); }
    else setStreak(0);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.target instanceof HTMLSelectElement) return;
      if (picked === null && ["1", "2", "3", "4"].includes(e.key)) {
        const idx = Number(e.key) - 1;
        if (idx < q.options.length) choose(idx);
      } else if (picked !== null && (e.key === "Enter" || e.key === " ")) {
        if (e.target instanceof Element && e.target.closest("a, button")) return;
        e.preventDefault();
        next();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <main class="tool-page">
      <div class="tool-head">
        <h1 class="tool-title">Practice drills</h1>
        <div class="drill-score" role="status">
          <strong>
            <svg viewBox="0 0 24 24" aria-hidden="true" fill="var(--yellow)" stroke="currentColor" stroke-width="2" stroke-linejoin="round">
              <path d="m12 2 3.2 6.5 7.2 1-5.2 5.1 1.2 7.1L12 18.3l-6.4 3.4 1.2-7.1-5.2-5.1 7.2-1z" />
            </svg>
            <span>Score</span> {score}/{total}
          </strong>
          {streak >= 2 && <span class="streak">
            <svg viewBox="0 0 24 24" aria-hidden="true" fill="#ff8274" stroke="currentColor" stroke-width="2" stroke-linejoin="round">
              <path d="M12 22a8 8 0 0 1-8-8q0-4 4-8l1 5q5-4 3-10 8 6 8 13a8 8 0 0 1-8 8z" />
              <path d="M12 20q-6-2 1-8 4 7-1 8" fill="var(--yellow)" stroke="none" />
            </svg>
            {streak} <span>streak</span>
          </span>}
        </div>
      </div>
      <p class="tool-sub">30-second questions with worked solutions.</p>

      <ToolPicker label="Topic" options={CATS} value={cat} onPick={id => { setCat(id); next(id); }} />

      <section class="calc-card drill-card">
        <p class="drill-q">{q.prompt}</p>
        {q.bands && (
          <div class="res-preview">
            <svg viewBox="0 0 240 72" width="240" height="72" role="img" aria-label="Resistor with colour bands">
              <line x1="8" y1="36" x2="232" y2="36" stroke="#8c87a3" stroke-width="5" stroke-linecap="round" />
              <path d="M46 16q8 -6 18 0h112q10 -6 18 0q8 8 8 20t-8 20q-8 6 -18 0H64q-10 6 -18 0q-8 -8 -8 -20t8 -20z" fill="#f3d6a2" stroke="#c79f5e" stroke-width="2" />
              <rect x="66" y="15" width="14" height="42" rx="2" fill={COLOR_HEX[q.bands[0]]} stroke={q.bands[0] === 9 ? "#b8b3c9" : "none"} />
              <rect x="96" y="16" width="14" height="40" rx="2" fill={COLOR_HEX[q.bands[1]]} stroke={q.bands[1] === 9 ? "#b8b3c9" : "none"} />
              <rect x="126" y="16" width="14" height="40" rx="2" fill={COLOR_HEX[q.bands[2]]} stroke={q.bands[2] === 9 ? "#b8b3c9" : "none"} />
              <rect x="168" y="15" width="12" height="42" rx="2" fill="#c9a227" />
            </svg>
          </div>
        )}
        <div class="opts">
          {q.options.map((opt, i) => {
            const cls = picked === null ? "" : i === q.answer ? "right" : i === picked ? "wrong" : "dim";
            return (
              <button key={opt} class={`opt ${cls}`} disabled={picked !== null} onClick={() => choose(i)}>
                <kbd class="opt-k">{i + 1}</kbd> {opt}
              </button>
            );
          })}
        </div>
        {picked !== null && (
          <div class={`why ${picked === q.answer ? "ok" : ""}`}>
            <strong>{picked === q.answer ? "Spot on." : "Not quite."}</strong> {q.why}
          </div>
        )}
        <div class="drill-foot">
          <button class="btn primary" onClick={() => next()}>{picked === null ? "Skip question" : "Next question →"}</button>
          <span class="kbd-hint">Keys: <kbd>1</kbd>–<kbd>4</kbd> answer · <kbd>Enter</kbd> next</span>
        </div>
      </section>
    </main>
  );
}
