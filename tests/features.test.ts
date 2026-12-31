import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { board, part, wires } from "../src/engine/board";
import { solve } from "../src/engine/engine";
import { filterFormulas, filterTerms, FORMULAS, TERMS } from "../src/glossary";
import { lessons } from "../src/lessons";
import { gpio } from "../src/lessons/gadget";
import { Ctx } from "../src/lessons/types";
import { NetCtx } from "../src/nets";
import { PcbCtx, rotDim, type PcbExercise } from "../src/pcb";
import { makeDrill, type DrillCategory } from "../src/ui/DrillsView";
import { bomToCsv, GADGET_BOM, generateStarterKicadSch } from "../src/ui/HardwareView";
import { BRINGUP_STEPS, dividerPairs, ledCalc, nearestE12, rcCalc, toolTab, traceWidthMm } from "../src/ui/ToolsView";
import { decodeWorkbench, encodeWorkbench, KIT } from "../src/ui/WorkbenchView";
import { NAMES } from "../src/ui/ExerciseView";
import * as fmt from "../src/ui/format";
import { flatTrace } from "../src/ui/live";
import * as store from "../src/store";

const ROOT = resolve(import.meta.dirname, "..");

describe("PCB 90-degree rotation", () => {
  const ex: PcbExercise = {
    kind: "pcb", title: "t", goal: "g", cols: 12, rows: 10, can: { move: true },
    parts: [{ id: "R1", name: "R1", w: 3, h: 1, look: "small", pads: [{ n: "1", x: 0, y: 0, net: "A" }, { n: "2", x: 2, y: 0, net: "B" }] }],
    start: { at: { R1: [4, 3] }, tracks: [], vias: [] },
    checks: [], hints: [], solution: { at: { R1: [4, 3] }, tracks: [], vias: [] }, after: "",
  };

  it("swaps dimensions on 90° and 270° turns", () => {
    expect(rotDim(ex.parts[0], 0)).toEqual({ w: 3, h: 1 });
    expect(rotDim(ex.parts[0], 1)).toEqual({ w: 1, h: 3 });
    expect(rotDim(ex.parts[0], 2)).toEqual({ w: 3, h: 1 });
    expect(rotDim(ex.parts[0], 3)).toEqual({ w: 1, h: 3 });
  });

  it("rotates pads clockwise around the part box", () => {
    const c0 = new PcbCtx(ex, { at: { R1: [4, 3] }, rot: { R1: 0 }, tracks: [], vias: [] });
    const c1 = new PcbCtx(ex, { at: { R1: [4, 3] }, rot: { R1: 1 }, tracks: [], vias: [] });
    const c2 = new PcbCtx(ex, { at: { R1: [4, 3] }, rot: { R1: 2 }, tracks: [], vias: [] });
    const c3 = new PcbCtx(ex, { at: { R1: [4, 3] }, rot: { R1: 3 }, tracks: [], vias: [] });
    expect(c0.pads().map(p => [p.x, p.y])).toEqual([[4, 3], [6, 3]]);
    expect(c1.pads().map(p => [p.x, p.y])).toEqual([[4, 3], [4, 5]]);
    expect(c2.pads().map(p => [p.x, p.y])).toEqual([[6, 3], [4, 3]]);
    expect(c3.pads().map(p => [p.x, p.y])).toEqual([[4, 5], [4, 3]]);
    expect(c1.box("R1")).toEqual({ x: 4, y: 3, w: 1, h: 3 });
  });
});

describe("Antenna placement", () => {
  const exercises = lessons.find(l => l.lesson.id === "placement")!.lesson;
  for (const kind of ["build", "debug"] as const) {
    const ex = exercises[kind] as PcbExercise;
    const u1 = ex.parts.find(p => p.id === "U1")!;
    const passes = (at: [number, number], turn: number) => ex.checks[0].test(new PcbCtx(ex, { ...ex.solution, at: { ...ex.solution.at, U1: at }, rot: { U1: turn } }));

    it(`${kind}: only the edge the antenna faces counts`, () => {
      expect(u1.antenna).toBe(true);
      const middle: [number, number] = [5, 3];
      for (let turn = 0; turn < 4; turn++) {
        const { w, h } = rotDim(u1, turn);
        const edges: [number, number][] = [[middle[0], 0], [ex.cols - w, middle[1]], [middle[0], ex.rows - h], [0, middle[1]]];
        expect(edges.map(at => passes(at, turn)), `turned ${turn * 90}°`).toEqual([0, 1, 2, 3].map(side => side === turn));
        expect(passes(middle, turn)).toBe(false);
      }
    });
  }
});

