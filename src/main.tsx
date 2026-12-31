import { render } from "preact";
import { useEffect, useState } from "preact/hooks";
import "@fontsource/nunito/latin-400.css";
import "@fontsource/nunito/latin-700.css";
import "@fontsource/nunito/latin-900.css";
import "@fontsource/nunito/latin-ext-400.css";
import "@fontsource/nunito/latin-ext-700.css";
import "@fontsource/nunito/latin-ext-900.css";
import "@fontsource/dm-mono/latin-500.css";
import "./style.css";
import { SHOW_HARDWARE } from "./flags";
import { lessons } from "./lessons";
import { Home } from "./ui/Home";
import { LessonView } from "./ui/LessonView";
import { GlossaryView } from "./ui/GlossaryView";
import { WorkbenchView } from "./ui/WorkbenchView";
import { ToolsView } from "./ui/ToolsView";
import { DrillsView } from "./ui/DrillsView";
import { HardwareView } from "./ui/HardwareView";

const DEFAULT_TITLE = "PCB 101 — Learn Electronics & PCB Design Interactively";
const DEFAULT_DESC = "Free interactive electronics and PCB design course: 37 hands-on lessons, live circuit simulator, schematic puzzles, and 2-layer PCB routing.";

const here = () => location.hash.slice(1);

function setMeta(title: string, desc: string) {
  document.title = title;
  const el = document.querySelector('meta[name="description"]');
  if (el) el.setAttribute("content", desc);
}

function App() {
  // `visit` tells two workbench links in a row apart, even when the first was edited.
  const [{ route, visit }, setNav] = useState(() => ({ route: here(), visit: 0 }));
  useEffect(() => {
    const f = () => { setNav(n => ({ route: here(), visit: n.visit + 1 })); scrollTo(0, 0); };
    addEventListener("hashchange", f);
    return () => removeEventListener("hashchange", f);
  }, []);
  const go = (to: string | null) => { location.hash = to ?? "map"; };

  const wbMatch = route === "workbench" || route.startsWith("workbench/");
  const toolsMatch = route === "tools" || route.startsWith("tools/");
  const found = lessons.find(l => l.lesson.id === route);

  useEffect(() => {
    if (wbMatch) setMeta("Free-Build Workbench — PCB 101", "Interactive 6×5 circuit sandbox with multimeter, live oscilloscope, and shareable circuit links.");
    else if (toolsMatch) setMeta("Bench Calculators & Bring-Up Checklist — PCB 101", "Resistor colour code, LED resistor, E12 voltage divider, RC delay, IPC-2221 trace width calculators, and first power-up checklist.");
    else if (route === "drills") setMeta("Quick Practice Drills — PCB 101", "Randomized electronics practice drills for Ohm's law, resistor bands, voltage dividers, LED resistors, RC timing, and LDO heat.");
    else if (route === "glossary") setMeta("Electronics Glossary & Formulas — PCB 101", "Searchable glossary of electronics and PCB design terms plus a complete formula cheat sheet.");
    else if (SHOW_HARDWARE && route === "hardware") setMeta("Build It For Real (BOM & KiCad) — PCB 101", "Pocket Gadget canonical ESP32-S3 pinout, downloadable BOM CSV, and starter KiCad 8 schematic.");
    else if (found) setMeta(`${found.lesson.title} — PCB 101`, `${found.lesson.board} (${found.module.title}, ${found.lesson.minutes} min).`);
    else setMeta(DEFAULT_TITLE, DEFAULT_DESC);
  }, [route, wbMatch, toolsMatch, found]);

  if (wbMatch) return <WorkbenchView key={visit} initial={route.startsWith("workbench/") ? route.slice(10) : undefined} onBack={() => go(null)} />;
  if (toolsMatch) return <ToolsView key={route} start={route.slice(6)} onBack={() => go(null)} />;
  if (route === "drills") return <DrillsView onBack={() => go(null)} />;
  if (route === "glossary") return <GlossaryView onBack={() => go(null)} onOpenLesson={id => go(id)} />;
  if (SHOW_HARDWARE && route === "hardware") return <HardwareView onBack={() => go(null)} onOpenTools={() => go("tools/bringup")} />;
  return found ? <LessonView key={route} lesson={found.lesson} tone={found.module.tone} go={go} /> : <Home go={go} />;
}
const root = document.getElementById("app")!;
root.textContent = "";
render(<App />, root);
