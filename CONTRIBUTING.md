# Contributing to PCB 101

Contributions are welcome — whether fixing a typo, tightening an exercise check, correcting electronics explanations, or improving the simulator and UI.

## Getting started

Requires Node.js 22+.

```bash
npm ci
npm run dev      # local dev server
npm test         # runs Vitest across engine, lessons, terminology, and correctness tests
npm run build    # type-check (tsc --noEmit) and bundle dist/index.html
```

## Project layout

- `src/lessons/` — Lesson text, demos, predictions, and exercises (`module1.ts`–`module8.ts`, plus shared pin map in `gadget.ts`).
- `src/engine/` — Board model (`board.ts`) and CircuitJS1 wrapper (`engine.ts`).
- `src/nets.ts`, `src/pcb.ts` — Netlist and PCB layout exercise evaluators.
- `src/ui/` — Preact components, circuit symbols (`art.tsx`), and static diagrams (`figures.tsx`).
- `vendor/circuitjs/` — Unmodified CircuitJS1 engine files. Do not edit these manually; see `vendor/circuitjs/VERSION.md`.
- `tests/` — Automated verification for engine physics, exercise reachability/checks, quoted numbers, and first-use terminology.

## Guidelines

- Keep every exercise starting unsolved and passing with its reference solution (`npm test` checks this automatically).
- Introduce new technical terms in **bold** at first use (`tests/words.test.ts` enforces this for tracked terms).
- Add a regression test in `tests/correctness.test.ts` when fixing a physics, simulator, or grading loophole bug.
- Run `npm test` and `npm run build` before opening a pull request.

## Licence

By contributing, you agree that your contributions will be licensed under the same GPL-2.0-or-later licence as the project. See [LICENSE](LICENSE).
