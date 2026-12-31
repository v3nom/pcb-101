import { useMemo, useState } from "preact/hooks";
import * as fmt from "./format";
import * as store from "../store";
import { useSaved } from "./bits";

export const COLOR_NAMES = ["Black", "Brown", "Red", "Orange", "Yellow", "Green", "Blue", "Violet", "Grey", "White"] as const;
export const COLOR_HEX = ["#1d1a26", "#8a4b2a", "#e2483d", "#f58a1f", "#ffd43b", "#3aa655", "#3d7ff0", "#8a5bd6", "#8b8b96", "#ffffff"] as const;
export const E12_BASE = [10, 12, 15, 18, 22, 27, 33, 39, 47, 56, 68, 82];

export function nearestE12(target: number): number {
  if (!Number.isFinite(target) || target <= 0) return 10;
  let best = 10, bestErr = Infinity;
  for (let dec = -1; dec <= 6; dec++) {
    const mult = 10 ** dec;
    for (const b of E12_BASE) {
      const val = Math.round(b * mult * 100) / 100;
      const err = Math.abs(Math.log(val / target));
      if (err < bestErr) { bestErr = err; best = val; }
    }
  }
  return best;
}

export function ledCalc(vSupply: number, vLed: number, targetMa: number) {
  const drop = Math.max(0, vSupply - vLed);
  const targetA = Math.max(1e-4, targetMa / 1000);
  const ideal = drop > 0 ? drop / targetA : 0;
  const standard = ideal > 0 ? nearestE12(ideal) : 0;
  const actualA = standard > 0 ? drop / standard : 0;
  const watts = standard > 0 ? actualA * actualA * standard : 0;
  return { drop, ideal, standard, actualA, watts };
}

