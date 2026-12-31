/**
 * @gdt/renderer-web — Parametric Game Silhouette, Frame Ornament, Surface Pattern, Dual-Encoding & Glyph Compiler
 */

import type {
  DualEncodedSemanticValue,
  GameFrameValue,
  GameShapeValue,
  GameSurfaceValue,
  InputGlyphMode,
} from '@gdt/schema';

/** Compiles GameShapeValue into CSS clip-path / border-radius / skew style properties */
export function compileShapeCss(shape?: GameShapeValue): {
  clipPath?: string;
  borderRadius?: string;
  transformSkew?: string;
} {
  if (!shape) return { borderRadius: '8px' };
  const [tl, tr, br, bl] = shape.corners;
  const skew = shape.skewDeg ? `skewX(${shape.skewDeg}deg)` : undefined;

  if (shape.silhouette === 'rect') {
    return { borderRadius: '0px', transformSkew: skew };
  }
  if (shape.silhouette === 'rounded' || shape.silhouette === 'skew') {
    return {
      borderRadius: `${tl}px ${tr}px ${br}px ${bl}px`,
      transformSkew: skew,
    };
  }
  if (shape.silhouette === 'chamfer' || shape.silhouette === 'octagon') {
    const c0 = tl;
    const c1 = tr;
    const c2 = br;
    const c3 = bl;
    return {
      clipPath: `polygon(${c0}px 0%, calc(100% - ${c1}px) 0%, 100% ${c1}px, 100% calc(100% - ${c2}px), calc(100% - ${c2}px) 100%, ${c3}px 100%, 0% calc(100% - ${c3}px), 0% ${c0}px)`,
      transformSkew: skew,
    };
  }
  if (shape.silhouette === 'notch') {
    // Concave ticket-stub corner cutouts via radial mask / multi-step polygon notch
    const n = Math.max(4, tl);
    const h = Math.round(n * 0.55);
    return {
      clipPath: `polygon(${n}px 0%, calc(100% - ${n}px) 0%, calc(100% - ${h}px) ${h}px, 100% ${n}px, 100% calc(100% - ${n}px), calc(100% - ${h}px) calc(100% - ${h}px), calc(100% - ${n}px) 100%, ${n}px 100%, ${h}px calc(100% - ${h}px), 0% calc(100% - ${n}px), 0% ${n}px, ${h}px ${h}px)`,
      transformSkew: skew,
    };
  }
  return { borderRadius: '8px' };
}

/** Compiles procedural surface textures (hatch, linen, halftone, scanline, arcaneGrid) into lightweight CSS background-image */
export function compileSurfacePatternCss(surface?: GameSurfaceValue): string {
  if (!surface || surface.pattern.kind === 'none' || surface.pattern.opacity <= 0.005) {
    return 'none';
  }
  const op = surface.pattern.opacity.toFixed(3);
  const sp = Math.max(4, surface.pattern.spacingPx);
  const kind = surface.pattern.kind;

  if (kind === 'diagonalHatch') {
    return `repeating-linear-gradient(${surface.pattern.angleDeg}deg, rgba(255,255,255,${op}) 0px, rgba(255,255,255,${op}) 1px, transparent 1px, transparent ${sp}px)`;
  }
  if (kind === 'scanline') {
    return `repeating-linear-gradient(0deg, rgba(255,255,255,${op}) 0px, rgba(255,255,255,${op}) 1px, transparent 1px, transparent 4px)`;
  }
  if (kind === 'linen') {
    return `repeating-linear-gradient(0deg, rgba(128,120,105,${op}) 0px, transparent 1px, transparent ${sp}px), repeating-linear-gradient(90deg, rgba(128,120,105,${op}) 0px, transparent 1px, transparent ${sp}px)`;
  }
  if (kind === 'halftone') {
    return `radial-gradient(rgba(255,255,255,${op}) 1.5px, transparent 1.5px)`;
  }
  if (kind === 'arcaneGrid') {
    return `repeating-linear-gradient(45deg, rgba(255,225,150,${op}) 0px, rgba(255,225,150,${op}) 1px, transparent 1px, transparent ${sp}px), repeating-linear-gradient(-45deg, rgba(255,225,150,${op}) 0px, rgba(255,225,150,${op}) 1px, transparent 1px, transparent ${sp}px)`;
  }
  if (kind === 'noise') {
    return `radial-gradient(rgba(255,255,255,${op}) 1px, transparent 0), radial-gradient(rgba(0,0,0,${op}) 1px, transparent 0)`;
  }
  return 'none';
}