describe("Glossary and formulas", () => {
  const validLessons = new Set(lessons.map(l => l.lesson.id));

  it("links every term and extracted formula to a real lesson", () => {
    expect(TERMS.length).toBeGreaterThanOrEqual(50);
    expect(FORMULAS.length).toBeGreaterThanOrEqual(7);
    for (const t of TERMS) expect(validLessons.has(t.lesson), `bad term lesson: ${t.lesson}`).toBe(true);
    for (const f of FORMULAS) expect(validLessons.has(f.lesson), `bad formula lesson: ${f.lesson}`).toBe(true);
  });

  it("filters terms and formulas cleanly", () => {
    expect(filterTerms("ldo").some(t => t.term.includes("LDO"))).toBe(true);
    expect(filterFormulas("R × C").length).toBeGreaterThanOrEqual(1);
  });
});

describe("Bench calculators and bring-up checklist", () => {
  it("picks nearest E12 values accurately", () => {
    expect(nearestE12(300)).toBe(330);
    expect(nearestE12(500)).toBe(470);
    expect(nearestE12(10000)).toBe(10000);
  });

  it("sizes LED series resistors accurately", () => {
    const res = ledCalc(3.3, 1.8, 5);
    expect(res.ideal).toBeCloseTo(300, 1);
    expect(res.standard).toBe(330);
    expect(res.actualA).toBeCloseTo(1.5 / 330, 5);
    expect(res.watts).toBeLessThan(0.02);
  });

  it("finds E12 voltage divider pairs close to target", () => {
    const pairs = dividerPairs(4.2, 2.1, 100000);
    expect(pairs.length).toBeGreaterThan(0);
    expect(pairs[0].actual).toBeCloseTo(2.1, 2);
    expect(Math.abs(pairs[0].errPct)).toBeLessThan(0.5);
  });

  it("calculates RC time constant and EN HIGH delay", () => {
    const r = rcCalc(10000, 1e-6);
    expect(r.tau).toBeCloseTo(0.01, 6);
    expect(r.tHigh).toBeCloseTo(0.01386, 4);
    expect(r.fc).toBeCloseTo(15.915, 2);
  });

  it("calculates IPC-2221 trace widths reasonably", () => {
    const outer1A = traceWidthMm(1, 10, 1, true);
    const inner1A = traceWidthMm(1, 10, 1, false);
    expect(outer1A.widthMm).toBeGreaterThan(0.2);
    expect(outer1A.widthMm).toBeLessThan(0.6);
    expect(inner1A.widthMm).toBeGreaterThan(outer1A.widthMm);
  });

  it("has unique bring-up checklist step IDs", () => {
    const ids = new Set(BRINGUP_STEPS.map(s => s.id));
    expect(ids.size).toBe(BRINGUP_STEPS.length);
  });
});

describe("Practice drills", () => {
  const cats: DrillCategory[] = ["ohm", "bands", "divider", "led", "rc", "power", "all"];

  it("generates valid 4-choice questions across all categories", () => {
    let seed = 42;
    const rng = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
    for (const cat of cats) {
      for (let i = 0; i < 6; i++) {
        const q = makeDrill(cat, rng);
        expect(q.options).toHaveLength(4);
        expect(new Set(q.options).size).toBe(4);
        expect(q.answer).toBeGreaterThanOrEqual(0);
        expect(q.answer).toBeLessThan(4);
        expect(q.prompt.length).toBeGreaterThan(10);
        expect(q.why.length).toBeGreaterThan(10);
      }
    }
  });
});

describe("Drill answers", () => {
  it("always offers four different values, each with a unit", () => {
    let seed = 7;
    const rng = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
    for (const cat of ["ohm", "bands", "divider", "led", "rc", "power"] as const) for (let i = 0; i < 2000; i++) {
      const q = makeDrill(cat, rng);
      expect(new Set(q.options).size, q.prompt).toBe(4);
      for (const o of q.options) expect(o, q.prompt).toMatch(/^[\d.]+\u00a0[munpµkMG]?[ΩAVWs]$/);
    }
  });
});

describe("Workbench", () => {
  const rc = board(6, 5, [part("battery", "0,3 0,2", 3.3), part("switch", "1,0 2,0", 0, { closed: true })],
    { gnd: [0, 4], time: { dt: 2e-3, speed: 1, restartOnClose: "SW1" } });

  it("keeps a circuit's timing in its link", () => {
    expect(decodeWorkbench(encodeWorkbench(rc, [2, 1]))!.board.time).toEqual(rc.time);
  });

  it("still opens links without timing, and ignores nonsense timing", () => {
    for (const time of [undefined, { dt: -1, speed: 1 }, { dt: 1e-3, speed: "fast" }] as never[])
      expect(decodeWorkbench(encodeWorkbench({ ...rc, time }, [2, 1]))!.board.time).toEqual({ dt: 1e-3, speed: 0.2 });
  });

  it("gives every part in the kit its own name", () => {
    const names = KIT.map(k => NAMES[k.type]);
    expect(new Set(names).size).toBe(names.length);
  });

  it("draws a flat line for a circuit that doesn't change", () => {
    const b = board(4, 4, [part("battery", "0,2 0,1", 5), wires("0,1 0,0 1,0"), part("resistor", "1,0 1,1", 1e4), part("resistor", "1,1 1,2", 1e4), wires("1,2 0,2")]);
    const t = flatTrace(solve(b), { pads: [{ at: [1, 1], label: "Middle" }], seconds: 4, volts: 9 });
    expect(t.rows.map(r => r[0])).toEqual([0, 4]);
    for (const r of t.rows) expect(r[1]).toBeCloseTo(2.5, 3);
  });

  it("saves the learner's circuit with their progress, and survives backups without one", () => {
    store.set(() => ({ bench: "abc" }));
    expect(JSON.parse(store.exportText()).bench).toBe("abc");
    expect(store.importText(JSON.stringify({ v: 1 }))).toBe(true);
    expect(store.get().bench).toBe("");
  });
});

