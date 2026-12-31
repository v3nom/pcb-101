import { modules } from "../lessons";
import { Icon, ICONS } from "./bits";

// The RC car is a separate project. Each of these stages uses its module's map colour.
const stages = [
  { id: "basics", label: "Basics", icon: "M9 17c0-3-4-3-4-8a7 7 0 1 1 14 0c0 5-4 5-4 8H9Zm1 4h4m-2-4v-6m-2-2 2 2 2-2" },
  { id: "signals", label: "Signals", icon: "M2 13h4l3-9 5 16 3-10 2 3h3" },
  { id: "parts", label: "Parts", icon: "M2 12h4m12 0h4M6 8h12v8H6zM10 8v8m4-8v8" },
  { id: "power", label: "Power", icon: "M14 2 4 14h7l-1 8 10-12h-7z" },
  { id: "digital", label: "ESP32-S3", icon: "M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3m-6 14v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3" },
  { id: "schematic-design", label: "Schematic", icon: "M8 3h8v5H8zM2 16h7v5H2zm13 0h7v5h-7zM12 8v4m-6 4v-4h12v4" },
  { id: "pcb", label: "PCB", icon: "M3 3h18v18H3zM3 9h4l3 3v2m11 1h-4l-3-3v-2m-2 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0m4-8a2 2 0 1 1-4 0 2 2 0 1 1 4 0" },
].map(stage => ({ ...stage, module: modules.find(m => m.id === stage.id)! }));

function PocketGadget() {
  return (
    <svg class="pocket-art" viewBox="0 0 128 104" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
      <g transform="rotate(10 65 52)">
        <rect x="28" y="12" width="75" height="84" rx="13" fill="#309f86" />
        <rect x="28" y="7" width="75" height="84" rx="13" fill="#64dbb2" />
        <path d="M37 67h12l9-9V48m36 27H79l-6-6V49M86 10v12" stroke="#279e80" stroke-width="2.5" />
        <path d="M39 19h53v36H39z" stroke-width="9" />
        <rect x="39" y="19" width="53" height="36" rx="2" fill="#443d78" stroke="none" />
        <path d="M43 32v-8h14" stroke="#6b64a0" />
        <path d="M53 33v5m25-5v5" stroke="#fff" stroke-width="5" />
        <path d="M61 42q4.5 6 9 0" stroke="#fff" />
        <path d="M48 42h4m27 0h4" stroke="#ff9589" />
        <circle cx="48" cy="72" r="10" fill="var(--yellow)" />
        <path d="m48 72 3-6" />
        <circle cx="81" cy="71" r="7" fill="var(--coral)" />
        <path d="M62 73v6m5-6v6" stroke-width="2.5" />
        {[[34, 14], [97, 14], [34, 84], [97, 84]].map(([x,y]) =>
          <circle key={x + "-" + y} cx={x} cy={y} r="2" fill="#fff5c3" stroke-width="1.5" />)}
      </g>
      <path d="M15 20v12m-6-6h12m94 34v9m-4.5-4.5h9" stroke="#e49a0c" />
      <circle cx="9" cy="68" r="3" fill="var(--coral)" stroke="none" />
    </svg>
  );
}

export function GadgetProgress({ done, onOpen }: { done: Record<string, string>; onOpen(id: string): void }) {
  const progress = stages.map(s => ({
    ...s, count: s.module.lessons.filter(l => done[l.id]).length, total: s.module.lessons.length,
  }));
  const completed = progress.reduce((sum, s) => sum + s.count, 0);
  const total = progress.reduce((sum, s) => sum + s.total, 0);

  return (
    <section class="gadget-prog" aria-labelledby="gadget-title">
      <div class="gp-head">
        <div>
          <h2 id="gadget-title">Your Pocket Gadget</h2>
          <p><b>{completed} of {total}</b> lessons done</p>
          <div class="gp-meter" aria-hidden="true"><div style={{ width: `${100 * completed / total}%` }} /></div>
        </div>
        <PocketGadget />
      </div>
      <ol class="gp-stages">
        {progress.map(({ module: m, label, icon, count, total }) => (
          <li key={m.id} class={m.tone}>
            <button type="button" onClick={() => onOpen(m.lessons[0].id)}
              aria-label={`${label}, ${m.title}, ${count} of ${total} lessons complete`} title={m.title}>
              <span class="gp-pad">
                <Icon d={icon} />
                {count > 0 && count < total && <span class="gp-ring" style={{ "--progress": `${100 * count / total}%` }} />}
                {count === total && <span class="gp-check"><Icon d={ICONS.tick} /></span>}
              </span>
              {label}
              <span class="gp-count">{count}/{total}</span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
