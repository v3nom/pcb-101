import { SHOW_HARDWARE } from "../flags";
import { Icon } from "./bits";
import { ToolArt, glossaryArt, mapArt } from "./NavArt";

const shortcuts = [
  {
    route: "workbench", label: "Workbench", short: "Bench",
    art: <>
      <path d="M8 29v4m23-4v4" stroke-width="4" />
      <rect x="2" y="6" width="36" height="24" rx="5" fill="var(--sky)" />
      <rect x="6" y="10" width="21" height="16" rx="2" fill="#443d78" />
      <path d="M8 19h4l3-6 3 10 3-6h4" stroke="#76f3bf" />
      <circle cx="32.5" cy="14" r="2.5" fill="var(--yellow)" />
      <path d="M32.5 21v3" />
    </>,
  },
  {
    route: "tools", label: "Calculators", short: "Calc", title: "Calculators & bring-up",
    art: <g transform="rotate(8 20 20)">
      <rect x="7" y="3" width="26" height="34" rx="5" fill="var(--yellow)" />
      <rect x="11" y="7" width="18" height="9" rx="2" fill="white" />
      <path d="M22 11v1m3-2v2" />
      <path d="M13 21h1m5 0h1m-7 5h1m5 0h1m-7 5h1m5 0h1m6-10h1" stroke-width="3" />
      <rect x="25" y="25" width="4" height="7" rx="1.5" fill="var(--coral)" />
    </g>,
  },
  {
    route: "drills", label: "Practice", title: "Practice drills",
    art: <>
      <circle cx="18" cy="22" r="15" fill="#ff8274" />
      <circle cx="18" cy="22" r="10" fill="white" />
      <circle cx="18" cy="22" r="4" fill="var(--coral)" />
      <path d="M18 22 33 7" />
      <path d="M27 13V8l6-6v5h5l-6 6z" fill="var(--yellow)" />
    </>,
  },
  {
    route: "glossary", label: "Glossary", title: "Glossary & formulas",
    art: glossaryArt,
  },
  {
    route: "hardware", label: "Build it for real", short: "Build",
    art: <g transform="rotate(8 20 20)">
      <rect x="3" y="6" width="34" height="28" rx="4" fill="#64dbb2" />
      <path d="M3 19h9m11 1h7l3-3h4M16 7v7m4-7v7m-4 12v7m4-7v7" />
      <rect x="12" y="14" width="12" height="12" rx="2" fill="#443d78" />
      <path d="M16 18h1" stroke="white" />
      <circle cx="30" cy="12" r="2.5" fill="var(--yellow)" />
      <circle cx="30" cy="27" r="2.5" fill="var(--yellow)" />
    </g>,
  },
].filter(({ route }) => route !== "hardware" || SHOW_HARDWARE);

export function QuickNav({ go }: { go(id: string): void }) {
  return (
    <nav class="quick-nav wrap" aria-label="Tools and reference">
      {shortcuts.map(({ route, label, title, art }) => (
        <button key={route} type="button" class={route === "hardware" ? "hardware-link" : undefined}
          onClick={() => go(route)} title={title} aria-label={title}>
          <ToolArt art={art} />
          {label}
          {route === "hardware" && <Icon d="M4 12h16m-7-7 7 7-7 7" />}
        </button>
      ))}
    </nav>
  );
}

const destinations = [
  {
    route: "map", label: "Course map", short: "Map",
    art: mapArt,
  },
  ...shortcuts,
];

export function ToolNav({ route }: { route: string }) {
  const section = route.split("/")[0];
  return (
    <nav class="tool-nav no-print" aria-label="Course map and tools">
      <div>
        {destinations.map(({ route: id, label, short, art }) => (
          <a key={id} href={`#${id === section ? route : id}`} aria-current={id === section ? "page" : undefined}
            aria-label={label} title={label}>
            <ToolArt art={art} />
            <span class="nav-label">{label}</span>
            <span class="nav-short">{short ?? label}</span>
          </a>
        ))}
      </div>
    </nav>
  );
}