/** Renders parametric SVG corner ornaments & inner rules inside a Frame */
export function renderFrameOrnamentsSvg(frame: GameFrameValue | undefined, accentColorCss: string): string {
  if (!frame) return '';
  const parts: string[] = [];

  if (frame.innerStrokeStyle !== 'none' && frame.innerStrokeOpacity > 0.02) {
    const off = frame.insetOffset;
    const dash =
      frame.innerStrokeStyle === 'stitch'
        ? 'stroke-dasharray="5 4"'
        : frame.innerStrokeStyle === 'dashed'
          ? 'stroke-dasharray="10 6"'
          : '';
    parts.push(
      `<rect x="${off}" y="${off}" width="calc(100% - ${off * 2}px)" height="calc(100% - ${off * 2}px)" fill="none" stroke="${accentColorCss}" stroke-opacity="${frame.innerStrokeOpacity.toFixed(2)}" stroke-width="1" ${dash} rx="3" />`
    );
    if (frame.innerStrokeStyle === 'double') {
      const off2 = off + 3;
      parts.push(
        `<rect x="${off2}" y="${off2}" width="calc(100% - ${off2 * 2}px)" height="calc(100% - ${off2 * 2}px)" fill="none" stroke="${accentColorCss}" stroke-opacity="${(frame.innerStrokeOpacity * 0.65).toFixed(2)}" stroke-width="1" rx="2" />`
      );
    }
  }

  const s = frame.ornamentSize;
  if (frame.ornamentKind !== 'none' && s > 2) {
    const corners = [
      { x: '6', y: '6', sx: 1, sy: 1 },
      { x: 'calc(100% - 6px)', y: '6', sx: -1, sy: 1 },
      { x: 'calc(100% - 6px)', y: 'calc(100% - 6px)', sx: -1, sy: -1 },
      { x: '6', y: 'calc(100% - 6px)', sx: 1, sy: -1 },
    ];
    for (const c of corners) {
      if (frame.ornamentKind === 'bracket' || frame.ornamentKind === 'stepped') {
        parts.push(
          `<svg x="${c.x}" y="${c.y}" overflow="visible"><g transform="scale(${c.sx},${c.sy})"><path d="M 0 ${s} L 0 0 L ${s} 0" fill="none" stroke="${accentColorCss}" stroke-width="2" stroke-opacity="0.85"/></g></svg>`
        );
      } else if (frame.ornamentKind === 'crosshair') {
        parts.push(
          `<svg x="${c.x}" y="${c.y}" overflow="visible"><g stroke="${accentColorCss}" stroke-width="1.5" stroke-opacity="0.75"><line x1="-4" y1="0" x2="4" y2="0"/><line x1="0" y1="-4" x2="0" y2="4"/></g></svg>`
        );
      } else if (frame.ornamentKind === 'tack') {
        parts.push(
          `<svg x="${c.x}" y="${c.y}" overflow="visible"><circle cx="${c.sx * 4}" cy="${c.sy * 4}" r="2.6" fill="${accentColorCss}" fill-opacity="0.7"/></svg>`
        );
      } else if (frame.ornamentKind === 'diamond' || frame.ornamentKind === 'rune') {
        const r = Math.max(3, s * 0.42);
        parts.push(
          `<svg x="${c.x}" y="${c.y}" overflow="visible"><polygon points="0,${-r} ${r},0 0,${r} ${-r},0" transform="translate(${c.sx * 5},${c.sy * 5})" fill="${accentColorCss}" fill-opacity="0.78"/></svg>`
        );
      } else if (frame.ornamentKind === 'filigree') {
        parts.push(
          `<svg x="${c.x}" y="${c.y}" overflow="visible"><g transform="scale(${c.sx},${c.sy})"><path d="M 0 ${s} L 0 2 L 2 0 L ${s} 0 M 3 ${s * 0.65} L ${s * 0.65} 3" fill="none" stroke="${accentColorCss}" stroke-width="1.6" stroke-opacity="0.85"/><circle cx="4" cy="4" r="1.8" fill="${accentColorCss}"/></g></svg>`
        );
      }
    }
  }

  if (parts.length === 0) return '';
  return `<svg class="gdt-frame-ornaments" aria-hidden="true" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible;">${parts.join('')}</svg>`;
}

