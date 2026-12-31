// The only file that touches CircuitJS internals. Everything else goes through engine.ts.
import { SimulationManager } from "../../vendor/circuitjs/ts/SimulationManager";
import { CircuitElm } from "../../vendor/circuitjs/ts/CircuitElm";
import { CirSim } from "../../vendor/circuitjs/ts/CirSim";
import { ResistorElm } from "../../vendor/circuitjs/ts/ResistorElm";
import { VoltageElm } from "../../vendor/circuitjs/ts/VoltageElm";
import { WireElm } from "../../vendor/circuitjs/ts/WireElm";
import { GroundElm } from "../../vendor/circuitjs/ts/GroundElm";
import { CapacitorElm } from "../../vendor/circuitjs/ts/CapacitorElm";
import { InductorElm } from "../../vendor/circuitjs/ts/InductorElm";
import { DiodeElm } from "../../vendor/circuitjs/ts/DiodeElm";
import { DiodeModel } from "../../vendor/circuitjs/ts/DiodeModel";
import { TransistorElm } from "../../vendor/circuitjs/ts/TransistorElm";
import { MosfetElm } from "../../vendor/circuitjs/ts/MosfetElm";
import { Point } from "../../vendor/circuitjs/ts/Point";
import { StringTokenizer } from "../../vendor/circuitjs/ts/StringTokenizer";

/** A small Schottky diode: about 0.3 V at 100 mA, and little leakage. */
DiodeModel.getModelWithName("default");
DiodeModel.addDefaultModel("pcb101-schottky", new DiodeModel(1e-6, 0.2, 1.02, 40, "Schottky"));

/** A current source whose value can change at every step. */
class DrawElm extends CircuitElm {
  constructor(x1, y1, x2, y2) { super(x1, y1, x2, y2, 0); this.amps = 0; }
  stamp() { CircuitElm.sim.stampRightSide(this.nodes[0]); CircuitElm.sim.stampRightSide(this.nodes[1]); }
  doStep() { CircuitElm.sim.stampCurrentSource(this.nodes[0], this.nodes[1], this.amps); this.current = this.amps; }
  getCurrent() { return this.amps; }
}
export { SimulationManager, CircuitElm, CirSim, ResistorElm, VoltageElm, WireElm, GroundElm, CapacitorElm, InductorElm, DiodeElm, TransistorElm, MosfetElm, DrawElm, Point, StringTokenizer };
