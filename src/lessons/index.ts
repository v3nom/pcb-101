import { module1 } from "./module1";
import { module2 } from "./module2";
import { module3 } from "./module3";
import { module4 } from "./module4";
import { module5 } from "./module5";
import { module6 } from "./module6";
import { module7 } from "./module7";
import { module8 } from "./module8";
export const modules = [module1, module2, module3, module4, module5, module6, module7, module8];
export const lessons = modules.flatMap(m => m.lessons.map(lesson => ({ lesson, module: m })));
/** Ideas for later courses, shown at the end of the map. */
export const later = [
  { title: "Synth toy", note: "Op-amps, filters, oscillators and sound" },
  { title: "Light that reacts", note: "Light sensors, LED drivers, infrared" },
  { title: "Reaction game without a microcontroller", note: "Logic gates, counters, the 555 timer" },
  { title: "Battery charging station", note: "Precise measuring, current control, heat" },
  { title: "Radio control mainboard", note: "Clean analog signals and a dense PCB" },
  { title: "Arcade on an FPGA", note: "Programmable logic" },
];
