import { useState } from "preact/hooks";
import { board, part, wires, withParts } from "../engine/board";
import { solve } from "../engine/engine";
import { SHOW_HARDWARE } from "../flags";
import { later, lessons, modules } from "../lessons";
import * as store from "../store";
import { useSaved } from "./bits";
import { BoardView } from "./BoardView";

const hero = board(5, 3, [part("battery", "0,2 0,1", 3), wires("0,1 0,0 1,0"), part("switch", "1,0 2,0", 0, { name: "" }), wires("2,0 4,0 4,1"),
  part("lamp", "4,1 4,2", 100, { name: "" }), part("lamp", "3,1 3,2", 100, { name: "" }), wires("3,0 3,1"), wires("4,2 0,2")]);

function Backup() {
  const [text, setText] = useState(""), [say, setSay] = useState("");
  return (
    <details class="backup"><summary>Back up or move your progress</summary>
      <p>Your progress is saved in this browser only. Copy it to keep a backup, or paste a backup here to load it.</p>
      <textarea id="backup" rows={3} aria-label="Backup text" value={text} onInput={e => setText(e.currentTarget.value)} />
      <div class="help">
        <button type="button" onClick={async () => { const t = store.exportText(); setText(t); try { await navigator.clipboard.writeText(t); setSay("Copied."); } catch { setSay("Select the text above and copy it."); } }}>Copy my progress</button>
        <button type="button" disabled={!text.trim()} onClick={() => setSay(store.importText(text) ? "Progress loaded." : "That isn't a backup from this app.")}>Load this backup</button>
      </div>
      {say && <p role="status">{say}</p>}
    </details>
  );
}

function GadgetProgress({ done, onOpen }: { done: Record<string, string>; onOpen(id: string): void }) {
  const modDone = (idx: number) => {
    const m = modules[idx];
    const n = m.lessons.filter(l => done[l.id]).length;
    return { n, total: m.lessons.length, full: n === m.lessons.length, any: n > 0, first: m.lessons[0].id };
  };
  const blocks = [
    { label: "Basics", sub: "Ohm & Power", x: 14, y: 18, w: 94, h: 48, fill: "#fff2c2", stroke: "#d99f18", ...modDone(0) },
    { label: "Signals", sub: "Dividers & Pull-ups", x: 118, y: 18, w: 106, h: 48, fill: "#dff1ff", stroke: "#2b7fd9", ...modDone(1) },
    { label: "Parts", sub: "Caps, LED, MOSFET", x: 234, y: 18, w: 112, h: 48, fill: "#ffe2dc", stroke: "#d9503d", ...modDone(2) },
    { label: "Power", sub: "USB-C, LiPo, 3.3 V", x: 356, y: 18, w: 110, h: 48, fill: "#d8f5e5", stroke: "#1f9d6b", ...modDone(3) },
    { label: "ESP32-S3", sub: "I²C, SPI, I²S, Boot", x: 14, y: 84, w: 144, h: 52, fill: "#ece4ff", stroke: "#6c4ed9", ...modDone(4) },
    { label: "Schematic", sub: "Sensors & Controls", x: 168, y: 84, w: 144, h: 52, fill: "#ffebd8", stroke: "#d97724", ...modDone(5) },
    { label: "Routed PCB", sub: "Layout & Bring-up", x: 322, y: 84, w: 144, h: 52, fill: "#d8f3f1", stroke: "#158f88", ...modDone(6) },
  ];
  const coreDone = modules.slice(0, 7).flatMap(m => m.lessons).filter(l => done[l.id]).length;
  const coreTotal = modules.slice(0, 7).flatMap(m => m.lessons).length;
  return (
    <section class="gadget-prog" aria-label="Pocket Gadget build progress">
      <div class="gp-head">
        <h2>Your Pocket Gadget</h2>
        <span>{coreDone} of {coreTotal} core lessons complete</span>
      </div>
      <svg viewBox="0 0 480 154" class="gp-svg" role="img" aria-label={`Pocket Gadget progress: ${coreDone} of ${coreTotal} lessons done`}>
        <rect x="4" y="4" width="472" height="146" rx="14" fill="#f7f6fb" stroke="#d9d5e8" stroke-width="2" />
        {/* Traces connecting the blocks */}
        <path d="M108 42H118M224 42H234M346 42H356M411 66V75H86V84M158 110H168M312 110H322" fill="none" stroke="#c8c3dc" stroke-width="2.5" stroke-dasharray="4 3" />
        {blocks.map(b => (
          <g key={b.label} class="gp-blk" onClick={() => onOpen(b.first)} style={{ cursor: "pointer" }}>
            <rect
              x={b.x} y={b.y} width={b.w} height={b.h} rx="10"
              fill={b.full ? b.fill : b.any ? "#ffffff" : "#f2f0f8"}
              stroke={b.full || b.any ? b.stroke : "#cdc8de"}
              stroke-width={b.full ? 2.5 : 1.5}
              stroke-dasharray={b.any && !b.full ? "5 3" : undefined}
            />
            <text x={b.x + 10} y={b.y + 20} class="gp-title">{b.label}</text>
            <text x={b.x + 10} y={b.y + 35} class="gp-sub">{b.sub}</text>
            <text x={b.x + b.w - 8} y={b.y + 18} text-anchor="end" class="gp-cnt" fill={b.full ? b.stroke : "#7c7696"}>
              {b.full ? "✓" : `${b.n}/${b.total}`}
            </text>
          </g>
        ))}
      </svg>
    </section>
  );
}