export function dividerPairs(vin: number, vout: number, decadeOhm: number) {
  const ratio = vout / vin;
  if (!(ratio > 0 && ratio < 1)) return [];
  const pool: number[] = [];
  for (const mult of [decadeOhm / 10, decadeOhm, decadeOhm * 10]) {
    for (const b of E12_BASE) pool.push(Math.round((b / 10) * mult));
  }
  const uniq = [...new Set(pool)].filter(r => r >= 100);
  const best: { r1: number; r2: number; actual: number; errPct: number; iq: number; rth: number }[] = [];
  for (const r1 of uniq) {
    for (const r2 of uniq) {
      const actual = vin * (r2 / (r1 + r2));
      const errPct = ((actual - vout) / vout) * 100;
      best.push({ r1, r2, actual, errPct, iq: vin / (r1 + r2), rth: (r1 * r2) / (r1 + r2) });
    }
  }
  best.sort((a, b) => Math.abs(a.errPct) - Math.abs(b.errPct) || a.iq - b.iq);
  const out: typeof best = [];
  const seen = new Set<string>();
  for (const item of best) {
    const k = `${item.r1}/${item.r2}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(item);
    if (out.length === 4) break;
  }
  return out;
}

export function rcCalc(rOhm: number, cFarad: number) {
  const tau = rOhm * cFarad;
  const tHigh = 1.3863 * tau; // 75% (digital HIGH ~2.475 V on 3.3 V)
  const t95 = 3 * tau;
  const t99 = 5 * tau;
  const fc = tau > 0 ? 1 / (2 * Math.PI * tau) : 0;
  return { tau, tHigh, t95, t99, fc };
}

/** IPC-2221 trace width in mm for given current (A), temp rise (°C), copper weight (oz), and layer. */
export function traceWidthMm(amps: number, riseC: number, oz: 1 | 2, outer: boolean) {
  const k = outer ? 0.048 : 0.024;
  const areaMil2 = Math.pow(amps / (k * Math.pow(Math.max(0.5, riseC), 0.44)), 1 / 0.725);
  const thickMil = oz * 1.378;
  const widthMil = areaMil2 / thickMil;
  const widthMm = widthMil * 0.0254;
  // Copper resistivity ~1.72e-8 Ω·m at 20 °C; 10 cm trace resistance
  const areaM2 = (widthMm * 1e-3) * (oz * 35e-6);
  const r10cm = areaM2 > 0 ? (1.72e-8 * 0.1) / areaM2 : Infinity;
  return { widthMm, widthMil, r10cm, drop10cm: amps * r10cm };
}

export const BRINGUP_STEPS = [
  { id: "visual", group: "Before any power", text: "Inspect the board under bright light (or phone macro): look for solder bridges on USB-C, LDO, MOSFETs, and ESP32 pads." },
  { id: "shorts", group: "Before any power", text: "With USB and battery disconnected, measure resistance from 5V, VSYS, and 3V3 to GND. A brief beep as capacitors charge is normal; persistent low ohms (< 100 Ω) means a short." },
  { id: "polar", group: "Before any power", text: "Check every polarised part: LED cathode stripe, flyback & Schottky diodes, charger chip pin 1, and P-MOSFET source/drain orientation." },
  { id: "bench", group: "First power-up (bench supply)", text: "Hold EN LOW (or leave battery disconnected) and feed 5 V from a current-limited supply set to ~100 mA. Watch the voltage: if it drops near 0 V at the limit, power off immediately." },
  { id: "rails", group: "First power-up (bench supply)", text: "With black probe on GND, verify 5V (~5.0 V), VSYS (~4.7 V after Schottky), and 3V3 (3.25–3.35 V). Touch the LDO gently to confirm it stays cool." },
  { id: "boot", group: "First power-up (bench supply)", text: "Release EN, verify EN rises to ~3.3 V and GPIO0 sits HIGH. Disconnect the bench supply before plugging in USB." },
  { id: "usb", group: "USB & programming", text: "Plug USB-C into a computer (ideally through a hub). Confirm the ESP32-S3 enumerates over USB; if needed, hold BOOT, tap RESET, then release BOOT." },
  { id: "battery", group: "Battery last", text: "Measure your protected LiPo pack's connector polarity with a multimeter BEFORE plugging it in — red/black wire order varies between sellers!" },
  { id: "transfer", group: "Battery last", text: "Test USB-to-battery switch-over under load: unplug USB and confirm 3V3 stays steady without resetting the ESP32, and check charging current matches R_PROG." },
] as const;

const TABS = ["resistor", "led", "divider", "rc", "trace", "bringup"] as const;
type Tab = (typeof TABS)[number];
/** The tab a link such as #tools/bringup asks for. */
export const toolTab = (name?: string): Tab => TABS.find(t => t === name) ?? "resistor";

const LED_PRESETS = [
  { name: "Red", vf: 1.8 },
  { name: "Amber / Yellow", vf: 2.0 },
  { name: "Green", vf: 2.2 },
  { name: "Blue / White", vf: 3.0 },
];

export function ToolsView({ start, onBack }: { start?: string; onBack(): void }) {
  const saved = useSaved();
  const [tab, setTab] = useState<Tab>(() => toolTab(start));

  // Resistor bands
  const [d1, setD1] = useState(4);
  const [d2, setD2] = useState(7);
  const [mult, setMult] = useState(1); // 470 Ω
  const bandVal = (d1 * 10 + d2) * (10 ** mult);

  // LED calculator
  const [ledVs, setLedVs] = useState(3.3);
  const [ledVf, setLedVf] = useState(1.8);
  const [ledMa, setLedMa] = useState(5);
  const ledRes = useMemo(() => ledCalc(ledVs, ledVf, ledMa), [ledVs, ledVf, ledMa]);

  // Voltage divider
  const [divIn, setDivIn] = useState(4.2);
  const [divOut, setDivOut] = useState(2.1);
  const [divScale, setDivScale] = useState(100000);
  const divRes = useMemo(() => dividerPairs(divIn, divOut, divScale), [divIn, divOut, divScale]);

  // RC delay
  const [rcR, setRcR] = useState(10000);
  const [rcCuF, setRcCuF] = useState(1);
  const rcRes = useMemo(() => rcCalc(rcR, rcCuF * 1e-6), [rcR, rcCuF]);

  // Trace width
  const [trA, setTrA] = useState(1.0);
  const [trDt, setTrDt] = useState(10);
  const [trOz, setTrOz] = useState<1 | 2>(1);
  const [trOuter, setTrOuter] = useState(true);
  const trRes = useMemo(() => traceWidthMm(trA, trDt, trOz, trOuter), [trA, trDt, trOz, trOuter]);

  const checkedCount = BRINGUP_STEPS.filter(s => saved.bringup[s.id]).length;
  const toggleStep = (id: string) => store.set(s => ({ bringup: { ...s.bringup, [id]: !s.bringup[id] } }));

  return (
    <main class="tool-page">
      <div class="tool-head no-print">
        <button class="ghost" onClick={onBack}>← Course map</button>
        <h1 class="tool-title">Bench calculators &amp; bring-up</h1>
      </div>
      <p class="tool-sub no-print">Quick calculators for sizing real parts, plus a printable first power-up checklist for your finished board.</p>

      <div class="tool-tabs no-print" role="tablist">
        {([
          ["resistor", "Colour bands"],
          ["led", "LED resistor"],
          ["divider", "Divider"],
          ["rc", "RC timing"],
          ["trace", "PCB trace"],
          ["bringup", `Bring-up (${checkedCount}/${BRINGUP_STEPS.length})`],
        ] as const).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} class={`chip ${tab === id ? "on" : ""}`} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {tab === "resistor" && (
        <section class="calc-card">
          <h2>4-band resistor colour code</h2>
          <div class="res-preview">
            <svg viewBox="0 0 280 90" width="280" height="90" role="img" aria-label={`Resistor bands: ${COLOR_NAMES[d1]}, ${COLOR_NAMES[d2]}, ${COLOR_NAMES[mult]}, Gold (${fmt.ohms(bandVal)})`}>
              <line x1="10" y1="45" x2="270" y2="45" stroke="#8c87a3" stroke-width="6" stroke-linecap="round" />
              <path d="M55 21q10 -7 22 0h126q12 -7 22 0q10 9 10 24t-10 24q-10 7 -22 0H77q-12 7 -22 0q-10 -9 -10 -24t10 -24z" fill="#f3d6a2" stroke="#c79f5e" stroke-width="2.5" />
              <rect x="78" y="19" width="16" height="52" rx="2" fill={COLOR_HEX[d1]} stroke={d1 === 9 ? "#b8b3c9" : "none"} />
              <rect x="112" y="21" width="16" height="48" rx="2" fill={COLOR_HEX[d2]} stroke={d2 === 9 ? "#b8b3c9" : "none"} />
              <rect x="146" y="21" width="16" height="48" rx="2" fill={COLOR_HEX[mult]} stroke={mult === 9 ? "#b8b3c9" : "none"} />
              <rect x="196" y="19" width="14" height="52" rx="2" fill="#c9a227" />
            </svg>
            <div class="big-readout">
              <strong>{fmt.ohms(bandVal)}</strong>
              <span>± 5% (gold) · {COLOR_NAMES[d1]} · {COLOR_NAMES[d2]} · {COLOR_NAMES[mult]}</span>
            </div>
          </div>

          <div class="band-grid">
            <div>
              <h3>1st digit ({d1})</h3>
              <div class="swatches">
                {COLOR_NAMES.slice(1).map((name, idx) => {
                  const n = idx + 1;
                  return <button key={name} class={`swatch ${d1 === n ? "on" : ""}`} style={{ "--sw": COLOR_HEX[n] } as Record<string, string>} onClick={() => setD1(n)}>{n} {name}</button>;
                })}
              </div>
            </div>
            <div>
              <h3>2nd digit ({d2})</h3>
              <div class="swatches">
                {COLOR_NAMES.map((name, n) => (
                  <button key={name} class={`swatch ${d2 === n ? "on" : ""}`} style={{ "--sw": COLOR_HEX[n] } as Record<string, string>} onClick={() => setD2(n)}>{n} {name}</button>
                ))}
              </div>
            </div>
            <div>
              <h3>Zeros (×10^{mult})</h3>
              <div class="swatches">
                {COLOR_NAMES.slice(0, 7).map((name, n) => (
                  <button key={name} class={`swatch ${mult === n ? "on" : ""}`} style={{ "--sw": COLOR_HEX[n] } as Record<string, string>} onClick={() => setMult(n)}>×{fmt.ohms(10 ** n).replace(" Ω", "")} {name}</button>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {tab === "led" && (
        <section class="calc-card">
          <h2>LED series resistor</h2>
          <p class="calc-hint">Formula: <code>R = (Vsupply − VLED) ÷ I</code></p>
          <div class="preset-row">
            {LED_PRESETS.map(p => (
              <button key={p.name} class={`chip ${ledVf === p.vf ? "on" : ""}`} onClick={() => setLedVf(p.vf)}>{p.name} ({p.vf} V)</button>
            ))}
          </div>
          <label class="ctrl"><span>Supply voltage</span><input type="range" min={1.8} max={12} step={0.1} value={ledVs} onInput={e => setLedVs(Number((e.target as HTMLInputElement).value))} /><strong>{ledVs.toFixed(1)} V</strong></label>
          <label class="ctrl"><span>LED forward voltage</span><input type="range" min={1.5} max={3.6} step={0.1} value={ledVf} onInput={e => setLedVf(Number((e.target as HTMLInputElement).value))} /><strong>{ledVf.toFixed(1)} V</strong></label>
          <label class="ctrl"><span>Target current</span><input type="range" min={1} max={25} step={1} value={ledMa} onInput={e => setLedMa(Number((e.target as HTMLInputElement).value))} /><strong>{ledMa} mA</strong></label>

          {ledVs <= ledVf ? (
            <div class="warn">Supply voltage ({ledVs.toFixed(1)} V) is not above the LED's forward voltage ({ledVf.toFixed(1)} V), so the LED won't light.</div>
          ) : (
            <div class="res-grid">
              <div class="res-stat"><span>Ideal value</span><strong>{fmt.ohms(ledRes.ideal)}</strong></div>
              <div class="res-stat hi"><span>Nearest E12</span><strong>{fmt.ohms(ledRes.standard)}</strong></div>
              <div class="res-stat"><span>Actual current</span><strong>{fmt.amps(ledRes.actualA)}</strong></div>
              <div class="res-stat"><span>Resistor heat</span><strong>{fmt.watts(ledRes.watts)}</strong><small>{ledRes.watts < 0.05 ? "Safe for 0603 (⅒ W)" : ledRes.watts < 0.125 ? "Use ¼ W" : "Use ½ W or higher"}</small></div>
            </div>
          )}
        </section>
      )}

      {tab === "divider" && (
        <section class="calc-card">
          <h2>Voltage divider finder (E12)</h2>
          <p class="calc-hint">Finds standard E12 resistor pairs close to your target output, keeping quiescent drain in view.</p>
          <label class="ctrl"><span>Input voltage (Vin)</span><input type="range" min={1} max={15} step={0.1} value={divIn} onInput={e => { const v = Number((e.target as HTMLInputElement).value); setDivIn(v); if (divOut >= v) setDivOut(Math.max(0.2, +(v * 0.5).toFixed(1))); }} /><strong>{divIn.toFixed(1)} V</strong></label>
          <label class="ctrl"><span>Target output (Vout)</span><input type="range" min={0.2} max={Math.max(0.3, +(divIn - 0.1).toFixed(1))} step={0.1} value={divOut} onInput={e => setDivOut(Number((e.target as HTMLInputElement).value))} /><strong>{divOut.toFixed(1)} V</strong></label>
          <div class="preset-row">
            <span class="preset-label">Scale:</span>
            {([1000, 10000, 100000] as const).map(s => (
              <button key={s} class={`chip ${divScale === s ? "on" : ""}`} onClick={() => setDivScale(s)}>~{fmt.ohms(s)}</button>
            ))}
          </div>
          <table class="data-tbl">
            <thead><tr><th>R1 (top)</th><th>R2 (to GND)</th><th>Actual Vout</th><th>Error</th><th>Drain</th><th>Output R</th></tr></thead>
            <tbody>
              {divRes.map(r => (
                <tr key={`${r.r1}-${r.r2}`}>
                  <td><strong>{fmt.ohms(r.r1)}</strong></td>
                  <td><strong>{fmt.ohms(r.r2)}</strong></td>
                  <td>{fmt.volts(r.actual)}</td>
                  <td>{r.errPct >= 0 ? "+" : ""}{r.errPct.toFixed(2)}%</td>
                  <td>{fmt.amps(r.iq)}</td>
                  <td>{fmt.ohms(r.rth)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {tab === "rc" && (
        <section class="calc-card">
          <h2>RC time constant &amp; filter</h2>
          <p class="calc-hint">Shortcut: <code>kΩ × µF = ms</code>. ESP32 EN reaches digital HIGH (~75%) at about <code>1.4τ</code>.</p>
          <label class="ctrl"><span>Resistor (R)</span><input type="range" min={100} max={100000} step={100} value={rcR} onInput={e => setRcR(Number((e.target as HTMLInputElement).value))} /><strong>{fmt.ohms(rcR)}</strong></label>
          <label class="ctrl"><span>Capacitor (C)</span><input type="range" min={0.01} max={100} step={0.01} value={rcCuF} onInput={e => setRcCuF(Number((e.target as HTMLInputElement).value))} /><strong>{fmt.farads(rcCuF * 1e-6)}</strong></label>
          <div class="preset-row">
            <span class="preset-label">Presets:</span>
            <button class="chip" onClick={() => { setRcR(10000); setRcCuF(1); }}>ESP32 EN (10 kΩ · 1 µF)</button>
            <button class="chip" onClick={() => { setRcR(10000); setRcCuF(0.1); }}>Debounce (10 kΩ · 100 nF)</button>
            <button class="chip" onClick={() => { setRcR(1000); setRcCuF(10); }}>PWM smooth (1 kΩ · 10 µF)</button>
          </div>
          <div class="res-grid">
            <div class="res-stat hi"><span>Time constant (τ, 63%)</span><strong>{fmt.seconds(rcRes.tau)}</strong></div>
            <div class="res-stat"><span>Digital HIGH (75%, 1.4τ)</span><strong>{fmt.seconds(rcRes.tHigh)}</strong></div>
            <div class="res-stat"><span>95% full (3τ)</span><strong>{fmt.seconds(rcRes.t95)}</strong></div>
            <div class="res-stat"><span>Low-pass −3 dB cutoff</span><strong>{fmt.hertz(rcRes.fc)}</strong></div>
          </div>
        </section>
      )}

      {tab === "trace" && (
        <section class="calc-card">
          <h2>IPC-2221 PCB trace width</h2>
          <p class="calc-hint">Minimum copper track width for a given steady current and allowed temperature rise.</p>
          <label class="ctrl"><span>Current</span><input type="range" min={0.1} max={5} step={0.1} value={trA} onInput={e => setTrA(Number((e.target as HTMLInputElement).value))} /><strong>{trA.toFixed(1)} A</strong></label>
          <label class="ctrl"><span>Allowed temperature rise</span><input type="range" min={2} max={30} step={1} value={trDt} onInput={e => setTrDt(Number((e.target as HTMLInputElement).value))} /><strong>+{trDt} °C</strong></label>
          <div class="preset-row">
            <button class={`chip ${trOz === 1 ? "on" : ""}`} onClick={() => setTrOz(1)}>1 oz copper (35 µm)</button>
            <button class={`chip ${trOz === 2 ? "on" : ""}`} onClick={() => setTrOz(2)}>2 oz copper (70 µm)</button>
            <button class={`chip ${trOuter ? "on" : ""}`} onClick={() => setTrOuter(true)}>Outer layer</button>
            <button class={`chip ${!trOuter ? "on" : ""}`} onClick={() => setTrOuter(false)}>Inner layer</button>
          </div>
          <div class="res-grid">
            <div class="res-stat hi"><span>Minimum width</span><strong>{trRes.widthMm.toFixed(2)} mm</strong><small>{trRes.widthMil.toFixed(1)} mil</small></div>
            <div class="res-stat"><span>Resistance (10 cm)</span><strong>{fmt.ohms(trRes.r10cm)}</strong></div>
            <div class="res-stat"><span>Voltage drop (10 cm)</span><strong>{fmt.volts(trRes.drop10cm)}</strong></div>
          </div>
        </section>
      )}

      {tab === "bringup" && (
        <section class="calc-card bringup-card">
          <div class="bringup-head">
            <div>
              <h2>First power-up bring-up checklist</h2>
              <p class="calc-hint">Follow this order whenever a new PCB arrives from the factory. Progress is saved in your browser.</p>
            </div>
            <div class="bringup-acts no-print">
              <button class="chip" onClick={() => window.print()}>Print checklist</button>
              <button class="chip" onClick={() => store.set(() => ({ bringup: {} }))}>Reset</button>
            </div>
          </div>
          {(["Before any power", "First power-up (bench supply)", "USB & programming", "Battery last"] as const).map(grp => (
            <div key={grp} class="bringup-grp">
              <h3>{grp}</h3>
              {BRINGUP_STEPS.filter(s => s.group === grp).map(step => {
                const done = !!saved.bringup[step.id];
                return (
                  <label key={step.id} class={`check-row ${done ? "done" : ""}`}>
                    <input type="checkbox" checked={done} onChange={() => toggleStep(step.id)} />
                    <span>{step.text}</span>
                  </label>
                );
              })}
            </div>
          ))}
        </section>
      )}
    </main>
  );
}
