import { bus, controls, gpio, mic, screen, usb } from "../lessons/gadget";

export interface BomItem {
  refs: string;
  qty: number;
  part: string;
  value: string;
  footprint: string;
  block: string;
  notes: string;
}

export const GADGET_BOM: BomItem[] = [
  { refs: "U1", qty: 1, part: "ESP32-S3-WROOM-1-N8", value: "Wi-Fi / BLE MCU", footprint: "ESP32-S3-WROOM-1", block: "MCU", notes: "Keep antenna hanging over PCB edge with copper keepout" },
  { refs: "J1", qty: 1, part: "USB-C 16-pin receptacle", value: "USB 2.0 + CC1/CC2", footprint: "USB_C_Receptacle_HRO_TYPE-C-31-M-12", block: "Power / USB", notes: "Place on board edge; connect both D+ together and both D− together" },
  { refs: "U2", qty: 1, part: "MCP73831T-2ACI/OT", value: "4.20 V Li-ion charger", footprint: "SOT-23-5", block: "Power / Charging", notes: "4.20 V termination variant; R_PROG = 4.7 kΩ (~213 mA)" },
  { refs: "U3", qty: 1, part: "AP2112K-3.3TRG1 (or XC6220B331)", value: "3.3 V LDO (≥ 600 mA)", footprint: "SOT-23-5", block: "Power / 3.3 V", notes: "Low dropout (~0.25 V) & low quiescent current" },
  { refs: "Q2", qty: 1, part: "DMG2305UX (or SI2301)", value: "P-channel MOSFET", footprint: "SOT-23", block: "Power path", notes: "Source to VSYS (gadget), Drain to BAT so body diode blocks USB backfeed" },
  { refs: "D1", qty: 1, part: "SS14 (or BAT54C / MBR120)", value: "Schottky diode (≥ 1 A)", footprint: "SMA / SOD-123", block: "Power path", notes: "Low forward drop (~0.3 V) from USB 5V to VSYS" },
  { refs: "D4", qty: 1, part: "USBLC6-2SC6", value: "USB ESD protection", footprint: "SOT-23-6", block: "Power / USB", notes: "Place right beside USB-C D+/D− pins" },
  { refs: "U4", qty: 1, part: "LSM6DS3TR-C (or BMI270)", value: "6-axis motion sensor", footprint: "LGA-14 (2.5×3 mm)", block: "Sensors", notes: "I²C (CS=3V3, SA0=3V3 → 0x6B), INT → GPIO7" },
  { refs: "U5", qty: 1, part: "INMP441 (or ICS-43434)", value: "I²S MEMS microphone", footprint: "Bottom-port LGA", block: "Audio", notes: "3.3 V only! Tie L/R to GND for left channel" },
  { refs: "J2", qty: 1, part: "ST7789 240×240 SPI display header", value: "8-pin 2.54 mm header", footprint: "PinHeader_1x08_P2.54mm", block: "Display", notes: "SPI (CS/MOSI/SCLK/DC/RST) + 3V3/GND/BL" },
  { refs: "Q1", qty: 1, part: "AO3400A (or BSS138)", value: "Logic-level N-MOSFET", footprint: "SOT-23", block: "Controls", notes: "Low-side buzzer driver with 100 kΩ gate pull-down (R6)" },
  { refs: "BZ1", qty: 1, part: "3.3 V magnetic buzzer", value: "Passive/active 3.3 V", footprint: "Buzzer_9x4.2mm", block: "Controls", notes: "Always pair with flyback diode D3 pointing back to 3V3" },
  { refs: "D3", qty: 1, part: "1N4148W (or SS14)", value: "Flyback diode", footprint: "SOD-123", block: "Controls", notes: "Cathode (stripe) to 3V3, Anode to Q1 Drain / BZ1−" },
  { refs: "D2", qty: 1, part: "Red SMD LED", value: "1.8 V, 5 mA", footprint: "0603", block: "Controls", notes: "With 330 Ω series resistor R5 on GPIO5" },
  { refs: "RV1", qty: 1, part: "10 kΩ thumbwheel / rotary pot", value: "10 kΩ linear", footprint: "Potentiometer_Bourns_PTV09A", block: "Controls", notes: "Ends on 3V3 & GND, wiper to GPIO2 (+ optional 100 nF)" },
  { refs: "SW1–SW3", qty: 3, part: "Tactile push button", value: "RESET, BOOT, User", footprint: "SW_SPST_TL3342", block: "Controls / Boot", notes: "Pull EN, GPIO0, and GPIO4 to GND when pressed" },
  { refs: "R1, R2", qty: 2, part: "Resistor 5.1 kΩ (1%)", value: "5.1 kΩ", footprint: "0603", block: "Power / USB", notes: "One dedicated resistor each on CC1 and CC2 to GND" },
  { refs: "R3", qty: 1, part: "Resistor 4.7 kΩ (1%)", value: "4.7 kΩ", footprint: "0603", block: "Power / Charging", notes: "MCP73831 PROG pin (~213 mA charge limit)" },
  { refs: "R4, R7", qty: 2, part: "Resistor 4.7 kΩ (or 2.2 kΩ)", value: "4.7 kΩ", footprint: "0603", block: "Sensors", notes: "I²C pull-ups on SDA and SCL to 3V3 (use 2.2 kΩ for 400 kHz)" },
  { refs: "R5", qty: 1, part: "Resistor 330 Ω", value: "330 Ω", footprint: "0603", block: "Controls", notes: "Status LED current limiter (~4.5 mA)" },
  { refs: "R6, R8, R9, R10", qty: 4, part: "Resistor 100 kΩ (1%)", value: "100 kΩ", footprint: "0603", block: "Power / Controls", notes: "Battery divider (2×100 kΩ), P-MOSFET gate pull-down, buzzer gate pull-down" },
  { refs: "R11, R12", qty: 2, part: "Resistor 10 kΩ", value: "10 kΩ", footprint: "0603", block: "MCU / Boot", notes: "EN and GPIO0 pull-ups to 3V3" },
  { refs: "R13, R14", qty: 2, part: "Resistor 22 Ω", value: "22 Ω", footprint: "0603", block: "Power / USB", notes: "USB D+/D− series resistors close to ESP32-S3" },
  { refs: "C1, C2", qty: 2, part: "Ceramic capacitor 4.7 µF (X5R, ≥10 V)", value: "4.7 µF", footprint: "0603", block: "Power / Charging", notes: "Charger input (5V) and output (BAT) decoupling" },
  { refs: "C3, C4, C5", qty: 3, part: "Ceramic capacitor 10 µF (X5R, ≥10 V)", value: "10 µF", footprint: "0805", block: "Power / MCU", notes: "LDO input/output and ESP32 bulk 3V3 decoupling" },
  { refs: "C6", qty: 1, part: "Ceramic capacitor 1 µF (X7R, ≥10 V)", value: "1 µF", footprint: "0603", block: "MCU / Boot", notes: "EN pin power-on reset delay (10 kΩ × 1 µF = 10 ms τ)" },
  { refs: "C7–C10", qty: 4, part: "Ceramic capacitor 100 nF (X7R, ≥16 V)", value: "100 nF", footprint: "0603", block: "Decoupling", notes: "Place right beside ESP32, motion sensor, mic, and battery divider output" },
  { refs: "J3 + BT1", qty: 1, part: "JST-PH 2-pin + protected 500 mAh LiPo", value: "3.7 V nominal (4.20 V max)", footprint: "JST_PH_S2B-PH-K_1x02_P2.00mm", block: "Power / Battery", notes: "ALWAYS verify red/black polarity with a multimeter before plugging in!" },
];

