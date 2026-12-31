// Pictures that don't move.
import type { PartType } from "../engine/board";
import { Ground, Mini } from "./art";

const SYMBOLS = [
  ["wire", "Wire"], ["battery", "Battery"], ["resistor", "Resistor"], ["lamp", "Lamp"], ["switch", "Switch"], ["button", "Button"], ["pot", "Knob (potentiometer)"],
] as const;
const SYMBOLS2 = [
  ["capacitor", "Capacitor"], ["diode", "Diode"], ["led", "LED"], ["npn", "NPN transistor"], ["nmos", "N-type MOSFET"], ["pmos", "P-type MOSFET"],
] as const;

function Symbols({ list }: { list: readonly (readonly [PartType, string])[] }) {
  return (
    <div class="symbols">
      {list.map(([t, name]) => (
        <div key={t}><Mini type={t} value={4700} symbol={false} closed={false} /><Mini type={t} value={4700} symbol closed={false} /><span>{name}</span></div>
      ))}
    </div>
  );
}

/** Divider to GPIO1, button with pull-up on GPIO4. The GPIO1 line crosses the button's line. */
function Schematic() {
  const s = { stroke: "#2b2650", "stroke-width": 3, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" } as const;
  const R = ({ x, y }: { x: number; y: number }) => <path {...s} d={`M${x} ${y}v8l10 4 -20 7 20 7 -20 7 20 7 -10 4v8`} />;
  const Vcc = ({ x, y }: { x: number; y: number }) => <g><path {...s} d={`M${x} ${y}v-12m-7 7l7 -8 7 8`} /><text x={x} y={y - 18} text-anchor="middle">3V3</text></g>;
  return (
    <figure class="schematic">
      <svg viewBox="0 0 340 262" role="img" aria-label="Schematic: R1 and R2, 10 kilohms each, divide 3.3 volts for GPIO1. R3, 10 kilohms, pulls GPIO4 up to 3.3 volts, and SW1 connects it to ground. The GPIO1 line crosses the GPIO4 line without joining it.">
        <Vcc x={70} y={42} /><path {...s} d="M70 42v8" /><R x={70} y={50} /><path {...s} d="M70 102v42" /><R x={70} y={144} /><Ground x={70} y={196} />
        <circle cx="70" cy="122" r="5" fill="#2b2650" /><path {...s} d="M70 122H262" />
        <Vcc x={200} y={42} /><path {...s} d="M200 42v8" /><R x={200} y={50} /><path {...s} d="M200 102v60" />
        <circle cx="200" cy="154" r="5" fill="#2b2650" /><path {...s} d="M200 154H262" />
        <path {...s} d="M200 162v8M200 202v-6" /><circle cx="200" cy="172" r="3.5" {...s} fill="#fff" /><circle cx="200" cy="196" r="3.5" {...s} fill="#fff" />
        <path {...s} d="M190 170v28M190 184h-9" /><path {...s} d="M200 200v6" /><Ground x={200} y={206} />
        <text x="86" y="73">R1</text><text x="86" y="90">10 kΩ</text><text x="86" y="167">R2</text><text x="86" y="184">10 kΩ</text>
        <text x="216" y="73">R3</text><text x="216" y="90">10 kΩ</text><text x="216" y="190">SW1</text>
        <path d="M262 110h56l12 12 -12 12h-56z" {...s} fill="#fff3b8" /><text x="291" y="127" text-anchor="middle">GPIO1</text>
        <path d="M262 142h56l12 12 -12 12h-56z" {...s} fill="#fff3b8" /><text x="291" y="159" text-anchor="middle">GPIO4</text>
      </svg>
    </figure>
  );
}

const INK = "#2b2650";
/** Boxes joined by arrows. A row can branch with "|". */
function Flow({ label, steps }: { label: string; steps: [string, string, string?][] }) {
  return <ol class="flow-chart" aria-label={label}>{steps.map(([a, b, tone]) => <li key={a} style={{ background: tone ?? "#e9f6ff" }}><b>{a}</b><span>{b}</span></li>)}</ol>;
}
const T = ({ x, y, children, end, mid, b, fill }: { x: number; y: number; children: string; end?: boolean; mid?: boolean; b?: boolean; fill?: string }) =>
  <text x={x} y={y} text-anchor={end ? "end" : mid ? "middle" : "start"} class={b ? "strong" : ""} style={fill ? { fill } : undefined}>{children}</text>;

function Bits({ rows, label, note }: { rows: [string, string, string][]; label: string; note?: string }) {
  // Each row: name, a pattern of 0 and 1, colour.
  const n = Math.max(...rows.map(r => r[1].length)), dx = 270 / n;
  return (
    <figure class="profile plot"><svg viewBox={`0 0 340 ${rows.length * 44 + 8}`} role="img" aria-label={label}>
      {rows.map(([name, bits, tone], i) => {
        const y = (b: string) => i * 44 + (b === "1" ? 10 : 36);
        let d = `M62 ${y(bits[0])}`;
        [...bits].forEach((b, k) => { d += `V${y(b)}H${62 + (k + 1) * dx}`; });
        return <g key={name}><T x={0} y={i * 44 + 28} b>{name}</T><path d={d} fill="none" stroke={tone} stroke-width="3.5" stroke-linejoin="round" /></g>;
      })}
    </svg>{note && <div class="key"><em>{note}</em></div>}</figure>
  );
}

/** Four samples per clock. Change SDA during SCL low, with a start and a stop around the byte and ACK. */
export function i2cWrite(address: number) {
  const bits = address.toString(2).padStart(7, "0") + "00";
  return {
    sda: "1100" + [...bits].map(b => b.repeat(4)).join("") + "00011",
    scl: "1110" + "0110".repeat(bits.length) + "00111",
  };
}
const addressWrite = i2cWrite(0x6a);

const FIGURES = {
  chargeRate: () => <Flow label="Example charge rate" steps={[
    ["Regulated CC/CV charger", "Constant current, then constant voltage", "#d5f3e2"],
    ["500 mA → 250 mAh", "Only if the cell allows this current", "#ffe9b0"],
  ]} />,
  symbols: () => <Symbols list={SYMBOLS} />,
  symbols2: () => <Symbols list={SYMBOLS2} />,
  schematic: () => <Schematic />,
  breadboard: () => (
    <figure class="schematic">
      <svg viewBox="0 0 340 168" role="img" aria-label="A breadboard with red positive and blue ground rails along the top and bottom, five-hole connected columns in the middle, and a centre trench separating the top and bottom halves">
        <rect x="12" y="10" width="316" height="148" rx="10" fill="#fbf9f3" stroke={INK} stroke-width="2.5" />
        {/* Top power rails */}
        <line x1="26" y1="24" x2="314" y2="24" stroke="#e4483b" stroke-width="2.5" opacity=".75" />
        <line x1="26" y1="36" x2="314" y2="36" stroke="#3d7ff0" stroke-width="2.5" opacity=".75" />
        <T x={18} y={28} b fill="#e4483b">+</T><T x={18} y={40} b fill="#3d7ff0">−</T>
        {/* Bottom power rails */}
        <line x1="26" y1="132" x2="314" y2="132" stroke="#e4483b" stroke-width="2.5" opacity=".75" />
        <line x1="26" y1="144" x2="314" y2="144" stroke="#3d7ff0" stroke-width="2.5" opacity=".75" />
        <T x={18} y={136} b fill="#e4483b">+</T><T x={18} y={148} b fill="#3d7ff0">−</T>
        {/* Centre trench */}
        <rect x="24" y="79" width="292" height="10" rx="3" fill="#e6e2ef" />
        {/* Highlight one connected top & bottom strip */}
        <rect x="81" y="46" width="12" height="31" rx="4" fill="#ffe9b0" stroke="#e8a90c" stroke-width="1.5" />
        <rect x="81" y="91" width="12" height="31" rx="4" fill="#d5f3e2" stroke="#1f9d6b" stroke-width="1.5" />
        {/* Columns of 5 holes */}
        {[...Array(16)].map((_, col) => {
          const x = 35 + col * 18;
          return (
            <g key={col}>
              <circle cx={x} cy={24} r="2.2" fill="#6f6a87" />
              <circle cx={x} cy={36} r="2.2" fill="#6f6a87" />
              <circle cx={x} cy={132} r="2.2" fill="#6f6a87" />
              <circle cx={x} cy={144} r="2.2" fill="#6f6a87" />
              {[0, 1, 2, 3].map(r => (
                <g key={r}>
                  <circle cx={x} cy={51 + r * 7} r="2.2" fill="#4a4470" />
                  <circle cx={x} cy={96 + r * 7} r="2.2" fill="#4a4470" />
                </g>
              ))}
            </g>
          );
        })}
        {/* Resistor bridging across the centre trench */}
        <line x1="161" y1="65" x2="161" y2="103" stroke="#8c87a3" stroke-width="3" />
        <rect x="155" y="72" width="12" height="24" rx="4" fill="#f3d6a2" stroke="#c79f5e" stroke-width="1.5" />
        <line x1="156" y1="78" x2="166" y2="78" stroke="#8a4b2a" stroke-width="2.5" />
        <line x1="156" y1="84" x2="166" y2="84" stroke="#1d1a26" stroke-width="2.5" />
        <line x1="156" y1="90" x2="166" y2="90" stroke="#f58a1f" stroke-width="2.5" />
        {/* Labels */}
        <T x={100} y={64}>connected inside</T>
        <T x={175} y={88}>centre trench</T>
      </svg>
    </figure>
  ),
  usbc: () => (
    <figure class="schematic"><svg viewBox="0 0 340 170" role="img" aria-label="Simplified USB-C socket with CC1 and CC2 each going through their own 5.1 kilohm resistor to ground">
      <rect x="14" y="22" width="112" height="138" rx="26" fill="#e3e6ee" stroke={INK} stroke-width="3" /><rect x="34" y="42" width="72" height="86" rx="16" fill="#fff" stroke={INK} stroke-width="2" />
      <T x={70} y={90} mid b>USB-C</T>
      {[["VBUS (5 V)", 40, "#ff5d4d"], ["CC1", 66, "#e8a90c"], ["CC2", 92, "#e8a90c"], ["D+", 113, "#3d7ff0"], ["D−", 132, "#3d7ff0"], ["GND", 150, INK]].map(([t, y, c]) => <g key={t as string}><path d={`M126 ${y}H${t === "CC1" || t === "CC2" ? 200 : 236}`} stroke={c as string} stroke-width="4" /><T x={t === "CC1" || t === "CC2" ? 134 : 242} y={(y as number) + (t === "CC1" || t === "CC2" ? -5 : 5)}>{t as string}</T></g>)}
      {[66, 92].map(y => <g key={y}><rect x="200" y={y - 8} width="50" height="16" rx="4" fill="#f3d6a2" stroke={INK} stroke-width="2" /><path d={`M250 ${y}H282v6m-9 0h18m-14 5h10`} stroke={INK} stroke-width="2.5" fill="none" /><T x={225} y={y + 5} mid>5.1 k</T></g>)}
    </svg></figure>
  ),
  i2c: () => <Bits label="I2C: a start, seven address bits, a read or write bit and an acknowledge" note="Start, then the address 1101010, then 0 for “write”, then the sensor pulls SDA low to say “I'm here”"
    rows={[["SDA", addressWrite.sda, "#ff5d4d"], ["SCL", addressWrite.scl, "#3d8bfd"]]} />,
  spi: () => <Bits label="SPI: chip select goes low, then one data bit per clock tick" note="CS goes LOW to pick the screen, then one bit is sent per clock tick"
    rows={[["CS", "110000000000000000000011", "#1f9d6b"], ["SCLK", "000010101010101010100000", "#3d8bfd"], ["MOSI", "000110011110000110000000", "#ff5d4d"]]} />,
  servo: () => <Bits label="Servo pulses of 1, 1.5 and 2 milliseconds, repeated every 20 milliseconds" note="Pulse width sets the angle. A new pulse comes every 20 ms (gaps shortened here)."
    rows={[["Left", "0011000000000011000000", "#3d8bfd"], ["Middle", "0011100000000011100000", "#1f9d6b"], ["Right", "0011110000000011110000", "#ff5d4d"]]} />,
  datasheet: () => (
    <div class="sheet"><b>Motion sensor, short version of its datasheet</b><table><tbody>
      {[["Supply voltage (VDD, VDDIO)", "1.7 to 3.6 V"], ["Never exceed, any pin", "VDDIO + 0.3 V"], ["Current while measuring", "0.6 mA"], ["CS", "HIGH selects I²C, LOW selects SPI"], ["SA0", "LOW: address 0x6A. HIGH: address 0x6B"], ["INT", "Output. Goes HIGH when something happens"], ["Recommended", "100 nF from VDD to GND, close to the pin"]].map(([a, b]) => <tr key={a}><th scope="row">{a}</th><td>{b}</td></tr>)}
    </tbody></table></div>
  ),
  pinmap: () => (
    <div class="sheet"><b>ESP32-S3 pins, short version</b><table><tbody>
      {[["GPIO1 to 10", "Can measure voltage, always"], ["GPIO11 to 20", "Can measure voltage, but not reliably with Wi-Fi on"], ["GPIO19, 20", "USB data"], ["GPIO0, 3, 45, 46", "Read at start-up. Avoid, or be careful"], ["GPIO26 to 32", "Used by the chip's own memory"], ["GPIO35 to 37", "Used by extra memory on some modules"], ["All others", "Free for anything digital"]].map(([a, b]) => <tr key={a}><th scope="row">{a}</th><td>{b}</td></tr>)}
    </tbody></table></div>
  ),
  power: () => <Flow label="Power through the gadget" steps={[["USB-C", "5 V to charger and power path", "#ffd9d3"], ["Charger", "fills the cell gently", "#ffe9b0"], ["Lithium cell", "3 to 4.2 V", "#ffe9b0"], ["Power path", "picks USB or battery", "#e3f3ff"], ["Regulator", "3.3 V above dropout", "#d5f3e2"], ["Everything else", "ESP32, screen, sensors", "#ece6ff"]]} />,
  blocks: () => <Flow label="Blocks of the gadget" steps={[["Power", "USB-C, charger, cell, regulator", "#ffd9d3"], ["ESP32-S3", "runs the program", "#d5f3e2"], ["Motion sensor", "I²C, two wires", "#e3f3ff"], ["Screen", "SPI, five wires", "#ece6ff"], ["Microphone", "I²S, three wires", "#ffe9b0"], ["Knob, buttons, light, buzzer", "one pin each", "#ffdfc2"]]} />,
  carpower: () => <Flow label="Power through the car" steps={[["Protected 2S pack", "Inside: two cells, 8.4 V full", "#ffe9b0"], ["Internal fuse", "protects against excess current", "#ffd9d3"], ["Internal protection", "guards each cell", "#ffd9d3"], ["P-MOSFET switch", "a tiny switch controls it", "#e3f3ff"], ["Step-down", "makes 5 V", "#d5f3e2"], ["ESP32 board, driver, servo", "5 V board input only", "#ece6ff"]]} />,
  stack: () => (
    <figure class="schematic"><svg viewBox="0 0 340 190" role="img" aria-label="Cross-section of a two-layer board: solder mask, front copper, fibreglass core, back copper, solder mask, with a via through it">
      {[["Solder mask", 34, 10, "#7fd0ae"], ["Front copper", 44, 14, "#e4483b"], ["Fibreglass, 1.5 mm", 58, 62, "#f2e3b8"], ["Back copper", 120, 14, "#3d7ff0"], ["Solder mask", 134, 10, "#7fd0ae"]].map(([t, y, h, c], i) => <g key={i}><rect x="10" y={y as number} width="190" height={h as number} fill={c as string} /><T x={212} y={(y as number) + (h as number) / 2 + 5}>{t as string}</T></g>)}
      <rect x="96" y="34" width="24" height="110" fill="#ecbb45" /><rect x="102" y="34" width="12" height="110" fill="#fff" /><T x={108} y={164} mid b>via</T>
      <rect x="28" y="24" width="40" height="22" rx="3" fill="#ecbb45" /><T x={48} y={18} mid b>pad</T>
    </svg></figure>
  ),
  footprint: () => (
    <figure class="schematic"><svg viewBox="0 0 340 130" role="img" aria-label="A resistor and its footprint: two copper pads with an outline and a name">
      <g><rect x="40" y="46" width="84" height="38" rx="3" fill="#33304a" /><rect x="40" y="46" width="16" height="38" fill="#c9cede" /><rect x="108" y="46" width="16" height="38" fill="#c9cede" /><T x={82} y={70} mid fill="#fff" b>103</T><T x={82} y={114} mid>The part</T></g>
      <g><rect x="206" y="42" width="30" height="46" rx="4" fill="#ecbb45" /><rect x="272" y="42" width="30" height="46" rx="4" fill="#ecbb45" /><path d="M244 40h20M244 90h20" stroke={INK} stroke-width="3" /><T x={254} y={30} mid b>R1</T><T x={254} y={114} mid>Its footprint</T></g>
    </svg></figure>
  ),
  antenna: () => (
    <figure class="schematic"><svg viewBox="0 0 340 170" role="img" aria-label="ESP32 module with its antenna hanging over the board edge, and ground copper kept away from it">
      <rect x="10" y="56" width="320" height="104" rx="8" fill="#cfe0fb" stroke="#8fc7b0" stroke-width="3" /><rect x="76" y="50" width="188" height="16" fill="#fff" />
      <rect x="110" y="14" width="120" height="120" rx="6" fill="#e8e6f0" stroke={INK} stroke-width="2.5" /><path d="M124 40V24h14v14h14V24h14v14h14V24h14v14h14V24" fill="none" stroke="#e4a11b" stroke-width="4" />
      <rect x="122" y="58" width="96" height="66" rx="4" fill="#c9cede" /><T x={170} y={95} mid b>ESP32-S3</T><T x={240} y={32}>antenna, over</T><T x={240} y={48}>the edge</T><T x={50} y={120} mid>ground</T><T x={290} y={120} mid>ground</T>
    </svg></figure>
  ),
  mixing: () => (
    <div class="sheet"><b>Steering with two motors</b><table><tbody>
      {[["Straight on", "left 100%, right 100%"], ["Gentle right", "left 100%, right 50%"], ["Turn on the spot", "left 100%, right −100%"], ["Backwards", "left −100%, right −100%"]].map(([a, b]) => <tr key={a}><th scope="row">{a}</th><td>{b}</td></tr>)}
    </tbody></table></div>
  ),
};
export type FigureName = keyof typeof FIGURES;
export const Figure = ({ name }: { name: FigureName }) => FIGURES[name]();
