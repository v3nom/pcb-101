const trim = (x: number, digits: number) => {
  if (Math.abs(x) >= 1000) return String(Math.round(x));
  return String(Number(x.toPrecision(digits)));
};
const NB = "\u00a0";

export function ohms(r: number) {
  return r >= 1e6 ? `${trim(r / 1e6, 3)}${NB}MΩ` : r >= 1000 ? `${trim(r / 1000, 3)}${NB}kΩ` : `${trim(r, 3)}${NB}Ω`;
}
export function amps(i: number) {
  const a = Math.abs(i);
  if (a < 5e-7) return `0${NB}mA`;
  if (a < 1e-4) return `${trim(a * 1e6, 2)}${NB}µA`;
  if (a < 1) return `${trim(a * 1e3, 3)}${NB}mA`;
  return `${trim(a, 3)}${NB}A`;
}
export function volts(v: number) {
  const r = Math.abs(v) < 0.005 ? 0 : v;
  return `${r < 0 ? "−" : ""}${Math.abs(r).toFixed(2)}${NB}V`;
}
export function watts(w: number) {
  const a = Math.abs(w);
  return a < 5e-7 ? `0${NB}mW` : a < 1e-3 ? `${trim(a * 1e6, 2)}${NB}µW` : a < 1 ? `${trim(a * 1e3, 3)}${NB}mW` : `${trim(a, 3)}${NB}W`;
}
/** Short labels such as "3 V" or "4.2 V". */
export const cell = (v: number) => `${trim(v, 3)}${NB}V`;
export function farads(c: number) {
  return c >= 1e-6 ? `${trim(c * 1e6, 3)}${NB}µF` : c >= 1e-9 ? `${trim(c * 1e9, 3)}${NB}nF` : `${trim(c * 1e12, 3)}${NB}pF`;
}
export function seconds(t: number) {
  t = Number(t.toPrecision(9)); // 0.1 × 10 can land just under 1
  return t >= 1 ? `${trim(t, 3)}${NB}s` : t >= 1e-3 ? `${trim(t * 1e3, 3)}${NB}ms` : t >= 1e-6 ? `${trim(t * 1e6, 3)}${NB}µs` : `${trim(t * 1e9, 3)}${NB}ns`;
}
export const hertz = (f: number) => (f >= 1e6 ? `${trim(f / 1e6, 3)}${NB}MHz` : f >= 1000 ? `${trim(f / 1000, 3)}${NB}kHz` : `${trim(f, 3)}${NB}Hz`);
