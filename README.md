# PCB 101

[![Test](https://github.com/v3nom/pcb-101/actions/workflows/test.yml/badge.svg)](https://github.com/v3nom/pcb-101/actions/workflows/test.yml)

Learn electronics by building circuits, from Ohm's law to your own ESP32 board. It's an interactive course that runs in the browser: 37 short lessons in 8 modules, 11 to 16 minutes each.

**[Try it in your browser →](https://v3nom.github.io/pcb-101/)**

## The projects

- **Pocket gadget** (modules 1 to 7): a battery-powered ESP32-S3 device with USB-C charging, a screen, a motion sensor, a microphone, a knob and a buzzer. You start with a single lamp and end with a routed two-layer board. Every lesson teaches something that board needs.
- **RC car** (module 8): how motors, motor drivers, steering, servos and a two-cell battery pack work, from the cells to the wheels.

## The book

PCB 101 is a study companion to *Practical Electronics for Inventors*, 4th edition, by Paul Scherz and Simon Monk. You can take the course without the book, but they work best together: the book explains each topic in depth, and the lessons let you try it. Every lesson ends with the sections to read next.

This is an independent project, not connected with the authors or the publisher. The lesson text, drawings and exercises are original.

## How a lesson works

1. **Read** one idea, with live circuits to play with.
2. **Predict** what a circuit will do, then see it run.
3. **Build** something that meets a goal. The app measures it, so any design that works passes.
4. **Debug** a broken one.
5. **Recap**, with book sections to read next.

There are four kinds of exercise:

- **Circuits:** put parts on a touch board and watch the current flow.
- **Chip wiring:** join pins by giving them the same name, like net labels in KiCad.
- **Tuning:** set values until every requirement is met.
- **PCB layout:** place parts and route tracks on two layers, with vias and a ground plane.

## The course

Each lesson is listed with what you make in it.

### 1. Voltage, current and resistance

Book chapters: 2, 3

- **Current needs a loop:** switch a lamp
- **Voltage is a difference:** stack cells
- **Ohm's law:** set a current
- **Series and parallel:** make a value you don't have
- **Power and heat:** share the heat between resistors

### 2. Dividers, pull-ups and schematics

Book chapters: 2, 3, 7, 13

- **The voltage divider:** a battery gauge
- **Knobs and loading:** hook up a knob
- **Pull-ups and buttons:** a button that reads reliably
- **Reading a schematic:** build from a drawing

### 3. Capacitors, LEDs and transistors

Book chapters: 2, 3, 4, 5, 10, 16

- **A capacitor stores charge:** ride through a power gap
- **Making things wait:** an RC delay
- **Diodes and LEDs:** a status light
- **A transistor is a switch:** a lamp driver
- **MOSFETs, buzzers and kickback:** a buzzer driver

### 4. Power: USB-C, battery and 3.3 V

Book chapters: 2, 3, 4, 11

- **Getting 5 V from USB-C:** wire the socket
- **A steady 3.3 V:** a regulator with its capacitors
- **Lithium cells and charging:** a charger block
- **USB or battery?** automatic switch-over
- **How long will it last?** a week of battery life

### 5. Digital signals and the ESP32

Book chapters: 12, 13, 15, 16

- **Dimming with a switch:** smooth out PWM
- **Two wires for many chips:** an I²C motion sensor
- **Fast lanes: SPI and I²S:** an SPI screen
- **What an ESP32 needs to start:** the minimum circuit
- **Choosing pins:** a pin plan

### 6. Drawing your own schematic

Book chapters: 4, 6, 7, 11, 17

- **Reading a datasheet:** wire a chip from its datasheet
- **Knob, button, light and buzzer:** four blocks on one page
- **Putting it all together:** connect all the blocks

### 7. The circuit board

Book chapters: 2, 7, 11, 17

- **From drawing to copper:** your first tracks
- **Placing the parts:** find a home for everything
- **Two layers and vias:** untangle three lines
- **Ground, power and the antenna:** power the ESP32
- **Checks, ordering and first power-up:** set the design rules

### 8. Side project: how an RC car works

Book chapters: 3, 11, 15

- **What a motor really does:** pick a gearbox
- **Forwards and backwards:** an H-bridge
- **Speed and steering with two motors:** drive a curve
- **Steering with a servo:** trim and limit the angle
- **Powering the car:** wire everything from the cells up

## Ideas for later courses

Not built yet. Each one would cover parts of the book this course leaves out.

| Project | What it would teach |
|---|---|
| Synth toy | Op-amps, filters, oscillators and sound |
| Light that reacts | Light sensors, LED drivers, infrared |
| Reaction game without a microcontroller | Logic gates, counters, the 555 timer |
| Battery charging station | Precise measuring, current control, heat |
| Radio control mainboard | Clean analog signals and a dense PCB |
| Arcade on an FPGA | Programmable logic |

## Run it

Requires Node.js 22+.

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

## Contributing

Bug reports, lesson corrections, and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) and our [Code of Conduct](CODE_OF_CONDUCT.md).

## Limits

The simulator teaches how circuits behave. It isn't a design check for a real board. Have someone experienced review anything with a lithium battery before you build it.

## Licence

GPL, version 2 or later. See `LICENSE`. Circuits are solved by [CircuitJS1](https://github.com/pfalstad/circuitjs1), copyright Paul Falstad, Iain Sharp and contributors.