export function bomToCsv(items: BomItem[] = GADGET_BOM): string {
  const esc = (s: string | number) => {
    const str = String(s);
    return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };
  const header = ["Designators", "Qty", "Part", "Value", "Footprint", "Block", "Notes"];
  const rows = items.map(r => [r.refs, r.qty, r.part, r.value, r.footprint, r.block, r.notes].map(esc).join(","));
  return [header.join(","), ...rows].join("\n") + "\n";
}

/** Generates a valid KiCad 8 S-expression starter schematic with block frames and canonical net labels. */
export function generateStarterKicadSch(): string {
  const blocks: { title: string; x: number; y: number; w: number; h: number; nets: string[] }[] = [
    { title: "1. USB-C & ESD (J1, R1/R2 5.1k, D4)", x: 25.4, y: 25.4, w: 76.2, h: 55.88, nets: ["5V", "GND", "CC1", "CC2", "USB_P", "USB_N"] },
    { title: "2. LiPo Charger & Power Path (U2, Q2, D1)", x: 111.76, y: 25.4, w: 76.2, h: 55.88, nets: ["5V", "BAT", "VSYS", "PROG", "GND"] },
    { title: "3. 3.3V LDO & Battery Gauge (U3, R9/R10 100k)", x: 198.12, y: 25.4, w: 76.2, h: 55.88, nets: ["VSYS", "3V3", "BAT", "BAT_SENSE", "GND"] },
    { title: "4. ESP32-S3-WROOM-1 & Boot (U1, SW1/SW2, EN RC)", x: 25.4, y: 91.44, w: 121.92, h: 86.36, nets: ["3V3", "GND", "EN", "BOOT", ...Object.keys(gpio)] },
    { title: "5. Sensors, Display & Audio (U4, U5, J2)", x: 157.48, y: 91.44, w: 116.84, h: 43.18, nets: ["3V3", "GND", ...bus, "MOTION", ...screen, ...mic] },
    { title: "6. User Controls & Buzzer (RV1, SW3, D2, Q1, BZ1, D3)", x: 157.48, y: 142.24, w: 116.84, h: 35.56, nets: ["3V3", "GND", ...controls, "LED_A", "BUZZ_LOW"] },
  ];

  const lines: string[] = [
    '(kicad_sch',
    '  (version 20231120)',
    '  (generator "pcb-101")',
    '  (generator_version "1.0")',
    '  (uuid "00000000-0000-4000-8000-000000000101")',
    '  (paper "A4")',
    '  (title_block',
    '    (title "PCB 101 Pocket Gadget — Starter Schematic")',
    '    (date "2026-01-01")',
    '    (rev "0.1")',
    '    (comment 1 "Generated from PCB 101 canonical pinout (ESP32-S3)")',
    '    (comment 2 "Place symbols inside each block frame, wire to the net labels, then run ERC.")',
    '  )',
  ];

  let uid = 1;
  const nextUuid = () => `00000000-0000-4000-8000-${String(uid++).padStart(12, "0")}`;

  for (const b of blocks) {
    lines.push(
      `  (rectangle (start ${b.x} ${b.y}) (end ${(b.x + b.w).toFixed(2)} ${(b.y + b.h).toFixed(2)})`,
      '    (stroke (width 0.254) (type dash))',
      '    (fill (type none))',
      `    (uuid "${nextUuid()}")`,
      '  )',
      `  (text "${b.title}" (exclude_from_sim no) (at ${(b.x + 2.54).toFixed(2)} ${(b.y + 5.08).toFixed(2)} 0)`,
      '    (effects (font (size 2.0 2.0) bold) (justify left))',
      `    (uuid "${nextUuid()}")`,
      '  )',
    );
    b.nets.forEach((net, idx) => {
      const col = idx % 3;
      const row = Math.floor(idx / 3);
      const lx = b.x + 5.08 + col * 35.56;
      const ly = b.y + 12.7 + row * 7.62;
      if (lx < b.x + b.w - 5 && ly < b.y + b.h - 2) {
        lines.push(
          `  (label "${net}" (at ${lx.toFixed(2)} ${ly.toFixed(2)} 0) (fields_autoplaced yes)`,
          '    (effects (font (size 1.27 1.27)) (justify left bottom))',
          `    (uuid "${nextUuid()}")`,
          '  )',
        );
      }
    });
  }

  lines.push(')');
  return lines.join("\n") + "\n";
}

