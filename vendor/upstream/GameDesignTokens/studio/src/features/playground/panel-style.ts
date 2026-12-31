import type { ResolvedDesignSystem } from '@gdt/core';
import { renderFrameOrnamentsSvg } from '@gdt/renderer-web';
import type { GameFrameValue, GameShapeValue, GameSurfaceValue } from '@gdt/schema';
import {
  getColorHex,
  getColorRgba,
  shapeInlineCss,
  surfacePatternCss,
} from '../../shared/token-style.js';

export function resolvePanelStyle(
  ds: ResolvedDesignSystem,
  surfaceKey: 'panel' | 'card' | 'hud' | 'inset',
  shapeKey: 'panel' | 'card' | 'button' | 'badge',
  frameKey: 'panel' | 'card' | 'tooltip',
  customBorderCss?: string
): { style: string; ornamentsSvg: string; frame: GameFrameValue | undefined } {
  const surf = ds.tokens[`surface.${surfaceKey}`]?.resolvedValue as GameSurfaceValue | undefined;
  const shape = ds.tokens[`shape.${shapeKey}`]?.resolvedValue as GameShapeValue | undefined;
  const frame = ds.tokens[`frame.${frameKey}`]?.resolvedValue as GameFrameValue | undefined;

  const bgCss = getColorRgba(ds, `color.surface.${surfaceKey}`, '#141923');
  const borderCss = customBorderCss ?? getColorRgba(ds, 'color.border.default', '#334155');
  const accentHex = getColorHex(ds, 'color.accent.primary', '#38bdf8');
  const patCss = surfacePatternCss(surf);
  const shCss = shapeInlineCss(shape);
  const strokeW = frame?.strokeWidth ?? 1.5;
  const lip = frame?.bottomLipDepth ?? 2;
  const blur = surf?.glassBlurPx ?? 0;
  const sheen = surf?.sheenIntensity ?? 0.16;

  const bgImage =
    patCss !== 'none'
      ? `linear-gradient(180deg, rgba(255,255,255,${(sheen * 0.34).toFixed(3)}) 0%, rgba(255,255,255,0) 45%), ${patCss}`
      : `linear-gradient(180deg, rgba(255,255,255,${(sheen * 0.34).toFixed(3)}) 0%, rgba(255,255,255,0) 45%)`;

  const style = [
    `position:relative`,
    `background-color:${bgCss}`,
    `background-image:${bgImage}`,
    `border:${strokeW}px solid ${borderCss}`,
    `box-shadow:0 ${lip}px 0 rgba(0,0,0,0.52), 0 ${lip + 8}px 22px rgba(0,0,0,0.34)`,
    blur > 0 ? `backdrop-filter:blur(${blur}px)` : '',
    shCss,
  ]
    .filter(Boolean)
    .join(';');

  return {
    style,
    ornamentsSvg: renderFrameOrnamentsSvg(frame, accentHex),
    frame,
  };
}
