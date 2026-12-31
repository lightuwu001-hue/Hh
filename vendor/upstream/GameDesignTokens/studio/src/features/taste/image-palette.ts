/**
 * @gdt/studio — Client-Side Reference Image Downscaler & Dominant Palette Sampler
 * Samples dominant OKLCH colors + average luminance from uploaded reference images
 * so Stage 01 drafts immediately ground themselves in the user's actual visual references,
 * while also saving clean resized copies to gdt-workspace/references/ for AI CLI / MCP agents.
 */

import type { OklchColorValue } from '@gdt/schema';
import { hexToOklch } from '../../shared/token-style.js';

export interface AnalyzedReferenceImage {
  dataUrl: string;
  extractedHexes: string[];
  extractedOklch: OklchColorValue[];
  luminance: number;
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function colorDistSq(a: [number, number, number], b: [number, number, number]): number {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return dr * dr + dg * dg + db * db;
}

export async function analyzeReferenceImageFile(file: File): Promise<AnalyzedReferenceImage> {
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Failed to decode image'));
    el.src = rawUrl;
  });

  // 1. Produce crisp high-res workspace copy (max 1600px on longest side so 1-2px UI borders/bevels stay sharp)
  const maxDim = 1600;
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const outW = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
  const outH = Math.max(1, Math.round((img.naturalHeight || 1) * scale));

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const outCtx = outCanvas.getContext('2d');
  outCtx?.drawImage(img, 0, 0, outW, outH);
  const dataUrl = outCanvas.toDataURL('image/png');

  // 2. Sample 48x48 grid for dominant color quantization + luminance
  const sampleSize = 48;
  const sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = sampleSize;
  sampleCanvas.height = sampleSize;
  const sCtx = sampleCanvas.getContext('2d');
  if (!sCtx) {
    return { dataUrl, extractedHexes: [], extractedOklch: [], luminance: 0.3 };
  }
  sCtx.drawImage(img, 0, 0, sampleSize, sampleSize);
  const pixels = sCtx.getImageData(0, 0, sampleSize, sampleSize).data;

  // Quantize into 5-bit buckets (32x32x32)
  const buckets = new Map<number, { r: number; g: number; b: number; count: number }>();
  let lumSum = 0;
  let lumCount = 0;

  for (let i = 0; i < pixels.length; i += 4) {
    const a = pixels[i + 3]!;
    if (a < 128) continue;
    const r = pixels[i]!;
    const g = pixels[i + 1]!;
    const b = pixels[i + 2]!;
    const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    lumSum += lum;
    lumCount += 1;

    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const cur = buckets.get(key);
    if (cur) {
      cur.r += r;
      cur.g += g;
      cur.b += b;
      cur.count += 1;
    } else {
      buckets.set(key, { r, g, b, count: 1 });
    }
  }

  const ranked = [...buckets.values()]
    .map((b) => {
      const rgb: [number, number, number] = [b.r / b.count, b.g / b.count, b.b / b.count];
      const max = Math.max(...rgb);
      const min = Math.min(...rgb);
      const sat = max > 0 ? (max - min) / max : 0;
      return { rgb, count: b.count, sat };
    })
    .sort((a, b) => b.count * (1 + b.sat * 1.4) - a.count * (1 + a.sat * 1.4));

  const picked: [number, number, number][] = [];
  for (const item of ranked) {
    if (picked.length >= 5) break;
    if (picked.every((p) => colorDistSq(p, item.rgb) > 2200)) {
      picked.push(item.rgb);
    }
  }

  const extractedHexes = picked.map(([r, g, b]) => rgbToHex(r, g, b));
  const extractedOklch = extractedHexes.map((hex) => hexToOklch(hex));
  const luminance = lumCount > 0 ? Number((lumSum / lumCount).toFixed(3)) : 0.3;

  return {
    dataUrl,
    extractedHexes,
    extractedOklch,
    luminance,
  };
}
