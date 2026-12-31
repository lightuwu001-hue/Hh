import { linearRgbToOklab, mergeComponentStyle, srgbChannelToLinear, type FlatTokenEntry, type ResolvedDesignSystem } from '@gdt/core';
import {
  isTokenRef,
  type CompiledColor,
  type DimensionValue,
  type DurationValue,
  type GameElevationValue,
  type GameFrameValue,
  type GameInteractionStateValue,
  type GameScrimValue,
  type GameShapeValue,
  type GameSurfaceValue,
  type MotionAccessibilityValue,
  type MotionClipValue,
  type MotionFeedbackValue,
  type MotionInputProfileValue,
  type MotionLoopValue,
  type MotionPhaseValue,
  type MotionTransitionValue,
  type OklchColorValue,
  type SpringPhysicsValue,
} from '@gdt/schema';

export function hexToOklch(
  hex: string,
  alpha = 1,
  hdrMultiplier?: number
): OklchColorValue {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? `${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`
      : clean.padEnd(6, '0').slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;

  const lr = srgbChannelToLinear(Number.isFinite(r) ? r : 0);
  const lg = srgbChannelToLinear(Number.isFinite(g) ? g : 0);
  const lb = srgbChannelToLinear(Number.isFinite(b) ? b : 0);

  const { l: L, a, b: bLab } = linearRgbToOklab({ r: lr, g: lg, b: lb });
  const C = Math.sqrt(a * a + bLab * bLab);
  let h = (Math.atan2(bLab, a) * 180) / Math.PI;
  if (h < 0) h += 360;

  return {
    l: Number(Math.max(0, Math.min(1, L)).toFixed(3)),
    c: Number(Math.max(0, Math.min(0.37, C)).toFixed(3)),
    h: Number(h.toFixed(1)),
    alpha: Number(Math.max(0, Math.min(1, alpha)).toFixed(2)),
    ...(hdrMultiplier && hdrMultiplier > 1 ? { hdrMultiplier } : {}),
  };
}

