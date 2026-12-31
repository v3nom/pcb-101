import { useEffect, useRef, useState } from "preact/hooks";
import { lessons } from "../lessons";
import type { Block, Lesson, Question } from "../lessons/types";
import * as store from "../store";
import { ICONS, Icon, Rich, tie, useSaved } from "./bits";
import { Figure } from "./figures";
import { DemoView } from "./DemoView";
import { ExerciseView } from "./ExerciseView";
import { GlossaryView } from "./GlossaryView";

const STEPS = ["Read", "Predict", "Build", "Debug", "Recap"];

function Reading({ blocks, symbols }: { blocks: Block[]; symbols: boolean }) {
  return <>{blocks.map((b, i) => "p" in b ? <p key={i}><Rich t={b.p} /></p>
    : "h" in b ? <h2 key={i}>{b.h}</h2>
    : "formula" in b ? <div key={i} class="formula"><strong>{b.formula}</strong><span>{b.say}</span></div>
    : "warn" in b ? <p key={i} class="warn"><Rich t={b.warn} /></p>
    : "demo" in b ? <DemoView key={i} demo={b.demo} symbols={symbols} />
    : <Figure key={i} name={b.figure} />)}</>;
}

function Ask({ q, id, symbols }: { q: Question; id: string; symbols: boolean }) {
  const saved = useSaved(), pick = saved.answers[id] as number | undefined, told = pick !== undefined;
  return (
    <section class="ask">
      <h2>{tie(q.ask)}</h2>
      {q.figure && <Figure name={q.figure} />}
      {q.show?.make && <DemoView key={told ? "live" : "still"} demo={q.show} symbols={symbols} frozen={!told} />}
      <div class="options">{q.options.map((o, i) => (
        <button key={o} type="button" disabled={told} class={told ? (i === q.answer ? "right" : i === pick ? "wrong" : "rest") : ""}
          onClick={() => store.set(s => ({ answers: { ...s.answers, [id]: i } }))}>
          <span>{tie(o)}</span>{told && (i === q.answer || i === pick) && <Icon d={i === q.answer ? ICONS.tick : ICONS.cross} />}
        </button>
      ))}</div>
      {told && <div class="why" role="status"><p><b>{pick === q.answer ? "Yes." : "Not quite."}</b> <Rich t={q.why} /></p>{q.show && !q.show.make && <DemoView demo={q.show} symbols={symbols} />}
        <button type="button" class="plain" onClick={() => store.set(s => { const a = { ...s.answers }; delete a[id]; return { answers: a }; })}>Ask me again</button></div>}
    </section>
  );
}

export function LessonView({ lesson, tone, go }: { lesson: Lesson; tone: string; go(id: string | null): void }) {
  const saved = useSaved();
  const [step, setStep] = useState(() => Math.min(4, saved.done[lesson.id] ? 0 : saved.step[lesson.id] ?? 0));
  const [showGloss, setShowGloss] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const at = lessons.findIndex(l => l.lesson === lesson), next = lessons[at + 1]?.lesson;
  const open = (n: number) => {
    setStep(n);
    store.set(s => ({ step: { ...s.step, [lesson.id]: n } }));
    if (n === 4 && !store.get().done[lesson.id]) store.set(s => ({ done: { ...s.done, [lesson.id]: store.today() } }));
  };
  useEffect(() => { scrollTo(0, 0); top.current?.focus({ preventScroll: true }); }, [step]);

  const solvedId = (k: "build" | "debug") => `${lesson.id}:${k}`;
  const ready = step === 1 ? lesson.predict.every((_, i) => saved.answers[`${lesson.id}:${i}`] !== undefined)
    : step === 2 ? !!saved.solved[solvedId("build")] : step === 3 ? !!saved.solved[solvedId("debug")] : true;
  const right = lesson.predict.filter((q, i) => saved.answers[`${lesson.id}:${i}`] === q.answer).length;
  const kind = step === 2 ? "build" : "debug";

  return (
    <div class={`lesson ${tone}`}>
      <header class="bar">
        <button type="button" class="square" aria-label="All lessons" onClick={() => go(null)}><Icon d={ICONS.back} /></button>
        <nav aria-label="Lesson steps"><ol>{STEPS.map((s, i) => <li key={s}><button type="button" aria-current={i === step ? "step" : undefined} onClick={() => open(i)}>{s}</button></li>)}</ol></nav>
        <button type="button" class="bar-gloss" onClick={() => setShowGloss(true)} aria-label="Open glossary and formulas" title="Glossary"><span class="long">Glossary</span><span class="short">Aa</span></button>
      </header>
      <div ref={top} tabIndex={-1} class="top" />
      {step === 0 && <div class="field"><div class="wrap"><h1>{lesson.title}</h1><p>{lesson.board}</p></div></div>}
      <main class={`wrap step-${step}`}>
        {step === 0 && <Reading blocks={lesson.read} symbols={saved.symbols} />}
        {step === 1 && <><h1>What do you think?</h1>{lesson.predict.map((q, i) => <Ask key={i} q={q} id={`${lesson.id}:${i}`} symbols={saved.symbols} />)}</>}
        {(step === 2 || step === 3) && <ExerciseView key={kind} ex={lesson[kind]} id={solvedId(kind)} symbols={saved.symbols} onSolved={() => store.set(s => ({ solved: { ...s.solved, [solvedId(kind)]: true } }))} />}
        {step === 4 && <>
          <h1>{lesson.title}, done</h1>
          <ul class="recap">{lesson.recap.map(r => <li key={r}>{r}</li>)}</ul>
          <p>You got {right} of {lesson.predict.length} predictions right. {right === lesson.predict.length ? "Nicely done." : "The explanations are still there if you want another look."}</p>
          <h2>Go deeper in the book</h2>
          <p>In <i>Practical Electronics for Inventors</i>, fourth edition:</p>
          <ul class="book">{lesson.book.map(b => <li key={b.section}><b>{b.section}</b> {b.title}</li>)}</ul>
        </>}
      </main>
      <footer class="next"><div class="wrap">
        {step < 4 ? <button type="button" class={ready ? "main" : "main quiet"} onClick={() => open(step + 1)}>{ready ? ["Test yourself", "Build it", "Find the fault", "Finish"][step] : "Skip for now"}</button>
          : next ? <button type="button" class="main" onClick={() => go(next.id)}>Next: {next.title}</button>
          : <button type="button" class="main" onClick={() => go(null)}>Back to the map</button>}
      </div></footer>
      {showGloss && <GlossaryView onClose={() => setShowGloss(false)} onOpenLesson={id => go(id)} />}
    </div>
  );
}