export function Home({ go }: { go(id: string): void }) {
  const saved = useSaved();
  const [on, setOn] = useState(true);
  const b = withParts(hero, { SW1: { closed: on } });
  const next = lessons.find(l => !saved.done[l.lesson.id]);
  const started = Object.keys(saved.step).length > 0;
  // The pads weave left and right like a routed trace.
  const X = [26, 62];
  return (
    <div class="home">
      <header class="hero"><div class="wrap">
        <div><h1>PCB 101</h1><p>From your first circuit to a board of your own: a pocket gadget with an ESP32, battery, screen, motion sensor and buzzer.</p>
          {next ? <button type="button" class="main" onClick={() => go(next.lesson.id)}>{started ? "Continue" : "Start"}: {next.lesson.title}</button> : <p><b>You've finished every lesson.</b></p>}
        </div>
        <BoardView board={b} sol={solve(b)} symbols={saved.symbols} label="A battery, a switch and two lamps. Tap the switch." onToggle={(_, c) => setOn(c)} />
      </div></header>
      <nav class="quick-nav wrap" aria-label="Tools and reference">
        <button type="button" class="qnav-btn" onClick={() => go("workbench")}>Workbench</button>
        <button type="button" class="qnav-btn" onClick={() => go("tools")}>Calculators &amp; bring-up</button>
        <button type="button" class="qnav-btn" onClick={() => go("drills")}>Practice drills</button>
        <button type="button" class="qnav-btn" onClick={() => go("glossary")}>Glossary &amp; formulas</button>
        {SHOW_HARDWARE && <button type="button" class="qnav-btn" onClick={() => go("hardware")}>Build it for real</button>}
      </nav>
      <main class="wrap">
        <GadgetProgress done={saved.done} onOpen={go} />
        {modules.map(m => {
          const count = m.lessons.filter(l => saved.done[l.id]).length, all = m.lessons.length;
          return (
            <details key={m.id} class={`module ${m.tone}`} open={m === (next?.module ?? modules[0])}>
              <summary><h2>{m.title}</h2><span>{count === all ? "Done" : count ? `${count} of ${all} done` : `${all} lessons`}</span></summary>
              <ol class="map">{m.lessons.map((l, i) => {
                const done = !!saved.done[l.id], after = m.lessons[i + 1], x = X[i % 2], nx = X[(i + 1) % 2];
                return (
                  <li key={l.id}>
                    <svg viewBox="0 0 88 96" class="trace" aria-hidden="true">
                      {after && <path d={`M${x} 48V62L${nx} ${62 + Math.abs(nx - x)}V146`} class={done && saved.done[after.id] ? "lit" : done ? "half" : ""} />}
                      <circle cx={x} cy="48" r="15" class={done ? "pad lit" : "pad"} />
                      {done && <path d={`M${x - 6} 48.5l4.5 4.5 8 -9`} class="tick" />}
                    </svg>
                    <button type="button" onClick={() => go(l.id)}><b>{l.title}</b><span>{done ? "Done" : `${l.minutes} min`}{!done && saved.step[l.id] ? ", started" : ""}</span></button>
                  </li>
                );
              })}</ol>
            </details>
          );
        })}
        <section class="later"><h2>Ideas for the next courses</h2><ul>{later.map(a => <li key={a.title}><b>{a.title}</b><span>{a.note}</span></li>)}</ul></section>
        <Backup />
        <p class="credit">Circuits are solved by the engine from <a href="https://github.com/pfalstad/circuitjs1" target="_blank" rel="noopener">CircuitJS1</a> by Paul Falstad, Iain Sharp and others. This app is open source under the GPL, version 2 or later. The simulator teaches how circuits behave. It isn't a safety check for a real board.</p>
      </main>
    </div>
  );
}
