# PCB 101

Learn electronics by building circuits, from Ohm's law to your own ESP32 board.

The course builds towards one project: a battery-powered pocket gadget with an ESP32-S3, USB-C charging, a screen, a motion sensor, a microphone, a knob and a buzzer. Every lesson teaches something that board needs.

## The book

PCB 101 is a study companion to *Practical Electronics for Inventors*, 4th edition, by Paul Scherz and Simon Monk. You can take the course without the book, but they work best together: the book explains each topic in depth, and the lessons let you try it. Every lesson ends with the sections to read next.

This is an independent project, not connected with the authors or the publisher. The lesson text, drawings and exercises are original.

## How a lesson works

1. **Read** one idea, with live circuits to play with.
2. **Predict** what a circuit will do, then see it run.
3. **Build** something that meets a goal. The app measures it, so any design that works passes.
4. **Debug** a broken one.
5. **Recap**, with book sections to read next.

There are four kinds of exercise: circuits on a touch board, wiring chips by net names, tuning settings, and placing and routing a PCB.

## The course

| | Module | Book chapters |
|---|---|---|
| 1 | Voltage, current and resistance | 2, 3 |
| 2 | Dividers, pull-ups and schematics | 2, 3, 7, 13 |
| 3 | Capacitors, LEDs and transistors | 2, 3, 4, 5, 10, 16 |
| 4 | Power: USB-C, battery and 3.3 V | 2, 3, 4, 11 |
| 5 | Digital signals and the ESP32 | 12, 13, 15, 16 |
| 6 | Drawing your own schematic | 4, 6, 7, 11, 17 |
| 7 | The circuit board | 2, 7, 11, 17 |
| 8 | Side project: how an RC car works | 3, 11, 15 |

Ideas for later courses: a synth toy, a light that reacts, a reaction game without a microcontroller, a battery charging station, a radio control mainboard, and an arcade on an FPGA.

## Run it

```bash
npm install
npm run dev      # http://localhost:5173, also reachable from your phone
npm test         # engine, plus every exercise and quoted number
npm run build    # one self-contained file: dist/index.html
```

Progress is kept in the browser's local storage.

## Where things are

| Path | What |
|---|---|
| `src/lessons/` | Lesson text and exercises. Start here to add one. |
| `src/engine/board.ts` | The board: parts sit on edges between pads |
| `src/engine/engine.ts` | Board to circuit, and results back, settled or in real time |
| `src/nets.ts` | Wiring chips by net name |
| `src/pcb.ts` | The PCB grid: tracks, vias, rules |
| `src/ui/` | Touch board, drawings and screens |
| `vendor/circuitjs/` | Unmodified CircuitJS1 engine sources, pinned to one commit |
| `tests/` | Each start must fail its checks, each solution must pass, and technical words must be explained at first use |

## Limits

The simulator teaches how circuits behave. It isn't a design check for a real board. Have someone experienced review anything with a lithium battery before you build it.

## Licence

GPL, version 2 or later. See `LICENSE`. Circuits are solved by [CircuitJS1](https://github.com/pfalstad/circuitjs1), copyright Paul Falstad, Iain Sharp and contributors.
