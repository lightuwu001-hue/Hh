/**
 * @gdt/core — Perceptual Color Science (OKLCH <-> OKLab <-> Linear RGB <-> sRGB)
 * Includes gamut-mapping, WCAG contrast, OKLab ΔE_OK distance, and 4-mode CVD simulation.
 */

import type { ColorVisionMode, CompiledColor, OklchColorValue } from '@gdt/schema';

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

interface LinearRgb {
  r: number;
  g: number;
  b: number;
}

function oklchToLinearUnclamped(l: number, c: number, hDeg: number): LinearRgb {
  const hRad = (hDeg * Math.PI) / 180;
  const a = c * Math.cos(hRad);
  const b = c * Math.sin(hRad);

  const l_ = l + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = l - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = l - 0.0894841775 * a - 1.291485548 * b;

  const l3 = l_ * l_ * l_;
  const m3 = m_ * m_ * m_;
  const s3 = s_ * s_ * s_;

  return {
    r: +4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3,
    g: -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3,
    b: -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3,
  };
}

function isInGamut({ r, g, b }: LinearRgb): boolean {
  const eps = 1e-4;
  return r >= -eps && r <= 1 + eps && g >= -eps && g <= 1 + eps && b >= -eps && b <= 1 + eps;
}

/** Preserves perceptual Lightness (L) and Hue (H) by binary-searching Chroma into sRGB gamut */
export function oklchToGamutLinear(oklch: OklchColorValue): LinearRgb {
  const l = clamp01(oklch.l);
  if (l <= 0.0001) return { r: 0, g: 0, b: 0 };
  if (l >= 0.9999) return { r: 1, g: 1, b: 1 };

  const raw = oklchToLinearUnclamped(l, Math.max(0, oklch.c), oklch.h);
  if (isInGamut(raw)) {
    return { r: clamp01(raw.r), g: clamp01(raw.g), b: clamp01(raw.b) };
  }

  let low = 0;
  let high = Math.max(0, oklch.c);
  for (let i = 0; i < 14; i++) {
    const mid = (low + high) * 0.5;
    if (isInGamut(oklchToLinearUnclamped(l, mid, oklch.h))) {
      low = mid;
    } else {
      high = mid;
    }
  }
  const mapped = oklchToLinearUnclamped(l, low, oklch.h);
  return { r: clamp01(mapped.r), g: clamp01(mapped.g), b: clamp01(mapped.b) };
}

/** IEC 61966-2-1 Linear -> sRGB transfer function */
export function linearChannelToSrgb(c: number): number {
  const v = clamp01(c);
  return v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
}

/** IEC 61966-2-1 sRGB -> Linear transfer function */
export function srgbChannelToLinear(c: number): number {
  const v = clamp01(c);
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

export function linearRgbToOklab(rgb: LinearRgb): { l: number; a: number; b: number } {
  const l = Math.cbrt(0.4122214708 * rgb.r + 0.5363325363 * rgb.g + 0.0514459929 * rgb.b);
  const m = Math.cbrt(0.2119034982 * rgb.r + 0.6806995451 * rgb.g + 0.1073969566 * rgb.b);
  const s = Math.cbrt(0.0883024619 * rgb.r + 0.2817188376 * rgb.g + 0.6299787005 * rgb.b);

  return {
    l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  };
}

/** Simulates Color Vision Deficiency in linear RGB space (Viénot / Machado matrices) */
export function simulateCvdLinear(rgb: LinearRgb, mode: ColorVisionMode): LinearRgb {
  if (mode === 'normal') return rgb;
  const { r, g, b } = rgb;
  switch (mode) {
    case 'protanopia':
      return {
        r: clamp01(0.152286 * r + 1.052583 * g - 0.204868 * b),
        g: clamp01(0.114503 * r + 0.786281 * g + 0.099216 * b),
        b: clamp01(-0.003882 * r - 0.048116 * g + 1.051998 * b),
      };
    case 'deuteranopia':
      return {
        r: clamp01(0.367322 * r + 0.860646 * g - 0.227968 * b),
        g: clamp01(0.280085 * r + 0.672501 * g + 0.047413 * b),
        b: clamp01(-0.01182 * r + 0.04294 * g + 0.968881 * b),
      };
    case 'tritanopia':
      return {
        r: clamp01(1.255528 * r - 0.076749 * g - 0.178779 * b),
        g: clamp01(-0.078411 * r + 0.930809 * g + 0.147602 * b),
        b: clamp01(0.004733 * r + 0.691367 * g + 0.3039 * b),
      };
    case 'achromatopsia': {
      const y = clamp01(0.2126 * r + 0.7152 * g + 0.0722 * b);
      return { r: y, g: y, b: y };
    }
  }
}

export function compileOklchColor(
  oklch: OklchColorValue,
  cvdMode: ColorVisionMode = 'normal',
  stripHue = false
): CompiledColor {
  const effectiveOklch: OklchColorValue = stripHue ? { ...oklch, c: 0 } : oklch;
  const baseLinear = oklchToGamutLinear(effectiveOklch);
  const linear = simulateCvdLinear(baseLinear, cvdMode);

  const sr = linearChannelToSrgb(linear.r);
  const sg = linearChannelToSrgb(linear.g);
  const sb = linearChannelToSrgb(linear.b);
  const alpha = clamp01(oklch.alpha ?? 1);

  const r255 = Math.round(sr * 255);
  const g255 = Math.round(sg * 255);
  const b255 = Math.round(sb * 255);

  const toHex = (n: number) => n.toString(16).padStart(2, '0').toUpperCase();
  const hex =
    alpha >= 0.999
      ? `#${toHex(r255)}${toHex(g255)}${toHex(b255)}`
      : `#${toHex(r255)}${toHex(g255)}${toHex(b255)}${toHex(Math.round(alpha * 255))}`;

  const rgbaCss =
    alpha >= 0.999
      ? `rgb(${r255}, ${g255}, ${b255})`
      : `rgba(${r255}, ${g255}, ${b255}, ${Number(alpha.toFixed(3))})`;

  const hdr = oklch.hdrMultiplier ?? 1;
  return {
    oklch: effectiveOklch,
    hex,
    rgbaCss,
    srgb: [sr, sg, sb, alpha],
    linear: [
      Number((linear.r * hdr).toFixed(5)),
      Number((linear.g * hdr).toFixed(5)),
      Number((linear.b * hdr).toFixed(5)),
      alpha,
    ],
  };
}

/** WCAG 2.1 relative luminance from linear RGB */
export function relativeLuminance(color: CompiledColor): number {
  const [r, g, b] = color.srgb.map(srgbChannelToLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Contrast ratio between two colors (1.0 to 21.0) */
export function contrastRatio(fg: CompiledColor, bg: CompiledColor): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/** Perceptual Euclidean distance ΔE_OK in OKLab space (~0.02 is JND, >=0.08 is clearly distinct in UI) */
export function perceptualDistanceOk(a: CompiledColor, b: CompiledColor): number {
  const labA = linearRgbToOklab({
    r: srgbChannelToLinear(a.srgb[0]),
    g: srgbChannelToLinear(a.srgb[1]),
    b: srgbChannelToLinear(a.srgb[2]),
  });
  const labB = linearRgbToOklab({
    r: srgbChannelToLinear(b.srgb[0]),
    g: srgbChannelToLinear(b.srgb[1]),
    b: srgbChannelToLinear(b.srgb[2]),
  });
  return Math.hypot(labA.l - labB.l, labA.a - labB.a, labA.b - labB.b);
}
