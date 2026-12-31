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
import { lessons } from "./lessons";
import { Home } from "./ui/Home";
import { LessonView } from "./ui/LessonView";

const here = () => location.hash.slice(1);
function App() {
  const [id, setId] = useState(here);
  useEffect(() => {
    const f = () => { setId(here()); scrollTo(0, 0); };
    addEventListener("hashchange", f);
    return () => removeEventListener("hashchange", f);
  }, []);
  const go = (to: string | null) => { location.hash = to ?? "map"; };
  const found = lessons.find(l => l.lesson.id === id);
  return found ? <LessonView key={id} lesson={found.lesson} tone={found.module.tone} go={go} /> : <Home go={go} />;
}
const root = document.getElementById("app")!;
root.textContent = "";
render(<App />, root);