function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const PIN_GROUPS = [
  { name: "USB 2.0 (Fixed)", signals: usb },
  { name: "Analog (ADC1 — Wi-Fi safe)", signals: ["BAT_SENSE", "KNOB"] as const },
  { name: "Motion Sensor (I²C + INT)", signals: [...bus, "MOTION"] as const },
  { name: "Screen (SPI)", signals: screen },
  { name: "Microphone (I²S)", signals: mic },
  { name: "User Controls", signals: controls },
];

export function HardwareView({ onBack, onOpenTools }: { onBack(): void; onOpenTools(): void }) {
  return (
    <main class="tool-page">
      <div class="tool-head">
        <button class="ghost" onClick={onBack}>← Course map</button>
        <h1 class="tool-title">Build it for real</h1>
      </div>
      <p class="tool-sub">Ready to move from browser simulations to KiCad and a real board? Here is the complete Pocket Gadget reference pinout, starter schematic file, and bill of materials.</p>

      <div class="dl-grid">
        <div class="dl-card">
          <h2>Starter KiCad schematic</h2>
          <p>Pre-laid out A4 KiCad 8 sheet with all 6 block frames and canonical net labels matching the course.</p>
          <button class="btn primary" onClick={() => downloadFile("pocket-gadget.kicad_sch", generateStarterKicadSch(), "text/plain;charset=utf-8")}>
            Download pocket-gadget.kicad_sch
          </button>
        </div>
        <div class="dl-card">
          <h2>Bill of materials (BOM)</h2>
          <p>Complete parts list ({GADGET_BOM.length} line items) with footprints (0603/0805/SOT-23) and assembly notes.</p>
          <button class="btn primary" onClick={() => downloadFile("pocket-gadget-bom.csv", bomToCsv(), "text/csv;charset=utf-8")}>
            Download pocket-gadget-bom.csv
          </button>
        </div>
        <div class="dl-card">
          <h2>First power-up checklist</h2>
          <p>Step-by-step bench bring-up guide before connecting USB or a lithium cell.</p>
          <button class="btn" onClick={onOpenTools}>Open bring-up checklist →</button>
        </div>
      </div>

      <section class="calc-card">
        <h2>Canonical ESP32-S3 pinout</h2>
        <p class="calc-hint">Every signal in Modules 4–7 maps to a unique, conflict-free GPIO (avoiding ADC2, flash/PSRAM, and strapping traps).</p>
        <div class="pin-groups">
          {PIN_GROUPS.map(g => (
            <div key={g.name} class="pin-group">
              <h3>{g.name}</h3>
              <ul>
                {g.signals.map(sig => (
                  <li key={sig}><code>{gpio[sig]}</code><span>{sig}</span></li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section class="calc-card">
        <h2>Reference bill of materials</h2>
        <div class="tbl-wrap">
          <table class="data-tbl">
            <thead>
              <tr><th>Refs</th><th>Qty</th><th>Part</th><th>Footprint</th><th>Notes</th></tr>
            </thead>
            <tbody>
              {GADGET_BOM.map(row => (
                <tr key={row.refs}>
                  <td><strong>{row.refs}</strong></td>
                  <td>{row.qty}</td>
                  <td>{row.part}<br /><small>{row.value}</small></td>
                  <td><code>{row.footprint}</code></td>
                  <td>{row.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p class="warn">Always verify exact pinouts, footprint drawings, current limits, and protected battery pack specifications against your manufacturer datasheets before ordering or powering hardware.</p>
      </section>
    </main>
  );
}
