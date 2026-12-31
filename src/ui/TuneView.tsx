import { useState } from "preact/hooks";
import type { TuneExercise } from "../lessons/types";
import * as store from "../store";
import { DemoView } from "./DemoView";
import { ExShell } from "./ExShell";

export function TuneView({ ex, id, symbols, onSolved }: { ex: TuneExercise; id: string; symbols: boolean; onSolved(): void }) {
  const [vals, setVals] = useState<Record<string, number>>(() => {
    const d = store.get().drafts[id] as unknown as Record<string, number> | undefined;
    return d && Object.keys(ex.start).every(k => typeof d[k] === "number") ? d : ex.start;
  });
  const passed = ex.checks.map(c => c.test(vals));
  const actual = ex.checks.map(c => c.now?.(vals));
  if (passed.every(Boolean) && !store.get().solved[id]) queueMicrotask(onSolved);
  const set = (v: Record<string, number>) => { setVals(v); store.set(s => ({ drafts: { ...s.drafts, [id]: v as never } })); };
  return (
    <ExShell ex={ex} passed={passed} actual={actual} onSolution={() => set(ex.solution)}>
      <DemoView demo={ex.demo} symbols={symbols} vals={vals} onVals={set} />
    </ExShell>
  );
}
