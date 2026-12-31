import { modules } from "../lessons";
import type { Lesson, Module } from "../lessons/types";
import type { Saved } from "../store";
import { Icon, ICONS, tie } from "./bits";
import { ModuleArt } from "./ModuleArt";

function ModuleHeading({ module: m, done }: { module: Module; done: Saved["done"] }) {
  const count = m.lessons.filter(l => done[l.id]).length, total = m.lessons.length;
  return (
    <summary>
      <h2>
        <ModuleArt id={m.id} />
        <span>{tie(m.title).replaceAll("-", "\u2011")}</span>
        <span class="module-count">
          <span class="module-meter" aria-hidden="true">
            {m.lessons.map(l => <span key={l.id} class={done[l.id] ? "lit" : ""} />)}
          </span>
          {count === total ? "Complete" : count ? `${count} of ${total} done` : `${total} lessons`}
        </span>
        <Icon d="M6 9l6 6 6-6" />
      </h2>
    </summary>
  );
}

interface PathProps {
  saved: Saved;
  next?: { module: Module; lesson: Lesson };
  go(id: string): void;
}

export function LessonPath({ saved, next, go }: PathProps) {
  return (
    <>
      {modules.map(m => (
        <details key={m.id} class={`module ${m.tone}`} open={m === (next?.module ?? modules[0])}>
          <ModuleHeading module={m} done={saved.done} />
          <ol class="map">
            {m.lessons.map((l, i) => {
              const done = !!saved.done[l.id], current = l === next?.lesson;
              const status = done ? "Done" : saved.step[l.id] != null ? "Resume" : current ? "Up next" : "";
              return (
                <li key={l.id} class={done ? "done" : ""}>
                  <button type="button" aria-current={current ? "step" : undefined} onClick={() => go(l.id)}>
                    <span class="route-pad" aria-hidden="true">
                      {/* The two trace halves meet at the edge of each row, even when titles wrap. */}
                      <svg viewBox="0 0 64 84" preserveAspectRatio="none">
                        {i > 0 && <path d="M32 0 20 12V42" class={saved.done[m.lessons[i - 1].id] ? "lit" : ""} />}
                        {i < m.lessons.length - 1 && <path d="M20 42V72L32 84" class={done ? "lit" : ""} />}
                      </svg>
                      <span>{done ? <Icon d={ICONS.tick} /> : current ? <Icon d="M8 5v14l11-7z" /> : i + 1}</span>
                    </span>
                    <span class="lesson-card">
                      <strong>{tie(l.title)}</strong>
                      <span class="lesson-meta">
                        {status && <span>{status}</span>}
                        {!done && <><Icon d="M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2" />{l.minutes} min</>}
                      </span>
                      <Icon d={current ? "M4 12h16m-7-7 7 7-7 7" : "M9 6l6 6-6 6"} />
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </details>
      ))}
    </>
  );
}
