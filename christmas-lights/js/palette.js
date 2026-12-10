export const PALETTES = {
  classic: ["#e23b3b", "#2f9d4f", "#f0c14a", "#3c7ed6", "#ffe1b0"],
  warm: ["#ffd7a8", "#ffc48a", "#fff0d4", "#ffb36a"],
  icy: ["#e7f3ff", "#b9dcff", "#ffffff", "#c6f3ea"],
};

export function bulbHex(strand, index) {
  if (strand.palette === "single") return strand.color;
  const list = PALETTES[strand.palette] || PALETTES.classic;
  return list[index % list.length];
}

export function bulbBrightness(index, time, twinkle) {
  if (!twinkle) return 1;
  const phase = index * 2.399;
  const slow = 0.84 + 0.16 * Math.sin(time * 1.15 + phase);
  const blink = Math.sin(time * 2.65 + phase * 1.7);
  return slow * (blink > 0.93 ? 0.32 : 1);
}
