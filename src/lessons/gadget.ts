/** The simultaneous assignments for our pocket gadget. Other examples (including the car) stand alone. */
export const gpio = {
  BAT_SENSE: "GPIO1", KNOB: "GPIO2", BUTTON: "GPIO4", LIGHT: "GPIO5", MOTION: "GPIO7",
  SDA: "GPIO8", SCL: "GPIO9", CS: "GPIO10", MOSI: "GPIO11", SCLK: "GPIO12", DC: "GPIO13",
  RST: "GPIO14", SCK: "GPIO15", WS: "GPIO16", SD: "GPIO17", USB_N: "GPIO19", USB_P: "GPIO20", BUZZER: "GPIO21",
} as const;

export type Signal = keyof typeof gpio;
export const usb: Signal[] = ["USB_N", "USB_P"];
export const bus: Signal[] = ["SDA", "SCL"];
export const screen: Signal[] = ["CS", "MOSI", "SCLK", "DC", "RST"];
export const mic: Signal[] = ["SCK", "WS", "SD"];
export const controls: Signal[] = ["KNOB", "BUTTON", "LIGHT", "BUZZER"];
export const pins = (signals: Signal[]) => signals.map(s => gpio[s]);
export const pinNote = (signals: Signal[]) => signals.map(s => gpio[s].slice(4) + " " + s).join(", ");
export const pinWiring = (signals: Signal[]) => signals.map(s => gpio[s] + "=" + s).join(" ");
