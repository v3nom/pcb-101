import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import type { FigureName } from "./figures";
import { ICONS, Icon, Rich, tie } from "./bits";
import { Figure } from "./figures";

/** What every exercise shares: goal, checks, help, and the bench beside them. */
export function ExShell(p: {
  ex: { title: string; goal: string; figure?: FigureName; checks: { label: string }[]; hints: string[]; after: string };
  passed: boolean[]; actual?: (string | undefined)[]; children: ComponentChildren;
  onWrong?(): void; onSolution(): void;
}) {
  const [hints, setHints] = useState(0);
  const solved = p.passed.every(Boolean);
  return (
    <div class="exercise">
      <div class="ex-text">
        <h2>{p.ex.title}</h2>
        <p class="goal"><Rich t={p.ex.goal} /></p>
        {p.ex.figure && <Figure name={p.ex.figure} />}
        <ul class="checks" aria-live="polite">{p.ex.checks.map((k, i) => (
          <li key={k.label} class={p.passed[i] ? "ok" : ""}>
            <Icon d={p.passed[i] ? ICONS.tick : "M12 12h.01"} />
            <span>{tie(k.label)}{!p.passed[i] && p.actual?.[i] && <small class="now"> — now {p.actual[i]}</small>}</span>
          </li>
        ))}</ul>
      </div>
      <div class="ex-bench">{p.children}</div>
      <div class="ex-help">
        {solved ? <div class="solved"><h3>That works!</h3><p><Rich t={p.ex.after} /></p></div> : (
          <div class="help">
            {p.onWrong && <button type="button" onClick={p.onWrong}>What's wrong?</button>}
            {hints < p.ex.hints.length ? <button type="button" onClick={() => setHints(hints + 1)}>{hints ? "Another hint" : "Give me a hint"}</button>
              : <button type="button" onClick={p.onSolution}>Show a solution</button>}
            {p.ex.hints.slice(0, hints).map(h => <p key={h} class="hint"><Rich t={h} /></p>)}
          </div>
        )}
      </div>
    </div>
  );
}