/** Renders game-native thematic divider motifs */
export function renderDividerSvg(style: GameFrameValue['dividerStyle'] | undefined, colorCss: string): string {
  const mode = style ?? 'line';
  if (mode === 'perforated') {
    return `<div style="width:100%;border-top:2px dashed ${colorCss};opacity:0.65;margin:4px 0;"></div>`;
  }
  if (mode === 'diamondRule' || mode === 'ornateCrest') {
    return `<div style="display:flex;align-items:center;gap:8px;width:100%;opacity:0.85;margin:4px 0;">
      <div style="flex:1;height:1px;background:linear-gradient(90deg,transparent,${colorCss});"></div>
      <svg width="14" height="14" viewBox="0 0 14 14"><polygon points="7,1 13,7 7,13 1,7" fill="none" stroke="${colorCss}" stroke-width="1.5"/><circle cx="7" cy="7" r="2" fill="${colorCss}"/></svg>
      <div style="flex:1;height:1px;background:linear-gradient(90deg,${colorCss},transparent);"></div>
    </div>`;
  }
  if (mode === 'techTick') {
    return `<div style="display:flex;align-items:center;gap:4px;width:100%;opacity:0.8;margin:4px 0;">
      <div style="width:12px;height:3px;background:${colorCss};"></div>
      <div style="flex:1;height:1px;background:${colorCss};opacity:0.45;"></div>
      <div style="width:6px;height:3px;background:${colorCss};"></div>
    </div>`;
  }
  return `<div style="width:100%;height:1px;background:${colorCss};opacity:0.45;margin:4px 0;"></div>`;
}

/** Clean inline vector game icons (zero external icon font dependency) */
export function renderGameIconSvg(iconId = 'spark', sizePx = 18, colorCss = 'currentColor'): string {
  const paths: Record<string, string> = {
    'status-dot': '<circle cx="12" cy="12" r="5"/>',
    'status-info': '<circle cx="12" cy="12" r="9"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>',
    'status-check': '<circle cx="12" cy="12" r="9"/><polyline points="8.5 12.5 11 15 15.5 9.5"/>',
    'status-warn': '<polygon points="12 3 22 20 2 20"/><line x1="12" y1="9" x2="12" y2="14"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
    'status-alert': '<polygon points="7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86 7.86 2"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>',
    'status-spark': '<path d="M12 2l2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4L12 2z"/>',
    swords: '<path d="M14.5 17.5L3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2M9.5 14.5L4 20M3 19l2 2"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    'shield-chevron': '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M8 12l4-3 4 3"/>',
    bolt: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
    heart: '<path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>',
    'heart-pulse': '<path d="M3 12h4l2-4 4 8 2-4h6"/>',
    crown: '<polygon points="2 18 5 7 9.5 12 12 5 14.5 12 19 7 22 18 2 18"/>',
    'rarity-crown': '<polygon points="2 18 5 7 9.5 12 12 5 14.5 12 19 7 22 18 2 18"/>',
    gem: '<polygon points="6 3 18 3 22 9 12 21 2 9 6 3"/>',
    'rarity-gem': '<polygon points="6 3 18 3 22 9 12 21 2 9 6 3"/>',
    'rarity-crest': '<polygon points="12 2 20 7 20 17 12 22 4 17 4 7 12 2"/>',
    'rarity-chevron': '<polyline points="6 15 12 9 18 15"/>',
    'rarity-dot': '<circle cx="12" cy="12" r="5"/>',
    star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
    cards: '<rect x="5" y="4" width="11" height="15" rx="2"/><path d="M16 7h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9"/>',
    compass: '<circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/>',
    book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
    sliders: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/>',
    flame: '<path d="M12 2c.5 4-3 6-3 10a5 5 0 0 0 10 0c0-4-3-6-2-9 3 2 5 5.5 5 9a8 8 0 1 1-16 0c0-4.5 3.5-8 6-10z"/>',
    check: '<polyline points="20 6 9 17 4 12"/>',
    'arrow-left': '<line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>',
    'arrow-up-double': '<polyline points="7 11 12 6 17 11"/><polyline points="7 17 12 12 17 17"/>',
    'skull-crack': '<circle cx="12" cy="10" r="7"/><path d="M9 17v4h6v-4"/>',
    coin: '<circle cx="12" cy="12" r="9"/><path d="M12 7v10M9.5 9.5h5M9.5 14.5h5"/>',
    spark: '<path d="M12 2l2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4L12 2z"/>',
  };
  const body = paths[iconId] ?? paths.spark;
  return `<svg width="${sizePx}" height="${sizePx}" viewBox="0 0 24 24" fill="none" stroke="${colorCss}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;">${body}</svg>`;
}