it("never writes times in scientific notation", () => {
  expect(fmt.seconds(10000 * 10 * 1e-6 * 10)).toBe("1\u00a0s");
  expect(fmt.seconds(0.9999)).toBe("1000\u00a0ms");
});

it("opens the calculator tab a link asks for", () => {
  expect(toolTab("bringup")).toBe("bringup");
  expect(toolTab("")).toBe("resistor");
  expect(toolTab("nope")).toBe("resistor");
});

describe("Workbench serialization", () => {
  it("round-trips a board and scope pad through LZ-string encoding", () => {
    const b = board(6, 5, [
      part("battery", "0,3 0,2", 5, { name: "5 V" }),
      wires("0,2 0,0 2,0"),
      part("resistor", "2,0 2,1", 4700),
    ], { gnd: [0, 4] });
    const enc = encodeWorkbench(b, [2, 1]);
    expect(enc.length).toBeGreaterThan(10);
    const dec = decodeWorkbench(enc);
    expect(dec).not.toBeNull();
    expect(dec!.board.parts.length).toBe(b.parts.length);
    expect(dec!.scopePad).toEqual([2, 1]);
  });

  it("rejects corrupted share codes gracefully", () => {
    expect(decodeWorkbench("!!!not-valid!!!")).toBeNull();
  });
});

describe("Hardware BOM and starter KiCad schematic exports", () => {
  it("exports valid CSV with all BOM rows", () => {
    const csv = bomToCsv();
    const lines = csv.trim().split("\n");
    expect(lines[0]).toContain("Designators,Qty,Part");
    expect(lines.length).toBe(GADGET_BOM.length + 1);
  });

  it("generates balanced KiCad 8 S-expression schematic containing every canonical signal", () => {
    const sch = generateStarterKicadSch();
    expect(sch.startsWith("(kicad_sch")).toBe(true);
    let depth = 0;
    for (const ch of sch) {
      if (ch === "(") depth++;
      else if (ch === ")") depth--;
      expect(depth).toBeGreaterThanOrEqual(0);
    }
    expect(depth).toBe(0);
    for (const sig of Object.keys(gpio)) expect(sch).toContain(`(label "${sig}"`);
  });
});

describe("Live check now() readouts", () => {
  it("never returns NaN, Infinity, or undefined text across all exercises", () => {
    for (const { lesson } of lessons) {
      for (const ex of [lesson.build, lesson.debug]) {
        const vals: (string | undefined)[] = [];
        if (ex.kind === "tune") {
          for (const state of [ex.start, ex.solution])
            for (const ch of ex.checks) vals.push(ch.now?.(state));
        } else if (ex.kind === "nets") {
          for (const state of [ex.start, ex.solution]) {
            const ctx = new NetCtx(ex, state);
            for (const ch of ex.checks) vals.push(ch.now?.(ctx));
          }
        } else if (ex.kind === "pcb") {
          for (const state of [ex.start, ex.solution]) {
            const ctx = new PcbCtx(ex, state);
            for (const ch of ex.checks) vals.push(ch.now?.(ctx));
          }
        } else {
          for (const b of [ex.start, ex.solution]) {
            const ctx = new Ctx(b, solve(b));
            for (const ch of ex.checks) vals.push(ch.now?.(ctx));
          }
        }
        for (const v of vals) {
          if (v !== undefined) {
            expect(v, `${lesson.id} / ${ex.title}`).not.toMatch(/NaN|Infinity|undefined/);
            expect(v.trim().length, `${lesson.id} / ${ex.title}`).toBeGreaterThan(0);
          }
        }
      }
    }
  });
});

describe("SEO and social assets", () => {
  it("includes OG image, icons, robots.txt, sitemap.xml, and manifest", () => {
    for (const f of ["public/og.png", "public/icon-192.png", "public/icon-512.png", "public/robots.txt", "public/sitemap.xml", "public/manifest.webmanifest"]) {
      expect(existsSync(resolve(ROOT, f)), `missing ${f}`).toBe(true);
    }
  });

  it("wires Open Graph, Twitter Card, canonical URL, and JSON-LD Course schema in index.html", () => {
    const html = readFileSync(resolve(ROOT, "index.html"), "utf8");
    expect(html).toContain('property="og:image"');
    expect(html).toContain('name="twitter:card"');
    expect(html).toContain('rel="canonical"');
    expect(html).toContain('"@type": "Course"');
    expect(html).toContain("<noscript>");
  });
});