export function contrastRatio(a?: CompiledColor, b?: CompiledColor): number {
  if (!a || !b) return 1;
  const lum = (c: CompiledColor) =>
    0.2126 * Math.max(0, c.linear[0]) +
    0.7152 * Math.max(0, c.linear[1]) +
    0.0722 * Math.max(0, c.linear[2]);
  const l1 = lum(a);
  const l2 = lum(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

export function getColorHex(ds: ResolvedDesignSystem, path: string, fallback = '#1e293b'): string {
  return ds.compiledColors[path]?.hex ?? fallback;
}

export function getColorRgba(ds: ResolvedDesignSystem, path: string, fallback = '#1e293b'): string {
  return ds.compiledColors[path]?.rgbaCss ?? fallback;
}

export function getDimPx(ds: ResolvedDesignSystem, path: string, fallback = 16): number {
  const entry = ds.tokens[path];
  if (!entry || typeof entry.resolvedValue !== 'object' || entry.resolvedValue === null) return fallback;
  const v = (entry.resolvedValue as DimensionValue).value;
  return Number.isFinite(v) ? v : fallback;
}

export function parseFontFamilies(value: string): string[] {
  return value.split(',').map((name) => name.trim()).filter((name) => /^[\p{L}\p{N} _-]+$/u.test(name));
}

export function getFontStack(ds: ResolvedDesignSystem, role: 'display' | 'ui' | 'mono'): string {
  const entry = ds.tokens[`typography.family.${role}`];
  const arr = Array.isArray(entry?.resolvedValue) ? (entry.resolvedValue as string[]) : ['Pretendard', 'sans-serif'];
  return arr.map((f) => (f.includes(' ') ? `'${f}'` : f)).join(', ');
}

export function shapeInlineCss(shape?: GameShapeValue): string {
  if (!shape) return 'border-radius:6px;';
  const [tl, tr, br, bl] = shape.corners;
  const c = Math.max(0, Math.round(tl));
  const skew = shape.skewDeg ? `transform:skewX(${shape.skewDeg}deg);` : '';
  switch (shape.silhouette) {
    case 'rect':
      return `border-radius:0px;${skew}`;
    case 'rounded':
      return `border-radius:${tl}px ${tr}px ${br}px ${bl}px;${skew}`;
    case 'chamfer':
      return `clip-path:polygon(${c}px 0, 100% 0, 100% calc(100% - ${c}px), calc(100% - ${c}px) 100%, 0 100%, 0 ${c}px);${skew}`;
    case 'octagon':
      return `clip-path:polygon(${c}px 0, calc(100% - ${c}px) 0, 100% ${c}px, 100% calc(100% - ${c}px), calc(100% - ${c}px) 100%, ${c}px 100%, 0 calc(100% - ${c}px), 0 ${c}px);${skew}`;
    case 'notch':
      return `clip-path:polygon(${c}px 0%, calc(100% - ${c}px) 0%, 100% ${c}px, 100% calc(100% - ${c}px), calc(100% - ${c}px) 100%, ${c}px 100%, 0% calc(100% - ${c}px), 0% ${c}px);${skew}`;
    case 'skew':
      return `border-radius:${Math.min(8, c)}px;transform:skewX(${shape.skewDeg ?? -8}deg);`;
  }
}

export function surfacePatternCss(surface: GameSurfaceValue | undefined, lineColor?: string): string {
  if (!surface || surface.pattern.kind === 'none' || surface.pattern.opacity <= 0.005) return '';
  const op = Math.min(0.45, Math.max(0.03, surface.pattern.opacity * 1.6)).toFixed(3);
  const col = lineColor ?? `rgba(255,255,255,${op})`;
  const sp = Math.max(4, surface.pattern.spacingPx);
  switch (surface.pattern.kind) {
    case 'diagonalHatch':
      return `background-image:repeating-linear-gradient(${surface.pattern.angleDeg}deg, ${col} 0 1px, transparent 1px ${sp}px);`;
    case 'scanline':
      return `background-image:repeating-linear-gradient(180deg, ${col} 0 1px, transparent 1px ${Math.max(3, Math.round(sp * 0.5))}px);`;
    case 'arcaneGrid':
      return `background-image:linear-gradient(${col} 1px, transparent 1px), linear-gradient(90deg, ${col} 1px, transparent 1px);background-size:${sp}px ${sp}px;`;
    case 'halftone':
      return `background-image:radial-gradient(${col} 1.3px, transparent 1.3px);background-size:${sp}px ${sp}px;`;
    case 'linen':
    case 'noise':
      return `background-image:repeating-linear-gradient(0deg, ${col} 0 1px, transparent 1px ${sp}px), repeating-linear-gradient(90deg, ${col} 0 1px, transparent 1px ${sp}px);`;
    default:
      return '';
  }
}

export function formatTokenValueSummary(ds: ResolvedDesignSystem, path: string): {
  previewHtml: string;
  valueLabel: string;
  aliasLabel: string | null;
} {
  const entry: FlatTokenEntry | undefined = ds.tokens[path];
  if (!entry) return { previewHtml: '', valueLabel: '-', aliasLabel: null };
  const aliasLabel = isTokenRef(entry.rawValue) ? entry.rawValue : null;

  if (entry.type === 'color') {
    const c = ds.compiledColors[path];
    return {
      previewHtml: `<span class="tok-mini-swatch" style="background:${c?.rgbaCss ?? '#334155'};"></span>`,
      valueLabel: `${(c?.hex ?? '').toUpperCase()}`,
      aliasLabel,
    };
  }
  if (entry.type === 'dimension') {
    const d = entry.resolvedValue as DimensionValue;
    return {
      previewHtml: `<span class="tok-mini-badge">DIM</span>`,
      valueLabel: `${d.value}${d.unit}`,
      aliasLabel,
    };
  }
  if (entry.type === 'duration') {
    const d = entry.resolvedValue as DurationValue;
    return {
      previewHtml: `<span class="tok-mini-badge">DUR</span>`,
      valueLabel: `${d.value}${d.unit}`,
      aliasLabel,
    };
  }
  if (entry.type === 'fontFamily') {
    const arr = Array.isArray(entry.resolvedValue) ? (entry.resolvedValue as string[]) : [];
    return {
      previewHtml: `<span class="tok-mini-badge">FONT</span>`,
      valueLabel: arr[0] ?? 'Sans',
      aliasLabel,
    };
  }
  if (entry.type === 'fontWeight' || entry.type === 'number') {
    return {
      previewHtml: `<span class="tok-mini-badge">NUM</span>`,
      valueLabel: String(entry.resolvedValue),
      aliasLabel,
    };
  }
  if (entry.type === 'motion.spring') {
    const sp = entry.resolvedValue as SpringPhysicsValue;
    const dom = sp.domain === 'effects' || path.includes('effects') ? 'Effects' : 'Spatial';
    const b = sp.domain === 'effects' ? 0 : (sp.bounce ?? Number(Math.max(0, 1 - sp.dampingRatio).toFixed(2)));
    return {
      previewHtml: `<span class="tok-mini-badge">${dom === 'Effects' ? 'EFX' : 'SPT'}</span>`,
      valueLabel: `${sp.responseMs}ms · ζ${sp.dampingRatio.toFixed(2)} · bounce ${b.toFixed(2)}`,
      aliasLabel,
    };
  }
  if (entry.type === 'game.shape') {
    const sh = entry.resolvedValue as GameShapeValue;
    return {
      previewHtml: `<span class="tok-mini-badge">SHP</span>`,
      valueLabel: `${sh.silhouette} [${sh.corners[0]}px]`,
      aliasLabel,
    };
  }
  if (entry.type === 'game.frame') {
    const fr = entry.resolvedValue as GameFrameValue;
    return {
      previewHtml: `<span class="tok-mini-badge">FRM</span>`,
      valueLabel: `${fr.strokeWidth}px · lip ${fr.bottomLipDepth}px · ${fr.ornamentKind}`,
      aliasLabel,
    };
  }
  if (entry.type === 'game.surface') {
    const sf = entry.resolvedValue as GameSurfaceValue;
    return {
      previewHtml: `<span class="tok-mini-badge">MAT</span>`,
      valueLabel: `${sf.pattern.kind} · blur ${sf.glassBlurPx}px · sheen ${Math.round(sf.sheenIntensity * 100)}%`,
      aliasLabel,
    };
  }
  if (entry.type === 'game.elevation') {
    const el = entry.resolvedValue as GameElevationValue;
    return {
      previewHtml: `<span class="tok-mini-badge">ELV</span>`,
      valueLabel: el.opacity <= 0.001 ? 'flat (none)' : `Y${el.offsetY}px · blur ${el.hardEdge ? 0 : el.blurPx}px · α${Math.round(el.opacity * 100)}%`,
      aliasLabel,
    };
  }
  if (entry.type === 'game.scrim') {
    const sc = entry.resolvedValue as GameScrimValue;
    return {
      previewHtml: `<span class="tok-mini-badge">SCR</span>`,
      valueLabel: `dim ${Math.round(sc.dimOpacity * 100)}% · blur ${sc.blurPx}px`,
      aliasLabel,
    };
  }
  if (entry.type === 'game.interactionState') {
    const st = entry.resolvedValue as GameInteractionStateValue;
    return {
      previewHtml: `<span class="tok-mini-badge">STA</span>`,
      valueLabel: `×${st.scale.toFixed(2)} · ΔY${st.offsetYPx}px · ΔL${st.lightnessDelta >= 0 ? '+' : ''}${Math.round(st.lightnessDelta * 100)}%`,
      aliasLabel,
    };
  }
  if (entry.type === 'motion.phase') {
    const ph = entry.resolvedValue as MotionPhaseValue;
    return {
      previewHtml: `<span class="tok-mini-badge">PHS</span>`,
      valueLabel: `${ph.durationMs}ms · Y${ph.offsetYPx}px · ×${ph.scaleFrom.toFixed(2)}${ph.staggerMs > 0 ? ` · +${ph.staggerMs}ms${ph.maxTotalStaggerMs ? `/≤${ph.maxTotalStaggerMs}ms` : ''}` : ''}`,
      aliasLabel,
    };
  }
  if (entry.type === 'motion.loop') {
    const lp = entry.resolvedValue as MotionLoopValue;
    return {
      previewHtml: `<span class="tok-mini-badge">LOP</span>`,
      valueLabel: `${lp.periodMs}ms · ${lp.waveform} · amp ${Math.round(lp.amplitude * 100)}%${lp.restIntervalMs > 0 ? ` · rest ${lp.restIntervalMs}ms` : ''}`,
      aliasLabel,
    };
  }
  if (entry.type === 'motion.transition') {
    const tr = entry.resolvedValue as MotionTransitionValue;
    return {
      previewHtml: `<span class="tok-mini-badge">TRN</span>`,
      valueLabel: `${tr.topology} · 중첩 ${Math.round(tr.overlapRatio * 100)}% · ${tr.interruptPolicy}`,
      aliasLabel,
    };
  }
  if (entry.type === 'motion.feedback') {
    const fb = entry.resolvedValue as MotionFeedbackValue;
    return {
      previewHtml: `<span class="tok-mini-badge">FBK</span>`,
      valueLabel: `${fb.durationMs}ms / ${fb.secondaryDurationMs}ms · 계수 ${Math.round(fb.factor * 100)}%`,
      aliasLabel,
    };
  }
  if (entry.type === 'motion.inputProfile') {
    const ip = entry.resolvedValue as MotionInputProfileValue;
    return {
      previewHtml: `<span class="tok-mini-badge">INP</span>`,
      valueLabel: `${ip.modality} · ×${ip.motionScale.toFixed(2)} · 포커스 ${ip.focusTravelMs}ms`,
      aliasLabel,
    };
  }
  if (entry.type === 'motion.accessibility') {
    const ac = entry.resolvedValue as MotionAccessibilityValue;
    return {
      previewHtml: `<span class="tok-mini-badge">A11Y</span>`,
      valueLabel: `≤${ac.maxFlashHz.toFixed(1)}Hz · 축소 ${ac.reducedCrossfadeMs}ms · 스태거 ≤${ac.maxTotalStaggerMs}ms`,
      aliasLabel,
    };
  }
  if (entry.type === 'motion.clip') {
    const cl = entry.resolvedValue as MotionClipValue;
    const cycle = cl.durationMs + (cl.iterations === 0 ? (cl.restIntervalMs ?? 0) : 0);
    return {
      previewHtml: `<span class="tok-mini-badge">CLP</span>`,
      valueLabel: `${cl.trigger} · ${cl.domain} · ${cycle}ms · ${cl.keyframes?.length ?? 0}kf`,
      aliasLabel,
    };
  }
  if (entry.type === 'component.style') {
    const states = mergeComponentStyle(ds.tokens, entry.path)?.states ?? {};
    return {
      previewHtml: `<span class="tok-mini-badge">CMP</span>`,
      valueLabel: `상태 ${Object.keys(states).length}종 · ${Object.keys(states).join(' / ')}`,
      aliasLabel,
    };
  }
  return {
    previewHtml: `<span class="tok-mini-badge">${entry.type.slice(0, 3).toUpperCase()}</span>`,
    valueLabel: String(entry.resolvedValue ?? ''),
    aliasLabel,
  };
}

export function elevationShadowCss(el?: GameElevationValue): string {
  if (!el || (el.opacity <= 0.001 && el.offsetY === 0 && el.blurPx === 0)) return 'none';
  const blur = el.hardEdge ? 0 : el.blurPx;
  const spread = el.hardEdge ? 0 : el.spreadPx;
  return `0 ${el.offsetY}px ${blur}px ${spread}px rgba(0, 0, 0, ${el.opacity.toFixed(2)})`;
}

export function getNumberToken(ds: ResolvedDesignSystem, path: string, fallback: number): number {
  const v = ds.tokens[path]?.resolvedValue;
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}
