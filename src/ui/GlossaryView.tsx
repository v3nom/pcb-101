import { useState } from "preact/hooks";
import { filterFormulas, filterTerms } from "../glossary";

interface Props {
  /** Present when shown as a full page. */
  onBack?: () => void;
  /** Present when shown as an in-lesson drawer overlay. */
  onClose?: () => void;
  onOpenLesson: (id: string) => void;
}

export function GlossaryView({ onBack, onClose, onOpenLesson }: Props) {
  const [tab, setTab] = useState<"terms" | "formulas">("terms");
  const [q, setQ] = useState("");
  const terms = filterTerms(q);
  const formulas = filterFormulas(q);

  const inner = (
    <div class="glossary-body">
      <div class="tool-head">
        {onBack && <button class="ghost" onClick={onBack}>← Course map</button>}
        <h1 class="tool-title">Glossary &amp; formulas</h1>
        {onClose && <button class="ghost" onClick={onClose} aria-label="Close glossary">✕ Close</button>}
      </div>

      <div class="glossary-bar">
        <input
          type="search"
          class="search-in"
          value={q}
          onInput={e => setQ((e.target as HTMLInputElement).value)}
          placeholder="Search terms, units, or formulas (e.g. LDO, I²C, τ, Ohm)…"
          aria-label="Search glossary"
        />
        <div class="seg" role="tablist">
          <button role="tab" aria-selected={tab === "terms"} class={tab === "terms" ? "on" : ""} onClick={() => setTab("terms")}>
            Terms ({terms.length})
          </button>
          <button role="tab" aria-selected={tab === "formulas"} class={tab === "formulas" ? "on" : ""} onClick={() => setTab("formulas")}>
            Formulas ({formulas.length})
          </button>
        </div>
      </div>

      {tab === "terms" ? (
        <div class="glossary-list">
          {terms.length === 0 && <p class="empty-msg">No terms match “{q}”.</p>}
          {terms.map(t => (
            <div key={t.term} class="gloss-card">
              <div class="gloss-top">
                <strong>{t.term}</strong>
                {t.aka && <span class="gloss-aka">{t.aka}</span>}
              </div>
              <p>{t.def}</p>
              <button class="gloss-link" onClick={() => { onClose?.(); onOpenLesson(t.lesson); }}>
                {t.lessonTitle} →
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div class="glossary-list">
          {formulas.length === 0 && <p class="empty-msg">No formulas match “{q}”.</p>}
          {formulas.map(f => (
            <div key={`${f.lesson}-${f.formula}`} class="gloss-card formula-card">
              <div class="formula-eq">{f.formula}</div>
              <p>{f.say}</p>
              <button class="gloss-link" onClick={() => { onClose?.(); onOpenLesson(f.lesson); }}>
                {f.lessonTitle} →
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  if (onClose) {
    return (
      <div class="modal-backdrop" role="dialog" aria-modal="true" aria-label="Glossary and formulas" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
        <div class="modal-sheet">{inner}</div>
      </div>
    );
  }
  return <main class="tool-page">{inner}</main>;
}
