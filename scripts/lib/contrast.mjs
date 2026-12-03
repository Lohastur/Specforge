/** WCAG 2.x colour contrast helpers for #rrggbb colours (zero dependencies). */

export const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export function parseHex(hex) {
  if (!HEX_COLOR.test(hex)) throw new RangeError(`expected a #rrggbb colour, got ${JSON.stringify(hex)}`);
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}

export function toHex(rgb) {
  return `#${rgb.map((c) => Math.round(Math.min(255, Math.max(0, c))).toString(16).padStart(2, '0')).join('')}`;
}

/** WCAG relative luminance in [0, 1]. */
export function relativeLuminance(hex) {
  const [r, g, b] = parseHex(hex).map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio in [1, 21]. */
export function contrastRatio(a, b) {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Linear mix of two colours: t = 0 gives `a`, t = 1 gives `b`. */
export function mix(a, b, t) {
  const ca = parseHex(a);
  const cb = parseHex(b);
  return toHex(ca.map((c, i) => c + (cb[i] - c) * t));
}

/** `color` lightened toward white just enough to reach `ratio` against `background`. */
export function readableOn(color, background, ratio = 4.5) {
  for (let step = 0; step <= 20; step++) {
    const candidate = mix(color, '#ffffff', step / 20);
    if (contrastRatio(candidate, background) >= ratio) return candidate;
  }
  return '#ffffff';
}

/**
 * Text colour for content drawn on top of `fill`. Prefers the softer `light`
 * or `dark` tones when one reaches `ratio`; otherwise falls back to pure white
 * or black, one of which always reaches at least 4.58:1 on any colour.
 */
export function textOn(fill, light = '#ffffff', dark = '#0b0a10', ratio = 4.5) {
  const soft = contrastRatio(light, fill) >= contrastRatio(dark, fill) ? light : dark;
  if (contrastRatio(soft, fill) >= ratio) return soft;
  return contrastRatio('#ffffff', fill) >= contrastRatio('#000000', fill) ? '#ffffff' : '#000000';
}