/** Renders dual-encoded shape badge marker so meaning survives 100% colorblind / hue-strip tests */
export function renderDualBadgeMarkerSvg(dual: DualEncodedSemanticValue | undefined, colorCss: string): string {
  if (!dual) return '';
  const shapes: Record<DualEncodedSemanticValue['badgeShape'], string> = {
    circle: `<circle cx="9" cy="9" r="7" fill="none" stroke="${colorCss}" stroke-width="2"/>`,
    diamond: `<polygon points="9,1 17,9 9,17 1,9" fill="none" stroke="${colorCss}" stroke-width="2"/>`,
    hexagon: `<polygon points="9,1 16,5 16,13 9,17 2,13 2,5" fill="none" stroke="${colorCss}" stroke-width="2"/>`,
    shield: `<path d="M9 17s6-3 6-7.5V4L9 2 3 4v5.5C3 14 9 17 9 17z" fill="none" stroke="${colorCss}" stroke-width="2"/>`,
    triangle: `<polygon points="9,2 17,16 1,16" fill="none" stroke="${colorCss}" stroke-width="2"/>`,
    star: `<polygon points="9,1 11.4,6.2 17,7 13,11 14,16.6 9,13.8 4,16.6 5,11 1,7 6.6,6.2" fill="none" stroke="${colorCss}" stroke-width="1.8"/>`,
    pill: `<rect x="1" y="4" width="16" height="10" rx="5" fill="none" stroke="${colorCss}" stroke-width="2"/>`,
  };
  const inner =
    dual.pattern === 'doubleRing'
      ? `<circle cx="9" cy="9" r="3" fill="${colorCss}"/>`
      : dual.pattern === 'chevronUp'
        ? `<polyline points="6,11 9,7 12,11" fill="none" stroke="${colorCss}" stroke-width="1.8"/>`
        : `<circle cx="9" cy="9" r="2.2" fill="${colorCss}"/>`;
  return `<svg width="18" height="18" viewBox="0 0 18 18" style="flex-shrink:0;">${shapes[dual.badgeShape] ?? shapes.diamond}${inner}</svg>`;
}

/** Maps logical action ('confirm', 'cancel', 'special') to active controller / keyboard glyph */
export function resolveInputGlyphLabel(mode: InputGlyphMode, action: string): string {
  const table: Record<InputGlyphMode, Record<string, string>> = {
    'keyboard-mouse': { confirm: 'ENTER / LMB', cancel: 'ESC', special: 'SPACE' },
    'gamepad-xbox': { confirm: 'A', cancel: 'B', special: 'Y' },
    'gamepad-playstation': { confirm: '✕', cancel: '○', special: '△' },
    'gamepad-switch': { confirm: 'B', cancel: 'A', special: 'X' },
    touch: { confirm: 'TAP', cancel: 'SWIPE', special: 'HOLD' },
  };
  return table[mode]?.[action] ?? 'ACT';
}
