const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const hex = (c) => "#" + c.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, "0")).join("");
const lum = (h) => { const [r, g, b] = rgb(h).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
export const inkOn = (bg, dark = "#111111") => (contrast(bg, "#ffffff") >= contrast(bg, dark) ? "#ffffff" : dark);
/** The same colour, moved round the colour wheel. */
export function turnHue(h, degrees) {
  const [r, g, b] = rgb(h), max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2, s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  const at = d ? (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 : 0, q = (((at + degrees) % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * Math.min(0.8, Math.max(s, 0.55)), x = c * (1 - Math.abs(((q / 60) % 2) - 1)), m = l - c / 2;
  return hex([[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][Math.floor(q / 60) % 6].map((v) => v + m));
}
