import type { ComponentChildren } from "preact";

export function ToolArt({ art }: { art: ComponentChildren }) {
  return (
    <svg class="tool-art" viewBox="0 0 40 40" aria-hidden="true" fill="none" stroke="currentColor"
      stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">{art}</svg>
  );
}

export const mapArt = (
  <>
    <path d="M3 14l11-4 12 4 11-4v23l-11 4-12-4-11 4z" fill="#dcf5ea" />
    <path d="M14 10v23l12 4V14z" fill="#64dbb2" />
    <path d="M8 28l3-3m8 4h3m8-3 3-3" stroke-width="2" />
    <path d="M20 24S11 16 11 11a9 9 0 1 1 18 0c0 5-9 13-9 13z" fill="#ff8274" />
    <circle cx="20" cy="11" r="3" fill="white" />
  </>
);

export const glossaryArt = (
  <g transform="rotate(-8 20 20)">
    <rect x="7" y="5" width="26" height="30" rx="4" fill="#b7a5ff" />
    <path d="M33 27H11a4 4 0 0 0 0 8h22z" fill="white" />
    <path d="M13 6v20m5-13h10m-10 5h6" />
    <path d="M21 31h6v7l-3-2-3 2z" fill="#ff8274" />
  </g>
);
