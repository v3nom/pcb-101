import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import * as store from "../store";

/** Keep numbers and their units on one line. */
export const tie = (t: string) => t.replace(/([\d¼⅛⅒]) (?=(?:[kM]?Ω|[mµ]?[AVWC]|mAh|[munpµ]?F|[mµn]?s|k?Hz|volts?|amps?|ohms?|coulombs?|joules?)(?![A-Za-z]))/g, "$1\u00a0");
/** **bold** and `code`, nothing else. */
export const Rich = ({ t }: { t: string }) => (
  <>{tie(t).split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((s, i) => s.startsWith("**") ? <b key={i}>{s.slice(2, -2)}</b> : s.startsWith("`") ? <code key={i}>{s.slice(1, -1)}</code> : s)}</>
);

export function useSaved() {
  const [, bump] = useState(0);
  useEffect(() => store.subscribe(() => bump(n => n + 1)), []);
  return store.get();
}

export const Icon = ({ d, children }: { d?: string; children?: ComponentChildren }) => (
  <svg viewBox="0 0 24 24" class="icon" aria-hidden="true">{d ? <path d={d} /> : children}</svg>
);
export const ICONS = {
  back: "M15 5l-7 7 7 7", undo: "M9 7L4 12l5 5M4 12h10a6 6 0 0 1 0 12", reset: "M5 12a7 7 0 1 0 2.5-5.4M5 4v5h5",
  tick: "M5 12.5l4.5 4.5L19 7.5", cross: "M7 7l10 10M17 7L7 17", minus: "M6 12h12", plus: "M6 12h12M12 6v12",
};

