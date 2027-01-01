import { ToolArt } from "./NavArt";
import { Icon } from "./bits";

const steps = [
  {
    label: "Read",
    art: <>
      <path d="M3 9q9-4 17 1 8-5 17-1v24q-9-4-17 1-8-5-17-1z" fill="var(--sky)" />
      <path d="M6 6q7-3 14 2 7-5 14-2v22q-7-3-14 2-7-5-14-2z" fill="white" />
      <path d="M20 8v22m-10-17 5 1m-5 5 5 1m10-6 5-1m-5 7 5-1" />
    </>,
  },
  {
    label: "Predict",
    art: <>
      <path d="M20 2v3M4 10l3 2m29-2-3 2M3 23l4-1m30 1-4-1" />
      <rect x="15" y="27" width="10" height="10" rx="4" fill="#b7a5ff" />
      <path d="M15 29c0-4-6-4-6-11a11 11 0 1 1 22 0c0 7-6 7-6 11z" fill="#ffeb7a" />
      <path d="M17 16a3 3 0 1 1 4 3l-1 1m0 4v.1" />
    </>,
  },
  {
    label: "Build",
    art: <g transform="rotate(42 20 20)">
      <path d="M16 3a9 9 0 0 0 0 16v14a4 4 0 0 0 8 0V19a9 9 0 0 0 0-16v8h-8z" fill="#64dbb2" />
      <path d="M20 32v.1" stroke-width="3.5" />
      <path d="M20 19v7" stroke="white" />
    </g>,
  },
  {
    label: "Debug",
    art: <>
      <path d="M16 10l-4-6m12 6 4-6M5 12l6 6m-8 5h8m-6 11 6-6m24-16-6 6m8 5h-8m6 11-6-6" />
      <circle cx="20" cy="14" r="7" fill="#554c83" />
      <rect x="10" y="15" width="20" height="21" rx="9" fill="#ff8274" />
      <path d="M20 16v19m-5-12h.1m9.9 5h.1" />
    </>,
  },
  {
    label: "Recap",
    art: <>
      <path d="M11 9H3q0 12 11 12m15-12h8q0 12-11 12" fill="#ffe58c" />
      <path d="M17 24v7h6v-7" fill="#ffac5f" />
      <path d="M10 5h20v10a10 10 0 1 1-20 0z" fill="var(--yellow)" />
      <path d="M15 14l4 4 6-7" stroke-width="3" />
      <rect x="11" y="31" width="18" height="5" rx="2" fill="#b7a5ff" />
    </>,
  },
];

interface Props {
  step: number;
  onStep(index: number): void;
  onBack(): void;
  onGlossary(): void;
}

export function LessonNav({ step, onStep, onBack, onGlossary }: Props) {
  return (
    <header class="bar">
      <div class="wrap">
        <button type="button" aria-label="All lessons" title="All lessons" onClick={onBack}>
          <Icon d="M20 12H4m7-7-7 7 7 7" /><span>Lessons</span>
        </button>
        <nav aria-label="Lesson steps">
          {steps.map(({ label, art }, i) => (
            <button type="button" key={label} aria-current={i === step ? "step" : undefined} onClick={() => onStep(i)}>
              <ToolArt art={art} />{label}
            </button>
          ))}
        </nav>
        <button type="button" class="bar-gloss" aria-label="Open glossary and formulas" aria-haspopup="dialog" title="Glossary" onClick={onGlossary}>
          <Icon d="M20 17H7a2.5 2.5 0 0 0 0 5h13V3H7a2.5 2.5 0 0 0-2.5 2.5v14M10 3v9l2.5-2 2.5 2V3" /><span>Glossary</span>
        </button>
      </div>
    </header>
  );
}
