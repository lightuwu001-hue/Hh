/**
 * @gdt/renderer-web — Game-Native Screen Topology & Primitive Stage Renderer
 * Renders ArcFan curved card hands, RadialWheel tactical rings, NodeGraph constellations,
 * PerspectiveTilt 2.5D command menus, AnchorSockets paper-dolls, and WorldFloatingLayer callouts.
 * Emits `data-node-id` and `data-node-kind` on every widget for pixel-exact Spatiotemporal Feedback hit-testing.
 */

import {
  fontStackCss,
  lookupBoundData,
  withoutMalformedTokens,
  type ResolvedDesignSystem,
  type ResolvedScreenInstance,
} from '@gdt/core';
import {
  compileMotionClipToCss,
  resolveClipCycleMs,
  sampleSpringCurve,
  type EvaluatedRecipeFrame,
} from '@gdt/director';
import type {
  DualEncodedSemanticValue,
  GameElevationValue,
  GameFrameValue,
  GameHudContrastValue,
  GameInteractionStateValue,
  GameScrimValue,
  GameShapeValue,
  GameSurfaceValue,
  LogicalAnchor,
  MotionAccessibilityValue,
  MotionClipValue,
  MotionFeedbackValue,
  MotionInputProfileValue,
  MotionLoopValue,
  MotionPhaseValue,
  MotionTransitionValue,
  ScreenNode,
  SpringPhysicsValue,
} from '@gdt/schema';
import {
  bindNodeStyle,
  buildCompiledComponentsCss,
  buildNodeStateCss,
  nodeRingColorRef,
  surfaceBackgroundCss,
} from './component-css.js';
import { resolveCustomSourceAssets } from './custom-source-assets.js';
import {
  compileShapeCss,
  renderDividerSvg,
  renderDualBadgeMarkerSvg,
  renderFrameOrnamentsSvg,
  renderGameIconSvg,
  resolveInputGlyphLabel,
} from './ornaments.js';

export interface StageRenderContext {
  ds: ResolvedDesignSystem;
  screen: ResolvedScreenInstance;
  frame: EvaluatedRecipeFrame | null;
  activeTargetNodeId?: string;
  focusedNodeId?: string;
  highlightedFeedbackNodeIds?: Set<string>;
  interactiveState?: Record<string, number | boolean | string>;
  pinMode?: boolean;
  /** Ids `asset://<id>` may refer to. Leave out to keep references as written. */
  assetIds?: ReadonlySet<string>;
  /** Origin of the asset files when the document is not shown inside the studio page */
  assetBaseUrl?: string;
}

function esc(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function tokPath(ref?: string): string {
  if (!ref) return '';
  return ref.startsWith('{') && ref.endsWith('}') ? ref.slice(1, -1) : ref;
}

function getColorCss(ds: ResolvedDesignSystem, ref?: string, fallback = '#ffffff'): string {
  const p = tokPath(ref);
  if (!p) return fallback;
  return ds.compiledColors[p]?.rgbaCss ?? fallback;
}

function getDimPx(ds: ResolvedDesignSystem, ref?: string, fallback = 16): number {
  const p = tokPath(ref);
  if (!p) return fallback;
  const entry = ds.tokens[p];
  if (entry?.type === 'dimension' && typeof entry.resolvedValue === 'object' && entry.resolvedValue !== null) {
    return (entry.resolvedValue as { value: number }).value;
  }
  return fallback;
}

function getFontFamilyCss(ds: ResolvedDesignSystem, ref?: string): string {
  const p = tokPath(ref) || 'typography.family.ui';
  const entry = ds.tokens[p];
  if (entry?.type === 'fontFamily' && Array.isArray(entry.resolvedValue)) {
    return fontStackCss(entry.resolvedValue);
  }
  return 'Pretendard, Inter, sans-serif';
}

function getFontWeight(ds: ResolvedDesignSystem, ref?: string, fallback = 600): number {
  const p = tokPath(ref);
  if (!p) return fallback;
  const entry = ds.tokens[p];
  return typeof entry?.resolvedValue === 'number' ? entry.resolvedValue : fallback;
}

function getShape(ds: ResolvedDesignSystem, ref?: string): GameShapeValue | undefined {
  const p = tokPath(ref);
  return ds.tokens[p]?.resolvedValue as GameShapeValue | undefined;
}

function getFrame(ds: ResolvedDesignSystem, ref?: string): GameFrameValue | undefined {
  const p = tokPath(ref);
  return ds.tokens[p]?.resolvedValue as GameFrameValue | undefined;
}

function getSurface(ds: ResolvedDesignSystem, ref?: string): GameSurfaceValue | undefined {
  const p = tokPath(ref);
  return ds.tokens[p]?.resolvedValue as GameSurfaceValue | undefined;
}

function tierIntentRef(tier?: unknown, fallback: 'neutral' | 'info' | 'positive' | 'warning' | 'danger' | 'accent' = 'neutral'): string {
  switch (String(tier ?? '')) {
    case 'uncommon':
    case 'positive':
      return '{semantic.intent.positive}';
    case 'rare':
    case 'info':
      return '{semantic.intent.info}';
    case 'epic':
    case 'accent':
      return '{semantic.intent.accent}';
    case 'legendary':
    case 'warning':
      return '{semantic.intent.warning}';
    case 'danger':
      return '{semantic.intent.danger}';
    default:
      return `{semantic.intent.${fallback}}`;
  }
}

function getDual(ds: ResolvedDesignSystem, ref?: string): { dual?: DualEncodedSemanticValue; colorCss: string } {
  const p = tokPath(ref);
  const dual = ds.tokens[p]?.resolvedValue as DualEncodedSemanticValue | undefined;
  const colorCss = ds.compiledColors[p]?.rgbaCss ?? getColorCss(ds, '{color.accent.primary}');
  return { dual, colorCss };
}

function anchorPositionStyle(
  anchor?: LogicalAnchor,
  safeMargin?: { top: number; end: number; bottom: number; start: number },
  insetStretch = false
): string {
  if (!anchor) return '';
  const m = safeMargin ?? { top: 24, end: 28, bottom: 24, start: 28 };
  switch (anchor) {
    case 'stretch':
      return insetStretch
        ? `position:absolute;top:${m.top}px;bottom:${m.bottom}px;inset-inline-start:${m.start}px;inset-inline-end:${m.end}px;`
        : `position:absolute;inset:0;`;
    case 'topStart':
      return `position:absolute;top:${m.top}px;inset-inline-start:${m.start}px;`;
    case 'topCenter':
      return `position:absolute;top:${m.top}px;left:50%;transform:translateX(-50%);`;
    case 'topEnd':
      return `position:absolute;top:${m.top}px;inset-inline-end:${m.end}px;`;
    case 'centerStart':
      return `position:absolute;top:50%;inset-inline-start:${m.start}px;transform:translateY(-50%);`;
    case 'center':
      return `position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);`;
    case 'centerEnd':
      return `position:absolute;top:50%;inset-inline-end:${m.end}px;transform:translateY(-50%);`;
    case 'bottomStart':
      return `position:absolute;bottom:${m.bottom}px;inset-inline-start:${m.start}px;`;
    case 'bottomCenter':
      return `position:absolute;bottom:${m.bottom}px;left:50%;transform:translateX(-50%);`;
    case 'bottomEnd':
      return `position:absolute;bottom:${m.bottom}px;inset-inline-end:${m.end}px;`;
  }
}

type ParentLayoutMode = 'root' | 'safezone' | 'overlay' | 'flex-col' | 'flex-row' | 'grid';

function flexChildLayoutStyle(node: ScreenNode, parentMode: ParentLayoutMode): string {
  if (parentMode !== 'flex-col' && parentMode !== 'flex-row') return '';
  const anchor = node.layout?.anchor;
  const rules: string[] = [];
  if (anchor === 'stretch' || node.kind === 'ScrollView') {
    rules.push('flex:1 1 0%', 'min-width:0', 'min-height:0');
    if (parentMode === 'flex-col') rules.push('width:100%');
  } else if (anchor === 'center' || anchor === 'topCenter' || anchor === 'bottomCenter') {
    if (parentMode === 'flex-col') rules.push('align-self:center');
  } else if (anchor === 'topEnd' || anchor === 'centerEnd' || anchor === 'bottomEnd') {
    if (parentMode === 'flex-col') {
      if (node.kind === 'Stack' && node.layout?.direction === 'horizontal') {
        rules.push('width:100%', 'justify-content:flex-end');
      } else {
        rules.push('align-self:flex-end');
      }
    }
  }
  return rules.length ? `${rules.join(';')};` : '';
}

function buildSurfacePanelCss(
  ds: ResolvedDesignSystem,
  surfaceRef?: string,
  shapeRef?: string,
  frameRef?: string,
  borderColorRef?: string,
  backgroundRef?: string
): { css: string; ornamentsHtml: string } {
  const sPath = tokPath(surfaceRef ?? '{surface.card}');
  const surf = getSurface(ds, surfaceRef ?? '{surface.card}');
  const rawSurf = ds.tokens[sPath]?.rawValue as GameSurfaceValue | undefined;
  const shape = getShape(ds, shapeRef ?? '{shape.card}');
  const frame = getFrame(ds, frameRef ?? '{frame.card}');

  const rawFillRef = typeof rawSurf?.fill === 'string' ? rawSurf.fill : undefined;
  const fillRef =
    backgroundRef ??
    rawFillRef ??
    (surf && typeof surf.fill === 'string' ? surf.fill : '{color.surface.card}');
  const bgCss = getColorCss(ds, fillRef, getColorCss(ds, '{color.surface.card}'));

  const borderCss = getColorCss(ds, borderColorRef ?? '{color.border.default}');
  const accentCss = getColorCss(ds, '{color.accent.primary}');
  const shapeCss = compileShapeCss(shape);
  const strokeW = frame?.strokeWidth ?? 1.5;
  const lip = frame?.bottomLipDepth ?? 2;
  const blur = surf?.glassBlurPx ?? 0;

  const rules: string[] = [
    ...surfaceBackgroundCss(surf, bgCss).map(([k, v]) => `${k}:${v}`),
    `border:${strokeW}px solid ${borderCss}`,
    `box-shadow:0 ${lip}px 0 rgba(0,0,0,0.52), 0 ${lip + 10}px 26px rgba(0,0,0,0.38)`,
  ];
  if (shapeCss.borderRadius) rules.push(`border-radius:${shapeCss.borderRadius}`);
  if (shapeCss.clipPath) rules.push(`clip-path:${shapeCss.clipPath}`);
  if (blur > 0) rules.push(`backdrop-filter:blur(${blur}px)`);

  return {
    css: rules.join(';'),
    ornamentsHtml: renderFrameOrnamentsSvg(frame, accentCss),
  };
}

function overflowCss(policy?: ScreenNode['overflowPolicy']): string {
  if (policy === 'ellipsis' || policy === 'autoShrink' || policy === 'marquee') {
    return 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%;';
  }
  return 'overflow-wrap:anywhere;word-break:keep-all;';
}

function renderNode(
  node: ScreenNode,
  ctx: StageRenderContext,
  parentMode: ParentLayoutMode = 'root'
): string {
  if (node.props?.visible === false) return '';

  const { ds, screen, frame } = ctx;
  const data = screen.boundData;
  const boundVal = lookupBoundData(data, node.bindDataKey);
  const isAnchoredParent = parentMode === 'safezone' || parentMode === 'overlay';
  const margin =
    parentMode === 'safezone'
      ? ds.ergonomics.safeMarginPx
      : { top: 24, end: 28, bottom: 24, start: 28 };
  const posStyle = isAnchoredParent
    ? anchorPositionStyle(node.layout?.anchor, margin, parentMode === 'safezone' && node.kind !== 'Overlay')
    : flexChildLayoutStyle(node, parentMode);

  // Apply evaluated pose transform if this node is the active recipe target!
  let poseStyle = '';
  if (frame && ctx.activeTargetNodeId === node.id) {
    const p = frame.pose;
    const tx = p.x.toFixed(1);
    const ty = p.y.toFixed(1);
    const sx = p.scaleX.toFixed(3);
    const sy = p.scaleY.toFixed(3);
    const rot = p.rotateDeg.toFixed(2);
    // Combine with existing translate(-50%) if centered
    if (posStyle.includes('translate(-50%,-50%)')) {
      poseStyle = `transform:translate(calc(-50% + ${tx}px), calc(-50% + ${ty}px)) scale(${sx}, ${sy}) rotate(${rot}deg);opacity:${p.opacity.toFixed(2)};`;
    } else if (posStyle.includes('translateX(-50%)')) {
      poseStyle = `transform:translateX(calc(-50% + ${tx}px)) translateY(${ty}px) scale(${sx}, ${sy}) rotate(${rot}deg);opacity:${p.opacity.toFixed(2)};`;
    } else if (posStyle.includes('translateY(-50%)')) {
      poseStyle = `transform:translateX(${tx}px) translateY(calc(-50% + ${ty}px)) scale(${sx}, ${sy}) rotate(${rot}deg);opacity:${p.opacity.toFixed(2)};`;
    } else {
      poseStyle = `transform:translate(${tx}px, ${ty}px) scale(${sx}, ${sy}) rotate(${rot}deg);opacity:${p.opacity.toFixed(2)};`;
    }
  }

  const isFocused = ctx.focusedNodeId === node.id;
  const isFeedbackHit = ctx.highlightedFeedbackNodeIds?.has(node.id) ?? false;
  const focusCol = getColorCss(ds, isFocused ? nodeRingColorRef(ds, node) : undefined);
  const focusRingCss = isFocused
    ? `outline:2.5px solid ${focusCol};outline-offset:4px;box-shadow:0 0 0 1px rgba(255,255,255,0.4), 0 0 20px ${focusCol};`
    : isFeedbackHit
      ? `outline:2px dashed #ffbe0b;outline-offset:3px;`
      : '';

  const commonAttrs = `data-node-id="${esc(node.id)}" data-node-kind="${esc(node.kind)}" ${
    node.interaction?.focusable ? 'tabindex="0" data-focusable="true"' : ''
  }`;

  // =========================================================================
  // TOPOLOGIES
  // =========================================================================
  if (node.kind === 'SafeZone') {
    const childrenHtml = (node.children ?? []).map((c) => renderNode(c, ctx, 'safezone')).join('');
    return `<div ${commonAttrs} style="position:relative;width:100%;height:100%;overflow:hidden;box-sizing:border-box;">${childrenHtml}</div>`;
  }

  if (node.kind === 'Overlay') {
    const childrenHtml = (node.children ?? []).map((c) => renderNode(c, ctx, 'overlay')).join('');
    const pad = node.layout?.paddingToken ? `padding:${getDimPx(ds, node.layout.paddingToken, 16)}px;` : '';
    const basePos = posStyle || 'position:absolute;inset:0;';
    return `<div ${commonAttrs} style="${basePos}${poseStyle}${focusRingCss}${pad}width:100%;height:100%;overflow:hidden;box-sizing:border-box;z-index:2;">${childrenHtml}</div>`;
  }

  if (node.kind === 'Stack') {
    const isRow = node.layout?.direction === 'horizontal';
    const dir = isRow ? 'row' : 'column';
    const gap = getDimPx(ds, node.layout?.gapToken, 12);
    const pad = node.layout?.paddingToken ? `padding:${getDimPx(ds, node.layout.paddingToken, 0)}px;` : '';
    const hasStretchedOrPaneChild = (node.children ?? []).some(
      (c) =>
        c.layout?.anchor === 'stretch' ||
        c.kind === 'ScrollView' ||
        c.kind === 'Frame' ||
        c.kind === 'Card' ||
        c.kind === 'Tabs' ||
        c.kind === 'Grid'
    );
    const isVerticalButtonMenu =
      !isRow &&
      (node.children?.length ?? 0) >= 2 &&
      (node.children ?? []).every(
        (c) => c.kind === 'Button' || c.kind === 'HoldButton' || c.kind === 'Divider'
      );
    const isCenteredCol =
      !isRow &&
      !isVerticalButtonMenu &&
      (node.layout?.anchor === 'center' ||
        node.layout?.anchor === 'topCenter' ||
        node.layout?.anchor === 'bottomCenter') &&
      !hasStretchedOrPaneChild;
    const align = isRow
      ? hasStretchedOrPaneChild
        ? 'stretch'
        : 'center'
      : isCenteredCol
        ? 'center'
        : 'stretch';
    const menuWidthCss = isVerticalButtonMenu ? 'width:100%;' : '';
    const justify =
      isRow && (node.layout?.anchor === 'bottomEnd' || node.layout?.anchor === 'topEnd' || node.layout?.anchor === 'centerEnd')
        ? 'justify-content:flex-end;'
        : isRow && (node.layout?.anchor === 'center' || node.layout?.anchor === 'topCenter' || node.layout?.anchor === 'bottomCenter')
          ? 'justify-content:center;'
          : '';
    const childMode: ParentLayoutMode = isRow ? 'flex-row' : 'flex-col';
    const childrenHtml = (node.children ?? []).map((c) => renderNode(c, ctx, childMode)).join('');
    return `<div ${commonAttrs} style="${posStyle}${poseStyle}${focusRingCss}${pad}${menuWidthCss}${justify}display:flex;flex-direction:${dir};align-items:${align};gap:${gap}px;box-sizing:border-box;z-index:2;">${childrenHtml}</div>`;
  }

  if (node.kind === 'ScrollView') {
    const isRow = node.layout?.direction === 'horizontal';
    const dir = isRow ? 'row' : 'column';
    const gap = getDimPx(ds, node.layout?.gapToken, 14);
    const pad = node.layout?.paddingToken ? getDimPx(ds, node.layout.paddingToken, 4) : 4;
    const childMode: ParentLayoutMode = isRow ? 'flex-row' : 'flex-col';
    const childrenHtml = (node.children ?? []).map((c) => renderNode(c, ctx, childMode)).join('');
    return `<div ${commonAttrs} style="${posStyle}${poseStyle}${focusRingCss}display:flex;flex-direction:${dir};gap:${gap}px;padding:${pad}px;overflow-y:auto;overflow-x:hidden;flex:1 1 0%;min-width:0;min-height:0;box-sizing:border-box;z-index:2;">${childrenHtml}</div>`;
  }

  if (node.kind === 'Frame' || node.kind === 'PerspectiveTilt') {
    const isRow = node.layout?.direction === 'horizontal';
    const dir = isRow ? 'row' : 'column';
    const gap = getDimPx(ds, node.layout?.gapToken, 14);
    const pad = getDimPx(ds, node.layout?.paddingToken, 20);
    const isStretched = node.layout?.anchor === 'stretch';
    const panel = buildSurfacePanelCss(
      ds,
      node.styleTokens?.surface ?? '{surface.panel}',
      node.styleTokens?.shape ?? '{shape.panel}',
      node.styleTokens?.frame ?? '{frame.panel}',
      node.styleTokens?.borderColor ?? node.styleTokens?.border,
      node.styleTokens?.background
    );
    const tiltCss =
      node.kind === 'PerspectiveTilt'
        ? `transform:${posStyle.includes('translateY(-50%)') ? 'translateY(-50%) ' : ''}perspective(980px) rotateX(${node.layout?.tiltXDeg ?? 2}deg) rotateY(${node.layout?.tiltYDeg ?? 8}deg);`
        : '';
    const sizeCss = isStretched
      ? 'box-sizing:border-box;overflow:hidden;'
      : 'min-width:300px;max-width:92%;box-sizing:border-box;';
    const relPos = posStyle.includes('position:absolute') ? '' : 'position:relative;';
    const childMode: ParentLayoutMode = isRow ? 'flex-row' : 'flex-col';
    const childrenHtml = (node.children ?? []).map((c) => renderNode(c, ctx, childMode)).join('');
    return `<div ${commonAttrs} style="${relPos}${posStyle}${tiltCss}${poseStyle}${panel.css};${focusRingCss}padding:${pad}px;display:flex;flex-direction:${dir};gap:${gap}px;${sizeCss}z-index:3;">
      ${panel.ornamentsHtml}
      ${childrenHtml}
    </div>`;
  }

  if (node.kind === 'Card') {
    const isRow = node.layout?.direction === 'horizontal';
    const dir = isRow ? 'row' : 'column';
    const gap = getDimPx(ds, node.layout?.gapToken, 10);
    const pad = getDimPx(ds, node.layout?.paddingToken, 16);
    const cs = bindNodeStyle(ds, node, { focused: isFocused });
    const panel = buildSurfacePanelCss(
      ds,
      cs.ref('surface', node.styleTokens?.surface),
      cs.ref('shape', node.styleTokens?.shape),
      cs.ref('frame', node.styleTokens?.frame),
      cs.ref('borderColor', node.styleTokens?.borderColor ?? node.styleTokens?.border),
      cs.ref('background', node.styleTokens?.background)
    );
    const relPos = posStyle.includes('position:absolute') ? '' : 'position:relative;';
    const childMode: ParentLayoutMode = isRow ? 'flex-row' : 'flex-col';
    const hasChildren = Array.isArray(node.children) && node.children.length > 0;
    const bodyHtml = hasChildren
      ? node.children!.map((c) => renderNode(c, ctx, childMode)).join('')
      : `<div${cs.innerAttrs('textColor', 'fontSize', 'fontWeight')} style="color:${getColorCss(ds, cs.ref('textColor'))};font-weight:${getFontWeight(ds, cs.ref('fontWeight'), 700)};font-size:${getDimPx(ds, cs.ref('fontSize'), 15)}px;">${esc(node.props?.label ?? node.label ?? '')}</div>`;
    return `<div ${commonAttrs}${cs.rootAttrs('surface', 'background', 'shape', 'frame', 'borderColor')} style="${relPos}${posStyle}${poseStyle}${panel.css};${focusRingCss}padding:${pad}px;display:flex;flex-direction:${dir};gap:${gap}px;box-sizing:border-box;z-index:3;">
      ${panel.ornamentsHtml}
      ${bodyHtml}
    </div>`;
  }

  if (node.kind === 'WorldFloatingLayer') {
    const callouts = Array.isArray(boundVal) ? (boundVal as Array<Record<string, unknown>>) : [];
    const hc = ds.tokens['hud.readability']?.resolvedValue as GameHudContrastValue | undefined;
    const haloCss = getColorCss(ds, '{color.text.halo}', 'rgba(0,0,0,0.9)');
    const backCss = getColorCss(ds, '{color.surface.hudBackplate}', 'rgba(10,12,18,0.82)');
    const critCss = getColorCss(ds, node.styleTokens?.critColor ?? '{color.fx.accentGlow}');
    const normCss = getColorCss(ds, node.styleTokens?.normalColor ?? '{color.text.primary}');
    const fontCss = getFontFamilyCss(ds, node.styleTokens?.fontFamily);
    const haloPx = hc?.textHaloWidthPx ?? 2;

    const itemsHtml = callouts
      .slice(0, 8)
      .map((item, idx) => {
        const xPct = Number(item.x ?? 0.5) * 100;
        const yPct = Number(item.y ?? 0.4) * 100 - (idx % 2) * 3;
        const isCrit = item.kind === 'critical';
        const color = isCrit ? critCss : normCss;
        const fSize = isCrit ? 30 : 20;
        return `<div style="position:absolute;left:${xPct}%;top:${yPct}%;transform:translate(-50%,-50%) rotate(${isCrit ? -4 : 0}deg);padding:3px 10px;border-radius:6px;background:${backCss};border:1px solid rgba(255,255,255,0.16);font-family:${fontCss};font-size:${fSize}px;font-weight:800;color:${color};text-shadow:0 0 ${haloPx * 3}px ${haloCss}, 0 2px 0 ${haloCss};pointer-events:none;white-space:nowrap;">
          ${isCrit ? '✦ ' : ''}${esc(item.text)}
        </div>`;
      })
      .join('');
    return `<div ${commonAttrs} style="position:absolute;inset:0;pointer-events:none;z-index:1;">${itemsHtml}</div>`;
  }

  if (node.kind === 'ArcFan') {
    const cards = Array.isArray(boundVal) ? (boundVal as Array<Record<string, unknown>>) : [];
    const visibleCards = cards.slice(0, 7);
    const spread = node.layout?.arcSpreadDeg ?? 28;
    const liftPx = node.layout?.hoverLiftPx ?? 28;
    const focusedIdx = Number(
      ctx.interactiveState?.[node.id] ?? node.props?.focusedCardIndex ?? Math.floor(visibleCards.length / 2)
    );
    const cardW = Math.round(getDimPx(ds, '{sizing.card.width}', 176) * 0.88);
    const cardH = Math.round(getDimPx(ds, '{sizing.card.height}', 250) * 0.88);
    const fontDisp = getFontFamilyCss(ds, '{typography.family.display}');
    const fontUi = getFontFamilyCss(ds, '{typography.family.ui}');
    const textPrim = getColorCss(ds, '{color.text.primary}');
    const textSec = getColorCss(ds, '{color.text.secondary}');

    const cardsHtml = visibleCards
      .map((card, i) => {
        const count = visibleCards.length;
        const norm = count > 1 ? i / (count - 1) - 0.5 : 0; // -0.5 .. +0.5
        const angle = norm * spread;
        const xOff = norm * (count * (cardW * 0.62));
        const arcDrop = Math.abs(norm) * Math.abs(norm) * 64;
        const isLifted = i === focusedIdx;
        const yOff = arcDrop - (isLifted ? liftPx : 0);
        const rarityRef = tierIntentRef(card.rarity);
        const { dual, colorCss: rarityCss } = getDual(ds, rarityRef);
        const panel = buildSurfacePanelCss(
          ds,
          isLifted ? '{surface.elevated}' : '{surface.card}',
          '{shape.card}',
          '{frame.card}'
        );

        return `<div class="gdt-arc-card" data-arc-node="${esc(node.id)}" data-card-index="${i}" style="position:absolute;left:50%;bottom:8px;width:${cardW}px;height:${cardH}px;margin-left:${-cardW / 2}px;transform:translate(${xOff.toFixed(1)}px, ${yOff.toFixed(1)}px) rotate(${(isLifted ? 0 : angle).toFixed(1)}deg) scale(${isLifted ? 1.08 : 1});${panel.css};border-color:${rarityCss};padding:10px;display:flex;flex-direction:column;justify-content:space-between;z-index:${isLifted ? 20 : i + 2};cursor:pointer;transition:transform var(--gdt-duration-fast, 140ms) var(--gdt-easing-smooth, ease);">
          ${panel.ornamentsHtml}
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
            <span style="min-width:26px;height:26px;border-radius:99px;background:${rarityCss};color:#101218;font-family:${fontDisp};font-weight:900;font-size:15px;display:inline-flex;align-items:center;justify-content:center;">${esc(card.cost)}</span>
            <span style="font-size:11px;font-weight:700;color:${rarityCss};letter-spacing:0.05em;">${esc(card.type)}</span>
            ${renderDualBadgeMarkerSvg(dual, rarityCss)}
          </div>
          <div style="height:68px;border-radius:6px;background:rgba(0,0,0,0.22);border:1px solid rgba(255,255,255,0.08);display:flex;align-items:center;justify-content:center;">
            ${renderGameIconSvg(dual?.iconId ?? 'spark', 30, rarityCss)}
          </div>
          <div>
            <div style="font-family:${fontDisp};font-size:16px;font-weight:800;color:${textPrim};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(card.name)}</div>
            <div style="font-family:${fontUi};font-size:12px;line-height:1.3;color:${textSec};margin-top:3px;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;">${esc(card.desc)}</div>
          </div>
        </div>`;
      })
      .join('');

    const overflowBadge =
      cards.length > visibleCards.length
        ? `<div style="position:absolute;right:-40px;bottom:20px;padding:4px 10px;border-radius:99px;background:${getColorCss(ds, '{color.accent.primary}')};color:#111;font-weight:800;font-size:12px;">+${cards.length - visibleCards.length} DECK</div>`
        : '';

    return `<div ${commonAttrs} style="${posStyle}${poseStyle}${focusRingCss}width:680px;height:${cardH + 54}px;z-index:5;">${cardsHtml}${overflowBadge}</div>`;
  }

  if (node.kind === 'RadialWheel') {
    const items = Array.isArray(boundVal) ? (boundVal as Array<Record<string, unknown>>).slice(0, 8) : [];
    const outerR = node.layout?.wheelRadiusPx ?? 148;
    const innerR = node.layout?.innerDeadzonePx ?? 52;
    const activeIdx = Number(ctx.interactiveState?.[node.id] ?? node.props?.activeSliceIndex ?? 0);
    const accentCss = getColorCss(ds, node.styleTokens?.accentColor ?? '{color.accent.primary}');
    const panelFill = getColorCss(ds, '{color.surface.panel}');
    const borderCss = getColorCss(ds, '{color.border.default}');
    const textCss = getColorCss(ds, '{color.text.primary}');
    const size = outerR * 2 + 44;
    const cx = size / 2;
    const cy = size / 2;
    const count = Math.max(1, items.length);

    const slicesSvg = items
      .map((it, idx) => {
        const stepRad = (Math.PI * 2) / count;
        const a0 = -Math.PI / 2 + idx * stepRad + 0.03;
        const a1 = -Math.PI / 2 + (idx + 1) * stepRad - 0.03;
        const mid = (a0 + a1) / 2;
        const x0o = cx + Math.cos(a0) * outerR;
        const y0o = cy + Math.sin(a0) * outerR;
        const x1o = cx + Math.cos(a1) * outerR;
        const y1o = cy + Math.sin(a1) * outerR;
        const x1i = cx + Math.cos(a1) * innerR;
        const y1i = cy + Math.sin(a1) * innerR;
        const x0i = cx + Math.cos(a0) * innerR;
        const y0i = cy + Math.sin(a0) * innerR;
        const active = idx === activeIdx;
        const lx = cx + Math.cos(mid) * ((outerR + innerR) / 2);
        const ly = cy + Math.sin(mid) * ((outerR + innerR) / 2);

        return `<g data-radial-node="${esc(node.id)}" data-radial-slice="${idx}" style="cursor:pointer;">
          <path d="M ${x0o} ${y0o} A ${outerR} ${outerR} 0 0 1 ${x1o} ${y1o} L ${x1i} ${y1i} A ${innerR} ${innerR} 0 0 0 ${x0i} ${y0i} Z"
            fill="${active ? accentCss : panelFill}" fill-opacity="${active ? '0.9' : '0.88'}"
            stroke="${active ? accentCss : borderCss}" stroke-width="${active ? 2.5 : 1.5}"/>
          <text x="${lx}" y="${ly - 4}" text-anchor="middle" fill="${active ? '#11131a' : textCss}" font-size="11" font-weight="800">${esc(String(it.label ?? '').slice(0, 13))}</text>
          <text x="${lx}" y="${ly + 11}" text-anchor="middle" fill="${active ? '#11131a' : accentCss}" font-size="10" font-weight="700">${esc(it.ammo ?? '')}</text>
        </g>`;
      })
      .join('');

    return `<div ${commonAttrs} style="${posStyle}${poseStyle}${focusRingCss}width:${size}px;height:${size}px;z-index:12;">
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
        ${slicesSvg}
        <circle cx="${cx}" cy="${cy}" r="${innerR - 8}" fill="${panelFill}" stroke="${accentCss}" stroke-width="1.5"/>
        <text x="${cx}" y="${cy + 4}" text-anchor="middle" fill="${textCss}" font-size="11" font-weight="800">RADIAL</text>
      </svg>
    </div>`;
  }

  if (node.kind === 'AnchorSockets') {
    const equipped = Array.isArray(boundVal) ? (boundVal as Array<Record<string, unknown>>) : [];
    const equipMap = new Map(equipped.map((e) => [String(e.id), e]));
    const coords = node.layout?.socketCoords ?? [];
    const panel = buildSurfacePanelCss(ds, node.styleTokens?.surface, node.styleTokens?.shape, node.styleTokens?.frame);
    const accentCss = getColorCss(ds, '{color.accent.primary}');
    const textPrim = getColorCss(ds, '{color.text.primary}');

    const socketsHtml = coords
      .map((sc) => {
        const eq = equipMap.get(sc.id);
        const rarityRef = tierIntentRef(eq?.rarity);
        const { dual, colorCss } = getDual(ds, rarityRef);
        return `<div data-socket-id="${esc(sc.id)}" style="position:absolute;left:${sc.x * 100}%;top:${sc.y * 100}%;transform:translate(-50%,-50%);min-width:96px;padding:6px 8px;border-radius:8px;background:rgba(10,12,18,0.82);border:1.5px solid ${colorCss};display:flex;flex-direction:column;align-items:center;gap:2px;">
          <div style="display:flex;align-items:center;gap:4px;">
            ${renderDualBadgeMarkerSvg(dual, colorCss)}
            <span style="font-size:10px;font-weight:800;color:${colorCss};">${esc(sc.label)}</span>
          </div>
          <span style="font-size:11px;font-weight:700;color:${textPrim};max-width:92px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(eq?.itemName ?? 'EMPTY')}</span>
        </div>`;
      })
      .join('');

    return `<div ${commonAttrs} style="${posStyle}${poseStyle}${panel.css};${focusRingCss}width:310px;height:390px;z-index:3;">
      ${panel.ornamentsHtml}
      <svg viewBox="0 0 200 260" style="width:100%;height:100%;opacity:0.25;">
        <circle cx="100" cy="42" r="20" fill="none" stroke="${accentCss}" stroke-width="2"/>
        <path d="M70 72 L130 72 L142 150 L122 154 L118 238 L82 238 L78 154 L58 150 Z" fill="none" stroke="${accentCss}" stroke-width="2"/>
      </svg>
      ${socketsHtml}
    </div>`;
  }

  if (node.kind === 'NodeGraph') {
    const stateList = Array.isArray(boundVal) ? (boundVal as Array<Record<string, unknown>>) : [];
    const stateMap = new Map(stateList.map((n) => [String(n.id), n]));
    const coords = node.layout?.socketCoords ?? [];
    const coordMap = new Map(coords.map((c) => [c.id, c]));
    const panel = buildSurfacePanelCss(ds, node.styleTokens?.surface, node.styleTokens?.shape, node.styleTokens?.frame);
    const accentCss = getColorCss(ds, '{color.accent.primary}');
    const secCss = getColorCss(ds, '{color.accent.secondary}');
    const mutedCss = getColorCss(ds, '{color.border.subtle}');
    const textPrim = getColorCss(ds, '{color.text.primary}');

    const edgesSvg: string[] = [];
    for (const sc of coords) {
      for (const targetId of sc.connectTo ?? []) {
        const dst = coordMap.get(targetId);
        if (!dst) continue;
        const unlocked = stateMap.get(sc.id)?.state === 'unlocked';
        edgesSvg.push(
          `<line x1="${sc.x * 100}%" y1="${sc.y * 100}%" x2="${dst.x * 100}%" y2="${dst.y * 100}%" stroke="${unlocked ? accentCss : mutedCss}" stroke-width="${unlocked ? 2.5 : 1.5}" ${unlocked ? '' : 'stroke-dasharray="6 5"'} />`
        );
      }
    }

    const nodesHtml = coords
      .map((sc) => {
        const st = String(stateMap.get(sc.id)?.state ?? 'locked');
        const col = st === 'unlocked' ? accentCss : st === 'available' ? secCss : mutedCss;
        return `<div data-graph-node="${esc(sc.id)}" style="position:absolute;left:${sc.x * 100}%;top:${sc.y * 100}%;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;gap:4px;">
          <div style="width:44px;height:44px;border-radius:10px;transform:rotate(45deg);background:rgba(12,15,24,0.92);border:2px solid ${col};box-shadow:0 0 ${st === 'unlocked' ? 16 : 0}px ${col};display:flex;align-items:center;justify-content:center;">
            <div style="transform:rotate(-45deg);">${renderGameIconSvg(st === 'unlocked' ? 'star' : st === 'available' ? 'spark' : 'shield', 18, col)}</div>
          </div>
          <span style="padding:2px 7px;border-radius:4px;background:rgba(8,10,16,0.84);font-size:11px;font-weight:800;color:${textPrim};white-space:nowrap;">${esc(sc.label)}</span>
        </div>`;
      })
      .join('');

    return `<div ${commonAttrs} style="${posStyle}${poseStyle}${panel.css};${focusRingCss}width:700px;height:380px;z-index:3;">
      ${panel.ornamentsHtml}
      <svg style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;">${edgesSvg.join('')}</svg>
      ${nodesHtml}
    </div>`;
  }

  if (node.kind === 'Grid') {
    const cols = node.layout?.columns ?? 4;
    const gap = getDimPx(ds, node.layout?.gapToken, 12);
    if (Array.isArray(node.children) && node.children.length > 0) {
      const childrenHtml = node.children.map((c) => renderNode(c, ctx, 'grid')).join('');
      return `<div ${commonAttrs} style="${posStyle}${poseStyle}${focusRingCss}display:grid;grid-template-columns:repeat(${cols}, minmax(0, 1fr));gap:${gap}px;box-sizing:border-box;z-index:2;">${childrenHtml}</div>`;
    }

    const items = Array.isArray(boundVal) ? (boundVal as Array<Record<string, unknown>>) : [];
    const slotPx = getDimPx(ds, node.styleTokens?.slotSize ?? '{sizing.slot.md}', 68);
    const insetFill = getColorCss(ds, '{color.surface.inset}');
    const textPrim = getColorCss(ds, '{color.text.primary}');

    const slotsHtml = (items.length > 0 ? items.slice(0, 12) : Array.from({ length: cols * 2 }, () => null))
      .map((it) => {
        if (!it) {
          return `<div style="width:${slotPx}px;height:${slotPx}px;border-radius:8px;background:${insetFill};border:1px dashed rgba(255,255,255,0.14);display:flex;align-items:center;justify-content:center;font-size:10px;opacity:0.45;">EMPTY</div>`;
        }
        const { dual, colorCss } = getDual(ds, tierIntentRef(it.rarity));
        return `<div style="position:relative;width:${slotPx}px;height:${slotPx}px;border-radius:8px;background:${insetFill};border:1.5px solid ${colorCss};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;padding:4px;">
          ${renderGameIconSvg(String(it.iconId ?? 'gem'), 22, colorCss)}
          <span style="font-size:10px;font-weight:700;color:${textPrim};max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(it.name)}</span>
          <span style="position:absolute;top:3px;left:3px;">${renderDualBadgeMarkerSvg(dual, colorCss)}</span>
          <span style="position:absolute;bottom:2px;right:5px;font-size:10px;font-weight:800;color:${colorCss};">×${esc(it.qty ?? 1)}</span>
        </div>`;
      })
      .join('');

    return `<div ${commonAttrs} style="${posStyle}${poseStyle}${focusRingCss}display:grid;grid-template-columns:repeat(${cols}, ${slotPx}px);gap:${gap}px;">${slotsHtml}</div>`;
  }

  // =========================================================================
  // PRIMITIVES
  // =========================================================================
  if (node.kind === 'ChoiceDeck') {
    const choices = Array.isArray(boundVal) ? (boundVal as Array<Record<string, unknown>>).slice(0, 3) : [];
    const gap = getDimPx(ds, node.layout?.gapToken, 24);
    const selIdx = Number(ctx.interactiveState?.[node.id] ?? node.props?.selectedIndex ?? 1);
    const fontDisp = getFontFamilyCss(ds, '{typography.family.display}');
    const textPrim = getColorCss(ds, '{color.text.primary}');
    const textSec = getColorCss(ds, '{color.text.secondary}');

    const cardsHtml = choices
      .map((ch, idx) => {
        const isSel = idx === selIdx;
        const { dual, colorCss } = getDual(ds, tierIntentRef(ch.rarity, 'info'));
        const panel = buildSurfacePanelCss(
          ds,
          isSel ? '{surface.elevated}' : '{surface.panel}',
          '{shape.card}',
          '{frame.panel}'
        );
        return `<div data-choice-node="${esc(node.id)}" data-choice-index="${idx}" style="position:relative;width:238px;min-height:300px;${panel.css};border-color:${colorCss};transform:translateY(${isSel ? -10 : 0}px) scale(${isSel ? 1.04 : 1});padding:18px;display:flex;flex-direction:column;justify-content:space-between;gap:12px;cursor:pointer;transition:transform var(--gdt-duration-fast, 150ms) var(--gdt-easing-smooth, ease);">
          ${panel.ornamentsHtml}
          <div style="display:flex;align-items:center;justify-content:space-between;">
            <span style="font-size:11px;font-weight:800;color:${colorCss};letter-spacing:0.06em;">${esc(ch.tag)}</span>
            ${renderDualBadgeMarkerSvg(dual, colorCss)}
          </div>
          <div style="height:84px;border-radius:8px;background:rgba(0,0,0,0.24);border:1px solid ${colorCss};display:flex;align-items:center;justify-content:center;">
            ${renderGameIconSvg(dual?.iconId ?? 'crown', 38, colorCss)}
          </div>
          <div>
            <div style="font-family:${fontDisp};font-size:20px;font-weight:900;color:${textPrim};">${esc(ch.title)}</div>
            <div style="font-size:13px;line-height:1.4;color:${textSec};margin-top:6px;">${esc(ch.desc)}</div>
          </div>
          <div style="padding:7px 10px;border-radius:6px;background:${colorCss};color:#101218;text-align:center;font-family:${fontDisp};font-weight:900;font-size:13px;">
            ${isSel ? '선택됨' : '선택'}
          </div>
        </div>`;
      })
      .join('');

    return `<div ${commonAttrs} style="${posStyle}${poseStyle}${focusRingCss}display:flex;flex-direction:row;align-items:stretch;gap:${gap}px;z-index:4;">${cardsHtml}</div>`;
  }

  if (node.kind === 'Button' || node.kind === 'HoldButton') {
    const label =
      boundVal ??
      node.props?.label ??
      (node as { text?: unknown }).text ??
      node.label ??
      node.id;
    const bgTokenRef = node.styleTokens?.background;
    const cs = bindNodeStyle(ds, node, { focused: isFocused });
    const isPrimary = cs.chain.includes('component.buttonPrimary');
    const shape = getShape(ds, cs.ref('shape', node.styleTokens?.shape));
    const frameDef = getFrame(ds, cs.ref('frame', node.styleTokens?.frame));
    const shapeCss = compileShapeCss(shape);
    const minH = getDimPx(ds, cs.ref('minHeight'), ds.ergonomics.minHitTargetPx);
    const fSize = getDimPx(ds, cs.ref('fontSize', node.styleTokens?.fontSize), 15);
    const fontBtn = getFontFamilyCss(ds, cs.ref('fontFamily', node.styleTokens?.fontFamily));
    const fontWeight = getFontWeight(ds, cs.ref('fontWeight'), isPrimary ? 800 : 700);

    const accentCss = getColorCss(ds, cs.ref('accentColor', node.styleTokens?.accentColor));
    // On a primary button the accent override also recolors the fill and outline
    const primaryAccent = isPrimary ? node.styleTokens?.accentColor : undefined;
    const bgCss = getColorCss(
      ds,
      cs.ref('background', bgTokenRef ?? primaryAccent),
      getColorCss(ds, primaryAccent ?? cs.base('background'))
    );
    const fgCss = getColorCss(ds, cs.ref('textColor', node.styleTokens?.textColor ?? node.styleTokens?.color));
    const borderCss = getColorCss(
      ds,
      cs.ref('borderColor', node.styleTokens?.borderColor ?? node.styleTokens?.border ?? primaryAccent)
    );
    const lip = frameDef?.bottomLipDepth ?? 2;

    const paddingY = ds.spec.taste ? getDimPx(ds, '{spacing.xs}', 9) : 9;
    const paddingX = ds.spec.taste ? Math.max(16, getDimPx(ds, '{spacing.md}', 20)) : 20;

    const holdVal = frame?.values.find((v) => v.valueMode === 'holdRing');
    const holdPct = node.kind === 'HoldButton' && holdVal ? Math.round(holdVal.progress01 * 100) : 0;
    const iconHtml = node.props?.iconId
      ? renderGameIconSvg(String(node.props.iconId), 16, fgCss)
      : '';
    const isAbsPos = posStyle.includes('position:absolute');

    return `<button type="button" ${commonAttrs}${cs.rootAttrs('background', 'shape', 'frame', 'borderColor', 'textColor', 'fontFamily', 'fontSize', 'fontWeight', 'minHeight')} style="${posStyle}${poseStyle}${focusRingCss}position:${isAbsPos ? 'absolute' : 'relative'};flex-shrink:0;min-height:${minH}px;padding:${paddingY}px ${paddingX}px;background:${bgCss};color:${fgCss};border:${frameDef?.strokeWidth ?? 1.5}px solid ${borderCss};${shapeCss.borderRadius ? `border-radius:${shapeCss.borderRadius};` : ''}${shapeCss.clipPath ? `clip-path:${shapeCss.clipPath};` : ''}${shapeCss.transformSkew && !poseStyle ? `transform:${shapeCss.transformSkew};` : ''}box-shadow:0 ${lip}px 0 rgba(0,0,0,0.45);font-family:${fontBtn};font-size:${fSize}px;font-weight:${fontWeight};letter-spacing:0.02em;display:inline-flex;align-items:center;justify-content:center;gap:8px;white-space:nowrap;cursor:pointer;box-sizing:border-box;overflow:hidden;">
      ${node.kind === 'HoldButton' ? `<span${cs.innerAttrs('accentColor')} style="position:absolute;inset:0;width:${holdPct}%;background:${accentCss};opacity:0.32;pointer-events:none;"></span>` : ''}
      ${iconHtml}
      <span style="${overflowCss(node.overflowPolicy ?? 'ellipsis')}">${esc(label)}</span>
    </button>`;
  }

  if (node.kind === 'StatGauge') {
    const rawNum = typeof boundVal === 'number' ? boundVal : Number(node.props?.value ?? 75);
    const maxVal = Number(node.props?.max ?? 100);
    const { dual, colorCss } = getDual(ds, node.styleTokens?.semantic ?? '{semantic.intent.danger}');
    const trackCss = getColorCss(ds, node.styleTokens?.trackColor ?? '{color.surface.inset}');
    const lagCss = getColorCss(ds, node.styleTokens?.lagColor ?? '{color.fx.accentGlow}');
    const textPrim = getColorCss(ds, '{color.text.primary}');

    const liveLag = frame?.values.find((v) => v.valueMode === 'lagGauge');
    const curVal = liveLag ? liveLag.primaryValue : rawNum;
    const lagVal = liveLag ? liveLag.lagValue : Math.min(maxVal, rawNum + 8);
    const curPct = Math.max(0, Math.min(100, (curVal / maxVal) * 100));
    const lagPct = Math.max(curPct, Math.min(100, (lagVal / maxVal) * 100));

    return `<div ${commonAttrs} style="${posStyle}${poseStyle}${focusRingCss}width:100%;min-width:200px;display:flex;flex-direction:column;gap:4px;box-sizing:border-box;">
      <div style="display:flex;align-items:center;justify-content:space-between;font-size:12px;font-weight:800;color:${textPrim};">
        <span style="display:inline-flex;align-items:center;gap:5px;">
          ${renderDualBadgeMarkerSvg(dual, colorCss)}
          ${esc(node.props?.label ?? node.label ?? dual?.label ?? 'STAT')}
        </span>
        <span>${Math.round(curVal)} / ${maxVal}</span>
      </div>
      <div style="position:relative;height:13px;border-radius:4px;background:${trackCss};border:1px solid rgba(255,255,255,0.18);overflow:hidden;">
        <div style="position:absolute;inset-block:0;inset-inline-start:0;width:${lagPct.toFixed(1)}%;background:${lagCss};opacity:0.85;"></div>
        <div style="position:absolute;inset-block:0;inset-inline-start:0;width:${curPct.toFixed(1)}%;background:${colorCss};"></div>
      </div>
    </div>`;
  }

  if (node.kind === 'CurrencyRoller') {
    const baseNum = typeof boundVal === 'number' ? boundVal : Number(node.props?.value ?? 0);
    const liveRoller = frame?.values.find((v) => v.valueMode === 'rollingCounter');
    const displayNum = liveRoller && String(node.props?.prefix) === 'GOLD' ? liveRoller.primaryValue : baseNum;
    const bump = frame && String(node.props?.prefix) === 'GOLD' ? frame.arrivalBumpScale : 1;
    const colorCss = getColorCss(ds, node.styleTokens?.textColor ?? node.styleTokens?.color ?? '{color.accent.primary}');
    const fontDisp = getFontFamilyCss(ds, node.styleTokens?.fontFamily ?? '{typography.family.display}');

    return `<div ${commonAttrs} style="${posStyle}transform:scale(${bump.toFixed(3)});display:inline-flex;align-items:center;gap:6px;font-family:${fontDisp};font-weight:800;font-size:17px;color:${colorCss};">
      ${renderGameIconSvg(String(node.props?.iconId ?? 'coin'), 17, colorCss)}
      <span style="opacity:0.75;font-size:11px;">${esc(node.props?.prefix ?? node.label ?? '')}</span>
      <span>${displayNum.toLocaleString()}</span>
    </div>`;
  }

  if (node.kind === 'Badge') {
    const text = boundVal ?? node.props?.label ?? (node as { text?: unknown }).text ?? node.label ?? '';
    const { dual, colorCss } = getDual(ds, node.styleTokens?.semantic ?? '{semantic.intent.info}');
    return `<div ${commonAttrs} style="${posStyle}${poseStyle}display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:6px;background:rgba(10,12,18,0.78);border:1.5px solid ${colorCss};color:${colorCss};font-size:12px;font-weight:800;letter-spacing:0.05em;width:fit-content;">
      ${renderDualBadgeMarkerSvg(dual, colorCss)}
      <span style="${overflowCss(node.overflowPolicy)}">${esc(text)}</span>
    </div>`;
  }

  if (node.kind === 'Slot') {
    const cs = bindNodeStyle(ds, node, { focused: isFocused });
    const slotPx = getDimPx(ds, cs.ref('size', node.styleTokens?.slotSize), 68);
    const insetFill = getColorCss(ds, cs.ref('background', node.styleTokens?.background));
    const borderCss = getColorCss(ds, cs.ref('borderColor', node.styleTokens?.borderColor ?? node.styleTokens?.border));
    const borderPx = getDimPx(ds, cs.ref('borderWidth'), 1.5);
    const textPrim = getColorCss(ds, cs.ref('textColor', node.styleTokens?.color));
    const shape = getShape(ds, cs.ref('shape', node.styleTokens?.shape));
    const shapeCss = compileShapeCss(shape);
    const innerHtml =
      Array.isArray(node.children) && node.children.length > 0
        ? node.children.map((c) => renderNode(c, ctx, 'flex-col')).join('')
        : `${node.props?.iconId ? renderGameIconSvg(String(node.props.iconId), 22, textPrim) : ''}${
            node.props?.label || node.label
              ? `<span${cs.innerAttrs('textColor', 'fontSize', 'fontWeight')} style="font-size:${getDimPx(ds, cs.ref('fontSize'), 11)}px;font-weight:${getFontWeight(ds, cs.ref('fontWeight'), 700)};color:${textPrim};">${esc(node.props?.label ?? node.label)}</span>`
              : ''
          }`;
    return `<div ${commonAttrs}${cs.rootAttrs('background', 'shape', 'borderColor', 'borderWidth', 'size')} style="${posStyle}${poseStyle}${focusRingCss}width:${slotPx}px;height:${slotPx}px;background:${insetFill};border:${borderPx}px solid ${borderCss};${shapeCss.borderRadius ? `border-radius:${shapeCss.borderRadius};` : 'border-radius:8px;'}display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;padding:6px;box-sizing:border-box;">${innerHtml}</div>`;
  }

  if (node.kind === 'Icon') {
    const colorCss = getColorCss(ds, node.styleTokens?.color ?? '{color.accent.primary}');
    const size = getDimPx(ds, node.styleTokens?.size ?? '{sizing.icon.md}', 24);
    const iconId = String(node.props?.iconId ?? node.label ?? 'spark');
    return `<div ${commonAttrs} style="${posStyle}${poseStyle}display:inline-flex;align-items:center;justify-content:center;">${renderGameIconSvg(iconId, size, colorCss)}</div>`;
  }

  if (node.kind === 'CutinBanner') {
    const title = boundVal ?? node.props?.label ?? node.label ?? 'WARNING';
    const sub = node.props?.subtitle ?? '';
    const accentCss = getColorCss(ds, node.styleTokens?.accentColor ?? '{color.accent.danger}');
    const textCss = getColorCss(ds, node.styleTokens?.textColor ?? '{color.text.primary}');
    const fontDisp = getFontFamilyCss(ds, node.styleTokens?.fontFamily ?? '{typography.family.display}');
    const panel = buildSurfacePanelCss(ds, node.styleTokens?.surface, node.styleTokens?.shape);

    return `<div ${commonAttrs} style="${posStyle}${poseStyle}${panel.css};border-color:${accentCss};padding:12px 36px;text-align:center;z-index:10;min-width:420px;">
      <div style="font-size:11px;font-weight:800;letter-spacing:0.16em;color:${accentCss};">${esc(sub)}</div>
      <div style="font-family:${fontDisp};font-size:28px;font-weight:900;letter-spacing:0.06em;color:${textCss};${overflowCss(node.overflowPolicy)}">${esc(title)}</div>
    </div>`;
  }

  if (node.kind === 'DialogBox') {
    const dlg = (typeof boundVal === 'object' && boundVal !== null ? boundVal : {}) as Record<string, unknown>;
    const panel = buildSurfacePanelCss(ds, node.styleTokens?.surface, node.styleTokens?.shape, node.styleTokens?.frame);
    const speakerCss = getColorCss(ds, node.styleTokens?.speakerColor ?? '{color.accent.primary}');
    const textCss = getColorCss(ds, node.styleTokens?.textColor ?? '{color.text.primary}');
    const fSize = getDimPx(ds, node.styleTokens?.fontSize ?? '{typography.size.lg}', 20);
    const lh = ds.scriptProfile.lineHeightMultiplier;

    return `<div ${commonAttrs} style="${posStyle}${poseStyle}${panel.css};padding:20px 28px;width:min(860px, 88%);z-index:6;">
      ${panel.ornamentsHtml}
      <div style="display:flex;align-items:baseline;gap:10px;margin-bottom:8px;">
        <span style="font-size:18px;font-weight:900;color:${speakerCss};letter-spacing:0.04em;">${esc(dlg.speaker ?? node.props?.speaker ?? 'SPEAKER')}</span>
        <span style="font-size:12px;opacity:0.7;color:${textCss};">${esc(dlg.title ?? node.props?.title ?? '')}</span>
      </div>
      <div style="font-size:${fSize}px;line-height:${lh};color:${textCss};${overflowCss('wrap')}">${esc(dlg.line ?? node.props?.text ?? (node as { text?: unknown }).text ?? '')}</div>
    </div>`;
  }

  if (node.kind === 'Tabs' || node.kind === 'SegmentedControl') {
    const childTabs = Array.isArray(node.children) && node.children.length > 0 ? node.children : null;
    const propTabsRaw = node.props?.tabs;
    const propTabs =
      typeof propTabsRaw === 'string'
        ? propTabsRaw.split(',').map((s) => s.trim()).filter(Boolean)
        : null;
    const tabs: string[] = childTabs
      ? childTabs.map((c) => String(c.props?.label ?? (c as { text?: unknown }).text ?? c.label ?? c.id))
      : Array.isArray(boundVal)
        ? boundVal.map(String)
        : propTabs && propTabs.length > 0
          ? propTabs
          : ['탭 1', '탭 2'];

    const detectedChildActive = childTabs
      ? childTabs.findIndex(
          (c) =>
            c.props?.active === true ||
            c.props?.variant === 'primary' ||
            Boolean(c.styleTokens?.background && c.styleTokens.background.includes('accent'))
        )
      : -1;
    const defaultActive = detectedChildActive >= 0 ? detectedChildActive : Number(node.props?.activeIndex ?? 0);
    const activeIdx = Number(ctx.interactiveState?.[node.id] ?? defaultActive);

    const isVertical = node.layout?.direction === 'vertical';
    const gap = getDimPx(ds, node.layout?.gapToken, 8);
    const itemCss = (selected: boolean) => {
      const cs = bindNodeStyle(ds, node, { selected });
      const accentRef = selected ? node.styleTokens?.accentColor : undefined;
      const shapeCss = compileShapeCss(getShape(ds, cs.ref('shape', node.styleTokens?.shape)));
      return {
        radius: shapeCss.borderRadius ?? '6px',
        background: getColorCss(ds, cs.ref('background', accentRef)),
        color: getColorCss(ds, cs.ref('textColor'), '#111318'),
        border: `${getDimPx(ds, cs.ref('borderWidth'), 1)}px solid ${getColorCss(ds, cs.ref('borderColor', accentRef))}`,
        fontSize: getDimPx(ds, cs.ref('fontSize'), isVertical ? 14 : 13),
        weight: getFontWeight(ds, cs.ref('fontWeight'), selected ? 800 : 600),
        // Centering is only needed, and only written, once a part asks for a height
        height: cs.ref('minHeight')
          ? `min-height:${getDimPx(ds, cs.ref('minHeight'), 0)}px;display:inline-flex;align-items:center;justify-content:${isVertical ? 'flex-start' : 'center'};box-sizing:border-box;`
          : '',
        attrs: cs.rootAttrs('background', 'shape', 'borderColor', 'borderWidth', 'textColor', 'fontSize', 'fontWeight', 'minHeight'),
      };
    };
    const restCss = itemCss(false);
    const activeCss = itemCss(true);
    const labelCss = getColorCss(ds, bindNodeStyle(ds, node).ref('labelColor'));

    const itemsHtml = tabs
      .slice(0, 8)
      .map((t, i) => {
        const css = i === activeIdx ? activeCss : restCss;
        return `<span data-tab-node="${esc(node.id)}" data-tab-index="${i}"${css.attrs} style="padding:${isVertical ? '11px 16px' : '7px 14px'};border-radius:${css.radius};background:${css.background};color:${css.color};border:${css.border};font-size:${css.fontSize}px;font-weight:${css.weight};text-align:${isVertical ? 'left' : 'center'};cursor:pointer;white-space:nowrap;${css.height}">${esc(t)}</span>`;
      })
      .join('');

    const containerStyle = isVertical
      ? `${posStyle}${poseStyle}${focusRingCss}display:flex;flex-direction:column;gap:${gap}px;min-width:210px;flex-shrink:0;padding-inline-end:8px;box-sizing:border-box;`
      : `${posStyle}${poseStyle}${focusRingCss}display:flex;align-items:center;gap:${gap}px;flex-wrap:wrap;box-sizing:border-box;`;

    return `<div ${commonAttrs} style="${containerStyle}">
      ${
        node.props?.label || (isVertical && node.label)
          ? `<span style="font-size:12px;font-weight:700;color:${labelCss};margin-bottom:${isVertical ? '4px' : '0'};margin-inline-end:${isVertical ? '0' : '8px'};">${esc(node.props?.label ?? node.label)}</span>`
          : ''
      }
      ${itemsHtml}
    </div>`;
  }

  if (node.kind === 'Slider') {
    const val =
      typeof ctx.interactiveState?.[node.id] === 'number'
        ? Number(ctx.interactiveState[node.id])
        : typeof boundVal === 'number'
          ? boundVal
          : Number(node.props?.value ?? 75);
    const max = Number(node.props?.max ?? 100);
    const pct = Math.max(0, Math.min(100, (val / max) * 100));
    const cs = bindNodeStyle(ds, node, { focused: isFocused });
    const accentCss = getColorCss(ds, cs.ref('accentColor', node.styleTokens?.accentColor ?? node.styleTokens?.color));
    const trackCss = getColorCss(ds, cs.ref('background', node.styleTokens?.trackColor ?? node.styleTokens?.background));
    const labelCss = getColorCss(ds, cs.ref('labelColor', node.styleTokens?.textColor));
    const trackBorder = `${getDimPx(ds, cs.ref('borderWidth'), 1)}px solid ${getColorCss(ds, cs.ref('borderColor'))}`;

    return `<div ${commonAttrs}${cs.rootAttrs()} data-slider-node="${esc(node.id)}" data-slider-max="${max}" style="${posStyle}${poseStyle}${focusRingCss}display:flex;flex-direction:column;gap:6px;width:100%;min-width:160px;cursor:pointer;box-sizing:border-box;">
      <div${cs.innerAttrs('labelColor')} style="display:flex;justify-content:space-between;align-items:center;font-size:13px;font-weight:700;color:${labelCss};">
        <span>${esc(node.props?.label ?? node.label ?? node.id)}</span>
        <span${cs.innerAttrs('accentText')} style="color:${accentCss};font-variant-numeric:tabular-nums;">${Math.round(val)}%</span>
      </div>
      <div${cs.innerAttrs('background', 'borderColor', 'borderWidth')} style="height:10px;border-radius:99px;background:${trackCss};border:${trackBorder};overflow:hidden;">
        <div${cs.innerAttrs('accentColor')} style="width:${pct}%;height:100%;background:${accentCss};border-radius:99px;"></div>
      </div>
    </div>`;
  }

  if (node.kind === 'Toggle') {
    const on =
      ctx.interactiveState?.[node.id] !== undefined
        ? Boolean(ctx.interactiveState[node.id])
        : boundVal !== undefined
          ? Boolean(boundVal)
          : Boolean(node.props?.checked ?? true);
    const cs = bindNodeStyle(ds, node, { selected: on, focused: isFocused });
    const pillRef = cs.ref('background', on ? node.styleTokens?.accentColor ?? node.styleTokens?.color : undefined);
    // No token matches the translucent white of the off pill, so it stays a literal until a style sets one
    const pillBg = pillRef ? getColorCss(ds, pillRef) : 'rgba(255,255,255,0.14)';
    const pillText = getColorCss(ds, cs.ref('textColor', on ? undefined : node.styleTokens?.textColor), '#101318');
    const labelCss = getColorCss(ds, cs.ref('labelColor', node.styleTokens?.textColor));
    return `<div ${commonAttrs}${cs.rootAttrs()} data-toggle-node="${esc(node.id)}" style="${posStyle}${poseStyle}${focusRingCss}width:100%;display:flex;align-items:center;justify-content:space-between;gap:16px;cursor:pointer;box-sizing:border-box;">
      <span${cs.innerAttrs('labelColor')} style="font-size:14px;font-weight:700;color:${labelCss};">${esc(node.props?.label ?? node.label ?? node.id)}</span>
      <span${cs.innerAttrs('background', 'textColor')} style="padding:5px 14px;border-radius:99px;background:${pillBg};color:${pillText};font-size:11.5px;font-weight:900;flex-shrink:0;">${on ? 'ON' : 'OFF'}</span>
    </div>`;
  }

  if (node.kind === 'Divider') {
    const frameDef = getFrame(ds, node.styleTokens?.frame ?? '{frame.panel}');
    const col = getColorCss(ds, node.styleTokens?.color ?? '{color.border.subtle}');
    return `<div ${commonAttrs} style="width:100%;flex-shrink:0;">${renderDividerSvg(frameDef?.dividerStyle, col)}</div>`;
  }

  if (node.kind === 'VectorCrest') {
    const prim = getColorCss(ds, node.styleTokens?.primaryColor ?? node.styleTokens?.color ?? '{color.accent.primary}');
    const sec = getColorCss(ds, node.styleTokens?.secondaryColor ?? '{color.border.default}');
    return `<div ${commonAttrs} style="${posStyle}${poseStyle}display:inline-flex;align-items:center;justify-content:center;">
      <svg width="64" height="64" viewBox="0 0 64 64">
        <polygon points="32,4 58,18 58,46 32,60 6,46 6,18" fill="none" stroke="${sec}" stroke-width="2"/>
        <polygon points="32,11 50,32 32,53 14,32" fill="none" stroke="${prim}" stroke-width="2.2"/>
        <circle cx="32" cy="32" r="6" fill="${prim}"/>
      </svg>
    </div>`;
  }

  if (node.kind === 'InputPrompt') {
    const glyph = resolveInputGlyphLabel(ds.spec.inputGlyphMode, String(node.props?.action ?? 'confirm'));
    const accentCss = getColorCss(ds, node.styleTokens?.accentColor ?? '{color.accent.primary}');
    const textCss = getColorCss(ds, node.styleTokens?.textColor ?? '{color.text.secondary}');
    return `<div ${commonAttrs} style="${posStyle}${poseStyle}display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:6px;background:rgba(8,10,16,0.76);border:1px solid rgba(255,255,255,0.16);">
      <span style="padding:2px 7px;border-radius:4px;background:${accentCss};color:#101218;font-size:11px;font-weight:900;">${esc(glyph)}</span>
      <span style="font-size:11px;font-weight:800;color:${textCss};">${esc(node.props?.label ?? node.label ?? '')}</span>
    </div>`;
  }

  // Default: Text
  const textContent =
    boundVal ??
    node.props?.text ??
    (node as { text?: unknown }).text ??
    node.props?.label ??
    node.label ??
    '';
  const sizeRef = node.styleTokens?.fontSize ?? '{typography.size.md}';
  const isHeadingSize = sizeRef.includes('xl') || sizeRef.includes('2xl') || sizeRef.includes('lg');
  const colorCss = getColorCss(ds, node.styleTokens?.color ?? '{color.text.primary}');
  const fontCss = getFontFamilyCss(
    ds,
    node.styleTokens?.fontFamily ?? (isHeadingSize ? '{typography.family.display}' : '{typography.family.ui}')
  );
  const fSize = getDimPx(ds, sizeRef, 16);
  const fWeight = getFontWeight(ds, node.styleTokens?.fontWeight, isHeadingSize ? 800 : 500);

  return `<div ${commonAttrs} style="${posStyle}${poseStyle}color:${colorCss};font-family:${fontCss};font-size:${fSize}px;font-weight:${fWeight};line-height:${ds.scriptProfile.lineHeightMultiplier};${overflowCss(node.overflowPolicy)}">${esc(textContent)}</div>`;
}

/** Converts a DTCG token path (e.g. "color.surface.hudBackplate") to a CSS custom property ("--gdt-color-surface-hud-backplate") */
function tokenPathToCssVarName(path: string): string {
  const kebab = path
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  return `--gdt-${kebab}`;
}

/** Compiles live Design System tokens into a CSS custom property map for both inline styles and iframe postMessage updates */
export function buildDesignSystemCssVarsMap(source: ResolvedDesignSystem): Record<string, string> {
  const ds = withoutMalformedTokens(source);
  const map: Record<string, string> = {};
  const push = (name: string, value: string) => {
    if (!value || name in map) return;
    map[name] = value;
  };

  // 1. All compiled colors (both RGBA CSS and raw HEX helpers)
  for (const [path, col] of Object.entries(ds.compiledColors)) {
    push(tokenPathToCssVarName(path), col.rgbaCss);
    if (path.startsWith('color.')) {
      const hexName = tokenPathToCssVarName(path).replace(/^--gdt-color-/, '--gdt-hex-');
      push(hexName, col.hex);
    }
  }

  // 2. Typography families, sizes, weights
  push('--gdt-font-display', getFontFamilyCss(ds, '{typography.family.display}'));
  push('--gdt-font-ui', getFontFamilyCss(ds, '{typography.family.ui}'));
  push('--gdt-font-mono', getFontFamilyCss(ds, '{typography.family.mono}'));
  for (const sz of ['xs', 'sm', 'md', 'lg', 'xl', '2xl']) {
    const px = getDimPx(ds, `{typography.size.${sz}}`, 0);
    if (px > 0) push(`--gdt-font-size-${sz}`, `${px}px`);
  }
  push('--gdt-font-weight-heading', String(getFontWeight(ds, '{typography.weight.heading}', 800)));
  push('--gdt-font-weight-body', String(getFontWeight(ds, '{typography.weight.body}', 500)));

  // 3. Spacing & control sizing
  for (const sp of ['xs', 'sm', 'md', 'lg', 'xl']) {
    const px = getDimPx(ds, `{spacing.${sp}}`, 0);
    if (px > 0) push(`--gdt-spacing-${sp}`, `${px}px`);
  }
  for (const ctl of ['sm', 'md', 'lg']) {
    const px = getDimPx(ds, `{sizing.control.${ctl}}`, 0);
    if (px > 0) push(`--gdt-control-${ctl}`, `${px}px`);
  }

  // 4. Shape, Frame, and Surface metrics
  const panelShape = getShape(ds, '{shape.panel}');
  const cardShape = getShape(ds, '{shape.card}');
  const btnShape = getShape(ds, '{shape.button}');
  const badgeShape = getShape(ds, '{shape.badge}');
  const panelFrame = getFrame(ds, '{frame.panel}');
  const panelSurf = getSurface(ds, '{surface.panel}');

  const formatCornersCss = (corners: number | [number, number, number, number] | undefined, fallback: number): string => {
    if (Array.isArray(corners) && corners.length > 0) {
      const allEqual = corners.every((v) => v === corners[0]);
      return allEqual ? `${corners[0]}px` : corners.map((v) => `${v}px`).join(' ');
    }
    if (typeof corners === 'number' && Number.isFinite(corners)) {
      return `${corners}px`;
    }
    return `${fallback}px`;
  };

  push('--gdt-radius-panel', formatCornersCss(panelShape?.corners, 12));
  push('--gdt-radius-card', formatCornersCss(cardShape?.corners, 10));
  push('--gdt-radius-button', formatCornersCss(btnShape?.corners, 8));
  push('--gdt-radius-badge', formatCornersCss(badgeShape?.corners, 999));
  push('--gdt-stroke-width', `${panelFrame?.strokeWidth ?? 1.5}px`);
  push('--gdt-bottom-lip', `${panelFrame?.bottomLipDepth ?? 2}px`);
  push('--gdt-glass-blur', `${panelSurf?.glassBlurPx ?? 0}px`);
  push('--gdt-sheen-intensity', String(Number((panelSurf?.sheenIntensity ?? 0.25).toFixed(3))));
  const shadowOpacity =
    typeof ds.tokens['material.shadow.opacity']?.resolvedValue === 'number'
      ? Number(ds.tokens['material.shadow.opacity'].resolvedValue)
      : 0.35;
  push('--gdt-shadow-opacity', String(shadowOpacity));

  // 5. Opacity, Typography Rhythm & Ergonomics
  for (const op of ['disabled', 'muted', 'subtle', 'overlay']) {
    const val = ds.tokens[`opacity.${op}`]?.resolvedValue;
    if (typeof val === 'number') push(`--gdt-opacity-${op}`, String(Number(val.toFixed(3))));
  }
  for (const lh of ['tight', 'normal', 'relaxed']) {
    const val = ds.tokens[`typography.lineHeight.${lh}`]?.resolvedValue;
    if (typeof val === 'number') push(`--gdt-line-height-${lh}`, String(Number(val.toFixed(3))));
  }
  for (const ls of ['tight', 'normal', 'wide']) {
    const px = getDimPx(ds, `{typography.letterSpacing.${ls}}`, Number.NaN);
    if (Number.isFinite(px)) push(`--gdt-letter-spacing-${ls}`, `${px}px`);
  }
  push('--gdt-safe-margin-top', `${ds.ergonomics.safeMarginPx.top}px`);
  push('--gdt-safe-margin-end', `${ds.ergonomics.safeMarginPx.end}px`);
  push('--gdt-safe-margin-bottom', `${ds.ergonomics.safeMarginPx.bottom}px`);
  push('--gdt-safe-margin-start', `${ds.ergonomics.safeMarginPx.start}px`);
  push('--gdt-min-hit-target', `${ds.ergonomics.minHitTargetPx}px`);

  // 6. Layer Z-Index Scale
  for (const lyr of ['hud', 'panel', 'floating', 'modal', 'toast', 'tooltip', 'critical']) {
    const z = ds.tokens[`layer.${lyr}`]?.resolvedValue;
    if (typeof z === 'number') push(`--gdt-layer-${lyr}`, String(Math.round(z)));
  }

  // 7. Elevation Shadows (elevation.0 .. elevation.4)
  for (const lvl of ['0', '1', '2', '3', '4']) {
    const el = ds.tokens[`elevation.${lvl}`]?.resolvedValue as GameElevationValue | undefined;
    if (el) {
      if (el.opacity <= 0.001 || (el.blurPx <= 0 && el.offsetY === 0 && el.spreadPx === 0)) {
        push(`--gdt-elevation-${lvl}`, 'none');
      } else {
        const blur = el.hardEdge ? 0 : el.blurPx;
        push(
          `--gdt-elevation-${lvl}`,
          `0 ${el.offsetY}px ${blur}px ${el.spreadPx}px rgba(0,0,0,${el.opacity.toFixed(2)})`
        );
      }
    }
  }

  // 8. Scrim Backdrop Tiers
  for (const tier of ['light', 'medium', 'heavy']) {
    const sc = ds.tokens[`scrim.${tier}`]?.resolvedValue as GameScrimValue | undefined;
    if (sc) {
      push(`--gdt-scrim-${tier}-bg`, `rgba(0,0,0,${sc.dimOpacity.toFixed(2)})`);
      push(`--gdt-scrim-${tier}-blur`, `${sc.blurPx}px`);
    }
  }

  // 9. Interaction 5-State Deltas
  for (const stName of ['hover', 'pressed', 'focused', 'selected', 'disabled']) {
    const st = ds.tokens[`interaction.${stName}`]?.resolvedValue as GameInteractionStateValue | undefined;
    if (st) {
      const bright = Math.max(0.55, Math.min(1.4, 1 + st.lightnessDelta * 2));
      push(`--gdt-interaction-${stName}-scale`, String(st.scale));
      push(`--gdt-interaction-${stName}-offset-y`, `${st.offsetYPx}px`);
      push(`--gdt-interaction-${stName}-opacity`, String(st.opacity));
      push(`--gdt-interaction-${stName}-brightness`, bright.toFixed(2));
      push(`--gdt-interaction-${stName}-saturation`, st.saturationScale.toFixed(2));
      push(`--gdt-interaction-${stName}-ring-width`, `${st.ringWidthPx}px`);
      push(`--gdt-interaction-${stName}-ring-offset`, `${st.ringOffsetPx}px`);
      push(`--gdt-interaction-${stName}-glow`, st.glowIntensity.toFixed(2));
    }
  }

  // 10. Base Motion Durations, Easings & In / Out / Loop Choreography Tokens
  for (const dName of ['instant', 'fast', 'normal', 'slow']) {
    const dur = ds.tokens[`motion.duration.${dName}`]?.resolvedValue as { value: number } | undefined;
    if (dur && typeof dur.value === 'number') {
      push(`--gdt-duration-${dName}`, `${Math.round(dur.value)}ms`);
    }
  }
  for (const eName of ['standard', 'overshoot', 'snap']) {
    const ease = ds.tokens[`motion.easing.${eName}`]?.resolvedValue as number[] | undefined;
    if (Array.isArray(ease) && ease.length === 4) {
      push(`--gdt-easing-${eName}`, `cubic-bezier(${ease.join(',')})`);
    }
  }
  for (const phase of ['in', 'out'] as const) {
    for (const role of ['panel', 'modal', 'item'] as const) {
      const mp = ds.tokens[`motion.${phase}.${role}`]?.resolvedValue as MotionPhaseValue | undefined;
      if (mp) {
        push(`--gdt-motion-${phase}-${role}-duration`, `${Math.round(mp.durationMs)}ms`);
        push(`--gdt-motion-${phase}-${role}-easing`, `cubic-bezier(${mp.easing.join(',')})`);
        push(`--gdt-motion-${phase}-${role}-offset-y`, `${mp.offsetYPx}px`);
        push(`--gdt-motion-${phase}-${role}-scale`, String(mp.scaleFrom));
        push(`--gdt-motion-${phase}-${role}-stagger`, `${Math.round(mp.staggerMs)}ms`);
      }
    }
  }
  const loopEaseCss = (wf: MotionLoopValue['waveform']): string => {
    switch (wf) {
      case 'stepped':
        return 'steps(4, end)';
      case 'sweep':
        return 'linear';
      case 'pulse':
        return 'cubic-bezier(0.35,0,0.25,1)';
      default:
        return 'ease-in-out';
    }
  };
  for (const tier of ['ambient', 'focus', 'attention'] as const) {
    const ml = ds.tokens[`motion.loop.${tier}`]?.resolvedValue as MotionLoopValue | undefined;
    if (ml) {
      push(`--gdt-motion-loop-${tier}-period`, `${Math.round(ml.periodMs)}ms`);
      push(`--gdt-motion-loop-${tier}-cycle`, `${Math.round(ml.periodMs + ml.restIntervalMs)}ms`);
      push(`--gdt-motion-loop-${tier}-amplitude`, String(Number(ml.amplitude.toFixed(3))));
      push(`--gdt-motion-loop-${tier}-easing`, loopEaseCss(ml.waveform));
    }
  }

  // 11. Universal UX Motion Grammar (Spatial/Effects Springs, Transitions, Feedback, Input, Accessibility, Clips)
  const toKebabPath = (p: string) =>
    p
      .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .toLowerCase();

  for (const [path, entry] of Object.entries(ds.tokens)) {
    const k = toKebabPath(path);
    const val = entry.resolvedValue;
    if (!val || typeof val !== 'object') continue;
    if (entry.type === 'motion.spring') {
      const sp = val as SpringPhysicsValue;
      const sampled = sampleSpringCurve(sp, 18);
      push(`--gdt-${k}-response-ms`, `${Math.round(sp.responseMs)}ms`);
      push(`--gdt-${k}-damping`, String(sp.dampingRatio));
      push(`--gdt-${k}-settling-ms`, `${sampled.durationMs}ms`);
      push(`--gdt-${k}-curve`, sampled.cssLinear);
    } else if (entry.type === 'motion.transition') {
      const tr = val as MotionTransitionValue;
      push(`--gdt-${k}-overlap`, String(tr.overlapRatio));
      push(`--gdt-${k}-travel`, `${tr.travelPx}px`);
      push(`--gdt-${k}-scale-delta`, String(tr.scaleDelta));
    } else if (entry.type === 'motion.feedback') {
      const fb = val as MotionFeedbackValue;
      push(`--gdt-${k}-duration`, `${Math.round(fb.durationMs)}ms`);
      push(`--gdt-${k}-secondary-duration`, `${Math.round(fb.secondaryDurationMs)}ms`);
      push(`--gdt-${k}-factor`, String(fb.factor));
      push(`--gdt-${k}-min-scale`, String(fb.minScale));
    } else if (entry.type === 'motion.inputProfile') {
      const ip = val as MotionInputProfileValue;
      push(`--gdt-${k}-motion-scale`, String(ip.motionScale));
      push(`--gdt-${k}-hover-weight`, String(ip.hoverWeight));
      push(`--gdt-${k}-focus-travel-ms`, `${Math.round(ip.focusTravelMs)}ms`);
      push(`--gdt-${k}-press-scale-weight`, String(ip.pressScaleWeight));
    } else if (entry.type === 'motion.accessibility') {
      const ac = val as MotionAccessibilityValue;
      push(`--gdt-${k}-reduced-scale`, String(ac.reducedMotionScale));
      push(`--gdt-${k}-reduced-crossfade`, `${Math.round(ac.reducedCrossfadeMs)}ms`);
      push(`--gdt-${k}-max-flash-hz`, String(ac.maxFlashHz));
    } else if (entry.type === 'motion.clip') {
      const cl = val as MotionClipValue;
      const slug = toKebabPath(path.replace(/^motion\.clip\./, ''));
      push(`--gdt-motion-clip-${slug}-duration`, `${resolveClipCycleMs(cl)}ms`);
    }
  }

  // 12. Every single-value token under its own path, so a token added by a project is usable in CSS too
  for (const [path, entry] of Object.entries(ds.tokens)) {
    const css = singleValueCss(entry.type, entry.resolvedValue);
    if (css) push(tokenPathToCssVarName(path), css);
  }

  return map;
}

function singleValueCss(type: string, value: unknown): string | undefined {
  if (type === 'dimension' || type === 'duration') {
    const { value: amount, unit } = value as { value: number; unit: string };
    return `${amount}${unit}`;
  }
  if (type === 'number' || type === 'fontWeight') return String(value);
  if (type === 'cubicBezier') return `cubic-bezier(${(value as number[]).join(',')})`;
  if (type === 'fontFamily') return fontStackCss(value as string[]);
  return undefined;
}

/**
 * The CSS of the parts made from the draft, for every screen document. It goes before the base and screen CSS,
 * so what those say about the page wins over the parts and a screen can adjust a part.
 */
export function buildSharedPartsCss(ds: ResolvedDesignSystem): string {
  return sanitizeCustomScreenCss(ds.spec.authoredDesign?.parts.css ?? '');
}

/** Compiles all `motion.clip.*` tokens into Web CSS @keyframes + `.gdt-clip-*` classes + accessibility fallbacks */
export function buildCompiledMotionClipsCss(source: ResolvedDesignSystem): string {
  const ds = withoutMalformedTokens(source);
  const blocks: string[] = [];
  const loopClasses: string[] = [];
  const spatialClasses: string[] = [];

  for (const [path, entry] of Object.entries(ds.tokens)) {
    if (entry.type !== 'motion.clip' || !entry.resolvedValue || typeof entry.resolvedValue !== 'object') {
      continue;
    }
    const cl = entry.resolvedValue as MotionClipValue;
    const compiled = compileMotionClipToCss(path, cl);
    blocks.push(compiled.css);
    if (cl.iterations === 0) loopClasses.push(`.${compiled.className}`);
    if (cl.domain === 'spatial') spatialClasses.push(`.${compiled.className}`);
  }

  if (loopClasses.length > 0) {
    blocks.push(
      `html.gdt-loops-paused :is(${loopClasses.join(', ')}) { animation-play-state: paused !important; }`,
      `html.gdt-motion-reduced :is(${loopClasses.join(', ')}) { animation: none !important; }`
    );
  }
  if (spatialClasses.length > 0) {
    blocks.push(
      `html.gdt-motion-reduced :is(${spatialClasses.join(', ')}) { animation-duration: var(--gdt-motion-accessibility-policy-reduced-crossfade, 150ms) !important; }`
    );
  }

  return blocks.join('\n');
}

/** Compiles live Design System tokens into an inline CSS custom property declaration list */
export function buildDesignSystemCssVars(ds: ResolvedDesignSystem): string {
  const map = buildDesignSystemCssVarsMap(ds);
  return Object.entries(map)
    .map(([k, v]) => `${k}:${v}`)
    .join(';') + ';';
}

export function sanitizeCustomScreenHtml(html: string): string {
  return String(html || '')
    // Comments stay whole, so a tag named in one does not take the markup up to the next closing tag with it
    .replace(/<!--(?:-?>|[\s\S]*?(?:--!?>|$))|<(script|style)\b[^>]*>[\s\S]*?<\/\1\b[^>]*(?:>|$)/gi, (m) => (m.startsWith('<!--') ? m : ''))
    .replace(/<\/?(?:script|iframe|object|embed|link|meta|base|style)\b[^>]*>/gi, '')
    .replace(/(?:href|src|xlink:href)\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*')/gi, '')
    .trim();
}

export function sanitizeCustomScreenCss(css: string): string {
  return String(css || '')
    .replace(/<\/style/gi, '')
    // Comments and strings stay, and font URLs hold semicolons of their own
    .replace(
      /\/\*[\s\S]*?(?:\*\/|$)|"(?:\\[\s\S]|[^"\\\n])*"|'(?:\\[\s\S]|[^'\\\n])*'|@import\b(?:url\([^)]*(?:\)|$)|"[^"]*"|'[^']*'|[^;"'])+;?/gi,
      (m) => (m.startsWith('@') ? '' : m)
    )
    .replace(/expression\s*\(/gi, 'blocked(')
    .replace(/javascript\s*:/gi, '')
    .replace(/url\s*\(\s*(['"]?)\s*https?:\/\/[^)]+\)/gi, 'none')
    .trim();
}

export function sanitizeCustomScreenJs(js: string): string {
  return String(js || '')
    .replace(/<\/script/gi, '<\\/script')
    .trim();
}

function collectSafeFontLinks(ctx: StageRenderContext): string {
  return safeFontLinks([
    ...(ctx.screen.spec.fontImports ?? []),
    ...(ctx.ds.spec.authoredDesign?.parts.fontImports ?? []),
    ...(ctx.ds.spec.conceptStyleReference?.fontImports ?? []),
  ]);
}

/** Stylesheet links for the given webfont URLs, limited to the font hosts a sandboxed page may use */
export function safeFontLinks(sources: readonly unknown[]): string {
  const urls = new Set<string>([
    'https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;700;800;900&display=swap',
  ]);
  for (const u of sources) {
    if (
      typeof u === 'string' &&
      /^https:\/\/(fonts\.googleapis\.com|cdn\.jsdelivr\.net|fastly\.jsdelivr\.net)\//i.test(u.trim())
    ) {
      urls.add(u.trim());
    }
  }
  return [...urls]
    .map((u) => `<link rel="stylesheet" href="${esc(u)}" />`)
    .join('\n');
}

const IFRAME_STUDIO_BRIDGE_JS = `(function(){
  var root = document.getElementById('gdt-stage-root');
  var feedbackMode = Boolean(window.__GDT_INIT_PIN_MODE__);
  var passthroughMode = false;
  var lastHoverId = null;
  var hoverRaf = 0;
  var pendingHoverTarget = null;
  var altDepthStack = null;
  var altDepthIndex = 0;
  var marqueeEl = null;
  var dragState = null;
  var suppressNextClick = false;

  function post(type, payload) {
    try {
      window.parent.postMessage(Object.assign({ __gdtStage: true, type: type }, payload || {}), '*');
    } catch (_) {}
  }

  function isInspectActive() {
    return feedbackMode && !passthroughMode;
  }

  function readRect(el) {
    var r = el.getBoundingClientRect();
    return {
      left: Math.max(0, Number(r.left.toFixed(1))),
      top: Math.max(0, Number(r.top.toFixed(1))),
      width: Math.max(4, Number(r.width.toFixed(1))),
      height: Math.max(4, Number(r.height.toFixed(1)))
    };
  }

  function isElementVisible(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el === document.documentElement || el === document.body || el === root) return false;
    if (el.id === 'gdt-fb-marquee') return false;
    var cs = window.getComputedStyle(el);
    if (!cs || cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0.01) return false;
    var r = el.getBoundingClientRect();
    return r.width >= 2 && r.height >= 2;
  }

  function findInspectable(rawEl) {
    if (!rawEl || !root) return null;
    var el = rawEl.nodeType === 1 ? rawEl : rawEl.parentElement;
    if (!el || !root.contains(el) || el === root) return null;
    if (el.id === 'gdt-fb-marquee') return null;

    // Normalize SVG inner shapes (<path>, <circle>, <g>, <use>, etc.) to their <svg> icon root
    if (el.closest) {
      var svgRoot = el.closest('svg');
      if (svgRoot && root.contains(svgRoot)) {
        el = svgRoot;
      }
    }

    while (el && el !== root && el !== document.body) {
      if (isElementVisible(el)) return el;
      el = el.parentElement;
    }
    return null;
  }

  function buildStableSelector(el) {
    var parts = [];
    var cur = el;
    var guard = 0;
    while (cur && cur !== root && cur !== document.body && guard++ < 14) {
      var explicitId = cur.getAttribute && cur.getAttribute('data-node-id');
      if (explicitId) {
        parts.unshift('[data-node-id="' + explicitId.replace(/"/g, '\\\\"') + '"]');
        return parts.join(' > ');
      }
      var tag = (cur.tagName || 'div').toLowerCase();
      var parent = cur.parentElement;
      if (parent) {
        var sameTagIdx = 0;
        var sameTagCount = 0;
        var siblings = parent.children;
        for (var i = 0; i < siblings.length; i++) {
          if ((siblings[i].tagName || '').toLowerCase() === tag) {
            sameTagCount++;
            if (siblings[i] === cur) sameTagIdx = sameTagCount;
          }
        }
        parts.unshift(sameTagCount > 1 ? (tag + ':nth-of-type(' + sameTagIdx + ')') : tag);
      } else {
        parts.unshift(tag);
      }
      cur = parent;
    }
    return '#gdt-stage-root > ' + parts.join(' > ');
  }

  function ensurePickId(el) {
    var explicitId = el.getAttribute && el.getAttribute('data-node-id');
    if (explicitId) return explicitId;
    var cached = el.getAttribute && el.getAttribute('data-gdt-pick-id');
    if (cached) return cached;
    var pid = 'pick:' + buildStableSelector(el);
    try { el.setAttribute('data-gdt-pick-id', pid); } catch (_) {}
    return pid;
  }

  function findElementByPickId(id) {
    if (!id || !root) return null;
    if (id.indexOf('pick:') === 0) {
      var byAttr = document.querySelector('[data-gdt-pick-id="' + CSS.escape(id) + '"]');
      if (byAttr) return byAttr;
      var sel = id.slice(5);
      try { return document.querySelector(sel); } catch (_) { return null; }
    }
    return document.querySelector('[data-node-id="' + CSS.escape(id) + '"]');
  }

  function cleanShortText(str, maxLen) {
    return String(str || '').replace(/\\s+/g, ' ').trim().slice(0, maxLen || 20);
  }

  function extractDirectText(el) {
    var out = '';
    for (var i = 0; i < el.childNodes.length; i++) {
      var n = el.childNodes[i];
      if (n.nodeType === 3) out += ' ' + (n.textContent || '');
    }
    return cleanShortText(out, 20);
  }

  function inferKindAndLabel(el) {
    var tag = (el.tagName || 'div').toLowerCase();
    var explicitKind = el.getAttribute('data-node-kind') || '';
    var explicitLabel = cleanShortText(el.getAttribute('data-node-label') || el.getAttribute('aria-label') || '', 20);
    var role = (el.getAttribute('role') || '').toLowerCase();
    var cls = typeof el.className === 'string' ? el.className.toLowerCase() : '';
    var directText = extractDirectText(el);
    var fullText = cleanShortText(el.textContent || '', 20);

    if (tag === 'svg' || (tag === 'i' && fullText.length <= 2) || (/\b(icon|ico|glyph)\b/.test(cls) && fullText.length <= 2)) {
      return { kind: 'Icon', label: explicitLabel || '아이콘' };
    }
    if (tag === 'img' || tag === 'picture' || tag === 'canvas') {
      return { kind: 'Image', label: explicitLabel || cleanShortText(el.getAttribute('alt') || '', 20) || '이미지' };
    }
    if (tag === 'hr' || /\b(divider|separator)\b/.test(cls)) {
      return { kind: 'Divider', label: explicitLabel || '구분선' };
    }
    if (tag === 'input') {
      var itype = (el.getAttribute('type') || 'text').toLowerCase();
      if (itype === 'range') return { kind: 'Slider', label: explicitLabel || '슬라이더' };
      if (itype === 'checkbox' || itype === 'radio') return { kind: 'Toggle', label: explicitLabel || '토글' };
      return { kind: 'Input', label: explicitLabel || cleanShortText(el.getAttribute('placeholder') || '', 20) || '입력창' };
    }
    if (tag === 'select') return { kind: 'Input', label: explicitLabel || '선택창' };
    if (tag === 'button' || role === 'button' || explicitKind === 'Button' || explicitKind === 'HoldButton') {
      return { kind: explicitKind || 'Button', label: explicitLabel || fullText || '버튼' };
    }
    if (role === 'tab' || el.hasAttribute('data-tab-node')) {
      return { kind: 'Tabs', label: explicitLabel || fullText || '탭' };
    }
    if (role === 'switch' || el.hasAttribute('data-toggle-node')) {
      return { kind: 'Toggle', label: explicitLabel || fullText || '토글' };
    }
    if (tag === 'progress' || tag === 'meter' || role === 'progressbar' || /\b(bar|gauge|meter|fill|progress)\b/.test(cls)) {
      return { kind: 'Meter', label: explicitLabel || fullText || '게이지' };
    }
    if (/\b(badge|pill|chip|tag)\b/.test(cls) && fullText.length > 0 && fullText.length <= 16) {
      return { kind: 'Badge', label: explicitLabel || fullText };
    }
    if (/^(h[1-6]|p|span|label|strong|em|small|code|b|a|dt|dd|th|td)$/.test(tag)) {
      if (directText || (el.children.length === 0 && fullText)) {
        return { kind: 'Text', label: explicitLabel || directText || fullText };
      }
    }
    if (directText) {
      return { kind: explicitKind || 'Text', label: explicitLabel || directText };
    }
    if (el.children.length <= 1 && fullText && fullText.length <= 18) {
      return { kind: explicitKind || 'Text', label: explicitLabel || fullText };
    }
    var heading = el.querySelector && el.querySelector('h1,h2,h3,h4,[class*="title"],[class*="label"]');
    var headingTxt = heading ? cleanShortText(heading.textContent || '', 18) : '';
    return {
      kind: explicitKind || 'Panel',
      label: explicitLabel || headingTxt || (explicitKind ? '' : '영역')
    };
  }

  function extractTokenRefs(el) {
    var refs = [];
    var seen = {};
    function pushRef(raw) {
      var clean = String(raw || '').trim().replace(/^\{|\}$/g, '');
      if (clean && !seen[clean]) { seen[clean] = true; refs.push(clean); }
    }
    var cur = el;
    var depth = 0;
    while (cur && cur !== root && depth++ < 4) {
      var attr = cur.getAttribute && cur.getAttribute('data-token-refs');
      if (attr) {
        var parts = attr.split(/[\\s,]+/);
        for (var i = 0; i < parts.length; i++) pushRef(parts[i]);
      }
      var inlineStyle = cur.getAttribute && cur.getAttribute('style');
      if (inlineStyle) {
        var m = inlineStyle.match(/--gdt-[a-z0-9-]+/gi);
        if (m) {
          for (var j = 0; j < m.length; j++) {
            var tokenGuess = m[j].replace(/^--gdt-/, '').replace(/-/g, '.');
            pushRef(tokenGuess);
          }
        }
      }
      if (refs.length >= 6) break;
      cur = cur.parentElement;
    }
    return refs;
  }

  function buildComputedHint(el, rect) {
    try {
      var cs = window.getComputedStyle(el);
      var tag = (el.tagName || 'div').toLowerCase();
      var parts = [Math.round(rect.width) + 'x' + Math.round(rect.height) + 'px'];
      if (cs.fontSize && /^(h[1-6]|p|span|label|strong|small|code|button|a)$/.test(tag)) {
        parts.push(cs.fontSize);
      }
      if (cs.color && cs.color !== 'rgba(0, 0, 0, 0)') parts.push('color:' + cs.color);
      if (cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent') {
        parts.push('bg:' + cs.backgroundColor);
      }
      return parts.join(' · ');
    } catch (_) {
      return '';
    }
  }

  function describeEl(el) {
    var id = ensurePickId(el);
    var meta = inferKindAndLabel(el);
    var rect = readRect(el);
    var selector = buildStableSelector(el);
    var nearestExplicit = el.parentElement && el.parentElement.closest ? el.parentElement.closest('[data-node-id]') : null;
    return {
      nodeId: id,
      parentNodeId: nearestExplicit ? nearestExplicit.getAttribute('data-node-id') : null,
      selector: selector,
      tag: (el.tagName || 'div').toLowerCase(),
      kind: meta.kind,
      label: meta.label,
      tokenRefs: extractTokenRefs(el),
      computedStyleHint: buildComputedHint(el, rect),
      rect: rect
    };
  }

  function collectNodeMap() {
    var nodes = {};
    var els = document.querySelectorAll('[data-node-id], [data-gdt-pick-id]');
    for (var i = 0; i < els.length; i++) {
      var info = describeEl(els[i]);
      if (info.nodeId) nodes[info.nodeId] = info;
    }
    return nodes;
  }

  function collectAncestorElements(el) {
    var list = [];
    var cur = el;
    var prevRect = null;
    while (cur && cur !== root && cur !== document.body && cur !== document.documentElement) {
      if (isElementVisible(cur)) {
        var r = cur.getBoundingClientRect();
        var hasExplicit = cur.hasAttribute('data-node-id');
        var sameAsPrev =
          prevRect &&
          Math.abs(r.width - prevRect.width) < 3 &&
          Math.abs(r.height - prevRect.height) < 3 &&
          Math.abs(r.left - prevRect.left) < 3 &&
          Math.abs(r.top - prevRect.top) < 3;
        if (!sameAsPrev || hasExplicit || list.length === 0) {
          list.push(cur);
          prevRect = r;
        }
      }
      cur = cur.parentElement;
    }
    return list;
  }

  function collectChainPayload(el) {
    var els = collectAncestorElements(el);
    var chain = [];
    var chainInfos = {};
    for (var i = 0; i < els.length; i++) {
      var info = describeEl(els[i]);
      if (info.nodeId && chain.indexOf(info.nodeId) === -1) {
        chain.push(info.nodeId);
        chainInfos[info.nodeId] = info;
      }
    }
    return { chain: chain, chainInfos: chainInfos };
  }

  function applyActVisibility(actId) {
    if (!root) return;
    root.setAttribute('data-active-act', actId || 'default');
    var onlyEls = document.querySelectorAll('[data-act-only]');
    for (var i = 0; i < onlyEls.length; i++) {
      var allowed = (onlyEls[i].getAttribute('data-act-only') || '').split(',').map(function(s){return s.trim();}).filter(Boolean);
      onlyEls[i].classList.toggle('gdt-is-hidden-panel', allowed.length > 0 && allowed.indexOf(actId) === -1);
    }
    var hideEls = document.querySelectorAll('[data-act-hide]');
    for (var j = 0; j < hideEls.length; j++) {
      var hidden = (hideEls[j].getAttribute('data-act-hide') || '').split(',').map(function(s){return s.trim();}).filter(Boolean);
      hideEls[j].classList.toggle('gdt-is-hidden-panel', hidden.indexOf(actId) !== -1);
    }
    try {
      window.dispatchEvent(new CustomEvent('gdt:act-change', { detail: { actId: actId } }));
    } catch (_) {}
  }

  function applyChoreoFrame(msg) {
    if (!root) return;
    var sh = msg.shake;
    if (sh && (Math.abs(sh.offsetX) > 0.05 || Math.abs(sh.offsetY) > 0.05)) {
      root.style.transform = 'translate(' + sh.offsetX.toFixed(1) + 'px,' + sh.offsetY.toFixed(1) + 'px) rotate(' + sh.angleDeg.toFixed(2) + 'deg)';
    } else {
      root.style.transform = '';
    }
    var prev = document.querySelectorAll('[data-gdt-choreo-active="1"]');
    for (var i = 0; i < prev.length; i++) {
      prev[i].style.transform = '';
      prev[i].style.opacity = '';
      prev[i].removeAttribute('data-gdt-choreo-active');
    }
    var p = msg.pose;
    if (!p) return;
    var hasPose = Math.abs(p.x) > 0.05 || Math.abs(p.y) > 0.05 || Math.abs(p.scaleX - 1) > 0.002 || Math.abs(p.scaleY - 1) > 0.002 || Math.abs(p.rotateDeg) > 0.05 || Math.abs(p.opacity - 1) > 0.005;
    if (!hasPose) return;
    var target = msg.targetNodeId ? findElementByPickId(msg.targetNodeId) : (root.querySelector('[data-choreo-root]') || root.firstElementChild);
    if (target) {
      target.setAttribute('data-gdt-choreo-active', '1');
      target.style.transform = 'translate(' + p.x.toFixed(1) + 'px,' + p.y.toFixed(1) + 'px) scale(' + p.scaleX.toFixed(3) + ',' + p.scaleY.toFixed(3) + ') rotate(' + p.rotateDeg.toFixed(2) + 'deg)';
      if (Math.abs(p.opacity - 1) > 0.005) target.style.opacity = String(Math.max(0, Math.min(1, p.opacity)));
    }
  }

  function ensureMarqueeEl() {
    if (marqueeEl && document.body.contains(marqueeEl)) return marqueeEl;
    marqueeEl = document.createElement('div');
    marqueeEl.id = 'gdt-fb-marquee';
    marqueeEl.className = 'gdt-fb-marquee';
    document.body.appendChild(marqueeEl);
    return marqueeEl;
  }

  function collectNodesInRect(box) {
    var ids = [];
    var els = document.querySelectorAll('[data-node-id]');
    var bx2 = box.left + box.width;
    var by2 = box.top + box.height;
    for (var i = 0; i < els.length; i++) {
      var r = els[i].getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      if (r.left < bx2 && r.right > box.left && r.top < by2 && r.bottom > box.top) {
        var nid = els[i].getAttribute('data-node-id');
        if (nid && ids.indexOf(nid) === -1) ids.push(nid);
      }
    }
    return ids.slice(0, 8);
  }

  // Fallback declarative helper for legacy customHtml screens without customJs
  if (!window.__GDT_HAS_CUSTOM_JS__) {
    document.addEventListener('click', function(ev) {
      if (isInspectActive()) return;
      var t = ev.target;
      var tab = t && t.closest && t.closest('[data-tab-node]');
      if (tab) {
        var grp = tab.getAttribute('data-tab-node');
        var idx = tab.getAttribute('data-tab-index') || '0';
        var allTabs = document.querySelectorAll('[data-tab-node="' + CSS.escape(grp) + '"]');
        for (var i = 0; i < allTabs.length; i++) {
          var isAct = (allTabs[i].getAttribute('data-tab-index') || String(i)) === idx;
          allTabs[i].classList.toggle('is-active', isAct);
          allTabs[i].setAttribute('aria-selected', isAct ? 'true' : 'false');
        }
        var panels = document.querySelectorAll('[data-tab-panel="' + CSS.escape(grp) + '"]');
        var matched = false;
        for (var j = 0; j < panels.length; j++) {
          if ((panels[j].getAttribute('data-tab-index') || String(j)) === idx) matched = true;
        }
        if (matched) {
          for (var k = 0; k < panels.length; k++) {
            panels[k].classList.toggle('gdt-is-hidden-panel', (panels[k].getAttribute('data-tab-index') || String(k)) !== idx);
          }
        }
      }
      var sel = t && t.closest && t.closest('[data-select-group]');
      if (sel) {
        var sgrp = sel.getAttribute('data-select-group');
        var sidx = sel.getAttribute('data-select-index') || '0';
        var items = document.querySelectorAll('[data-select-group="' + CSS.escape(sgrp) + '"]');
        for (var m = 0; m < items.length; m++) {
          items[m].classList.toggle('is-selected', (items[m].getAttribute('data-select-index') || String(m)) === sidx);
        }
        var dpanels = document.querySelectorAll('[data-detail-panel="' + CSS.escape(sgrp) + '"]');
        for (var n = 0; n < dpanels.length; n++) {
          dpanels[n].classList.toggle('gdt-is-hidden-panel', (dpanels[n].getAttribute('data-select-index') || String(n)) !== sidx);
        }
      }
      var tog = t && t.closest && t.closest('[data-toggle-node]');
      if (tog) {
        var on = tog.getAttribute('data-checked') === 'true' || tog.classList.contains('is-on');
        var next = !on;
        tog.setAttribute('data-checked', next ? 'true' : 'false');
        tog.classList.toggle('is-on', next);
        tog.classList.toggle('is-off', !next);
        var lbl = tog.querySelector('[data-toggle-label]');
        if (lbl) lbl.textContent = next ? 'ON' : 'OFF';
      }
    });
  }

  // Deep hover, marquee box drag & Alt+Wheel depth navigation for Feedback Mode
  document.addEventListener('pointerdown', function(ev) {
    if (!isInspectActive() || ev.button !== 0) return;
    dragState = {
      startX: ev.clientX,
      startY: ev.clientY,
      curX: ev.clientX,
      curY: ev.clientY,
      active: false
    };
  }, true);

  document.addEventListener('pointermove', function(ev) {
    if (!isInspectActive()) return;
    if (dragState) {
      dragState.curX = ev.clientX;
      dragState.curY = ev.clientY;
      var dx = dragState.curX - dragState.startX;
      var dy = dragState.curY - dragState.startY;
      if (!dragState.active && Math.hypot(dx, dy) >= 10) {
        dragState.active = true;
        lastHoverId = null;
        post('gdt:hover', { nodeId: null });
      }
      if (dragState.active) {
        var mq = ensureMarqueeEl();
        var left = Math.max(0, Math.min(dragState.startX, dragState.curX));
        var top = Math.max(0, Math.min(dragState.startY, dragState.curY));
        var width = Math.max(2, Math.abs(dx));
        var height = Math.max(2, Math.abs(dy));
        mq.style.display = 'block';
        mq.style.left = left + 'px';
        mq.style.top = top + 'px';
        mq.style.width = width + 'px';
        mq.style.height = height + 'px';
        return;
      }
    }

    pendingHoverTarget = ev.target;
    if (hoverRaf) return;
    hoverRaf = requestAnimationFrame(function() {
      hoverRaf = 0;
      if (!isInspectActive()) return;
      var hit = findInspectable(pendingHoverTarget);
      altDepthStack = null;
      altDepthIndex = 0;
      var nid = hit ? ensurePickId(hit) : null;
      if (nid === lastHoverId && !hit) return;
      lastHoverId = nid;
      if (hit && nid) {
        post('gdt:hover', describeEl(hit));
      } else {
        post('gdt:hover', { nodeId: null });
      }
    });
  }, true);

  document.addEventListener('pointerup', function(ev) {
    if (!dragState) return;
    var ds = dragState;
    dragState = null;
    if (marqueeEl) marqueeEl.style.display = 'none';
    if (!ds.active || !isInspectActive()) return;

    suppressNextClick = true;
    setTimeout(function() { suppressNextClick = false; }, 60);
    var left = Math.max(0, Number(Math.min(ds.startX, ds.curX).toFixed(1)));
    var top = Math.max(0, Number(Math.min(ds.startY, ds.curY).toFixed(1)));
    var width = Math.max(12, Number(Math.abs(ds.curX - ds.startX).toFixed(1)));
    var height = Math.max(12, Number(Math.abs(ds.curY - ds.startY).toFixed(1)));
    var box = { left: left, top: top, width: width, height: height };
    post('gdt:select-region', {
      rect: box,
      hitNodeIds: collectNodesInRect(box)
    });
  }, true);

  document.addEventListener('wheel', function(ev) {
    if (!isInspectActive() || !ev.altKey) return;
    ev.preventDefault();
    if (!altDepthStack || altDepthStack.length === 0) {
      var base = findInspectable(ev.target);
      if (!base) return;
      altDepthStack = collectAncestorElements(base);
      altDepthIndex = 0;
    }
    var dir = ev.deltaY < 0 ? 1 : -1;
    altDepthIndex = Math.max(0, Math.min(altDepthStack.length - 1, altDepthIndex + dir));
    var chosen = altDepthStack[altDepthIndex];
    if (chosen) {
      var info = describeEl(chosen);
      lastHoverId = info.nodeId;
      post('gdt:hover', info);
    }
  }, { capture: true, passive: false });

  document.addEventListener('pointerleave', function() {
    if (!isInspectActive()) return;
    lastHoverId = null;
    post('gdt:hover', { nodeId: null });
  });

  // Alt+click outside inspect mode: quick memo, without also pressing the control under the pointer.
  // In inspect mode Alt+wheel picks the depth and the click below selects it.
  function isQuickMemo(ev) {
    return ev.altKey && ev.button === 0 && !isInspectActive();
  }
  ['pointerdown', 'mousedown', 'pointerup', 'mouseup'].forEach(function(type) {
    document.addEventListener(type, function(ev) {
      if (!isQuickMemo(ev)) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
    }, true);
  });

  document.addEventListener('click', function(ev) {
    var target = ev.target;
    if (isQuickMemo(ev)) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      var memoHit = findInspectable(target);
      post('gdt:quick-memo', memoHit ? Object.assign(describeEl(memoHit), collectChainPayload(memoHit)) : { nodeId: '' });
      return;
    }
    if (isInspectActive()) {
      ev.preventDefault();
      ev.stopPropagation();
      if (suppressNextClick) return;
      var hit = (altDepthStack && altDepthStack[altDepthIndex]) || findInspectable(target);
      altDepthStack = null;
      altDepthIndex = 0;
      if (hit) {
        var info = describeEl(hit);
        var cp = collectChainPayload(hit);
        info.chain = cp.chain;
        info.chainInfos = cp.chainInfos;
        post('gdt:select', info);
      } else {
        post('gdt:select', { nodeId: '__screen__', chain: [], chainInfos: {} });
      }
      return;
    }
    var navEl = target && target.closest && target.closest('[data-nav-target]');
    var actEl = target && target.closest && target.closest('[data-act-trigger]');
    if (actEl) {
      var nextAct = actEl.getAttribute('data-act-trigger');
      if (nextAct) {
        applyActVisibility(nextAct);
        post('gdt:act-changed', { actId: nextAct });
      }
    }
    var btnEl = target && target.closest && target.closest('button, [role="tab"], [role="switch"], [data-tab-node], [data-toggle-node], [data-select-group], [data-node-kind="Button"], input[type="checkbox"], input[type="radio"], select');
    if (navEl || btnEl) {
      var activeEl = navEl || btnEl;
      var label = activeEl.getAttribute('data-node-label') || (activeEl.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 26);
      var sfx = 'ui.press';
      var role = activeEl.getAttribute('role') || '';
      var isToggle =
        role === 'switch' ||
        activeEl.hasAttribute('data-toggle-node') ||
        (activeEl.tagName === 'INPUT' && (activeEl.type === 'checkbox' || activeEl.type === 'radio'));
      var isTab =
        role === 'tab' ||
        activeEl.hasAttribute('data-tab-node') ||
        activeEl.hasAttribute('data-select-group') ||
        activeEl.tagName === 'SELECT';
      if (isToggle) {
        var checked = activeEl.tagName === 'INPUT'
          ? Boolean(activeEl.checked)
          : activeEl.getAttribute('aria-checked') === 'true' || activeEl.classList.contains('active') || activeEl.classList.contains('is-on');
        sfx = checked ? 'ui.toggle' : 'ui.toggleOff';
      } else if (isTab) {
        sfx = 'ui.tabSwitch';
      } else if (/(취소|닫기|뒤로|이전|초기화|cancel|close|back|dismiss)/i.test(label) || activeEl.hasAttribute('data-close')) {
        sfx = 'ui.cancel';
      }
      post('gdt:interact', {
        sfx: sfx,
        navTarget: navEl ? navEl.getAttribute('data-nav-target') : null,
        label: label,
        nodeId: activeEl.getAttribute('data-node-id') || null
      });
    }
  }, true);

  document.addEventListener('input', function(ev) {
    if (feedbackMode) return;
    var el = ev.target;
    if (el && el.tagName === 'INPUT' && el.type === 'range') {
      post('gdt:interact', {
        sfx: 'ui.sliderTick',
        navTarget: null,
        label: el.getAttribute('data-node-label') || '',
        nodeId: el.getAttribute('data-node-id') || null
      });
    }
  }, true);

  var animPaused = false;
  var animRate = 1;
  var animPollTimer = 0;

  function getLiveAnimations() {
    if (!document.getAnimations) return [];
    try {
      var all = document.getAnimations({ subtree: true });
      var out = [];
      for (var i = 0; i < all.length; i++) {
        var a = all[i];
        if (!a || !a.effect) continue;
        var ps = a.playState;
        if (ps === 'idle') continue;
        var timing = a.effect.getComputedTiming ? a.effect.getComputedTiming() : null;
        var iterDur = timing && typeof timing.duration === 'number' && isFinite(timing.duration) ? timing.duration : 0;
        var actDur = timing && typeof timing.activeDuration === 'number' && isFinite(timing.activeDuration) ? timing.activeDuration : 0;
        if (iterDur <= 0 && actDur <= 0) continue;
        out.push(a);
      }
      return out;
    } catch (_) {
      return [];
    }
  }

  function describeAnimation(a, idx) {
    var timing = a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming() : {};
    var iterDur = typeof timing.duration === 'number' && isFinite(timing.duration) && timing.duration > 0 ? timing.duration : 1000;
    var isInfinite = timing.iterations === Infinity || !isFinite(timing.activeDuration);
    var totalDur = isInfinite ? iterDur : Math.max(iterDur, Number(timing.activeDuration || iterDur));
    var rawCur = typeof a.currentTime === 'number' && isFinite(a.currentTime) ? a.currentTime : 0;
    var displayCur = isInfinite && iterDur > 0 ? ((rawCur % iterDur) + iterDur) % iterDur : Math.max(0, Math.min(totalDur, rawCur));
    var name = a.animationName || a.transitionProperty || a.id || ('anim-' + (idx + 1));
    var kind = a.animationName ? 'keyframe' : (a.transitionProperty ? 'transition' : 'waapi');
    var targetEl = a.effect && a.effect.target && a.effect.target.closest ? a.effect.target : null;
    var nodeEl = targetEl ? targetEl.closest('[data-node-id]') : null;
    var targetNodeId = nodeEl ? (nodeEl.getAttribute('data-node-id') || null) : null;
    var targetLabel = nodeEl
      ? (nodeEl.getAttribute('data-node-label') || (nodeEl.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 24) || targetNodeId)
      : (targetEl && targetEl.tagName ? targetEl.tagName.toLowerCase() : 'stage');
    return {
      index: idx,
      name: String(name),
      kind: kind,
      targetNodeId: targetNodeId,
      targetLabel: String(targetLabel || ''),
      currentTimeMs: Math.round(displayCur),
      durationMs: Math.round(totalDur),
      isInfinite: isInfinite,
      playState: String(a.playState || 'running')
    };
  }

  function buildAnimSnapshot() {
    var anims = getLiveAnimations();
    var list = [];
    for (var i = 0; i < anims.length; i++) {
      list.push(describeAnimation(anims[i], i));
    }
    list.sort(function(a, b) {
      if (a.isInfinite !== b.isInfinite) return a.isInfinite ? 1 : -1;
      return b.durationMs - a.durationMs;
    });
    var primary = list.length > 0 ? list[0] : null;
    var maxDur = primary ? primary.durationMs : 1000;
    for (var j = 0; j < list.length; j++) {
      if (list[j].durationMs > maxDur) maxDur = list[j].durationMs;
    }
    return {
      count: list.length,
      paused: animPaused,
      playbackRate: animRate,
      currentTimeMs: primary ? primary.currentTimeMs : 0,
      maxDurationMs: Math.max(100, Math.min(12000, maxDur)),
      activeName: primary ? primary.name : null,
      activeTargetNodeId: primary ? primary.targetNodeId : null,
      activeTargetLabel: primary ? primary.targetLabel : null,
      animations: list.slice(0, 12)
    };
  }

  function postAnimState() {
    post('gdt:anim-state', buildAnimSnapshot());
  }

  function syncAnimPoll() {
    if (animPollTimer) {
      clearInterval(animPollTimer);
      animPollTimer = 0;
    }
    if (feedbackMode) {
      postAnimState();
      animPollTimer = setInterval(function() {
        if (!feedbackMode) return;
        if (!animPaused) {
          postAnimState();
        }
      }, 140);
    }
  }

  function freezeAllAnims() {
    animPaused = true;
    var anims = getLiveAnimations();
    for (var i = 0; i < anims.length; i++) {
      try { anims[i].pause(); } catch (_) {}
    }
    postAnimState();
  }

  function playAllAnims() {
    animPaused = false;
    var anims = getLiveAnimations();
    for (var i = 0; i < anims.length; i++) {
      try {
        anims[i].playbackRate = animRate;
        anims[i].play();
      } catch (_) {}
    }
    postAnimState();
  }

  function setAllAnimRate(rate) {
    animRate = rate > 0 ? rate : 1;
    var anims = getLiveAnimations();
    for (var i = 0; i < anims.length; i++) {
      try { anims[i].playbackRate = animRate; } catch (_) {}
    }
    postAnimState();
  }

  function stepAllAnims(deltaMs) {
    animPaused = true;
    var anims = getLiveAnimations();
    for (var i = 0; i < anims.length; i++) {
      try {
        var a = anims[i];
        a.pause();
        var timing = a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming() : {};
        var iterDur = typeof timing.duration === 'number' && isFinite(timing.duration) && timing.duration > 0 ? timing.duration : 1000;
        var isInf = timing.iterations === Infinity || !isFinite(timing.activeDuration);
        var cur = typeof a.currentTime === 'number' && isFinite(a.currentTime) ? a.currentTime : 0;
        var next = cur + deltaMs;
        if (isInf) {
          next = ((next % iterDur) + iterDur) % iterDur;
        } else {
          var maxD = Math.max(iterDur, Number(timing.activeDuration || iterDur));
          next = Math.max(0, Math.min(maxD, next));
        }
        a.currentTime = next;
      } catch (_) {}
    }
    postAnimState();
    post('gdt:rects', { nodes: collectNodeMap() });
  }

  function seekAllAnims(timeMs) {
    animPaused = true;
    var targetMs = Math.max(0, Number(timeMs || 0));
    var anims = getLiveAnimations();
    for (var i = 0; i < anims.length; i++) {
      try {
        var a = anims[i];
        a.pause();
        var timing = a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming() : {};
        var iterDur = typeof timing.duration === 'number' && isFinite(timing.duration) && timing.duration > 0 ? timing.duration : 1000;
        var isInf = timing.iterations === Infinity || !isFinite(timing.activeDuration);
        if (isInf) {
          a.currentTime = targetMs % iterDur;
        } else {
          var maxD = Math.max(iterDur, Number(timing.activeDuration || iterDur));
          a.currentTime = Math.min(maxD, targetMs);
        }
      } catch (_) {}
    }
    postAnimState();
    post('gdt:rects', { nodes: collectNodeMap() });
  }

  function replayStageAnims() {
    animPaused = false;
    var anims = getLiveAnimations();
    for (var i = 0; i < anims.length; i++) {
      try {
        anims[i].currentTime = 0;
        anims[i].playbackRate = animRate;
        anims[i].play();
      } catch (_) {}
    }
    if (anims.length === 0 && root) {
      var prevAnim = root.style.animation;
      root.style.animation = 'none';
      void root.offsetWidth;
      root.style.animation = prevAnim;
    }
    setTimeout(postAnimState, 30);
  }

  function syncNewAnimRates() {
    if (animRate === 1 && !animPaused) return;
    var anims = getLiveAnimations();
    for (var i = 0; i < anims.length; i++) {
      try {
        anims[i].playbackRate = animRate;
        if (animPaused) anims[i].pause();
      } catch (_) {}
    }
  }
  document.addEventListener('animationstart', function() {
    syncNewAnimRates();
    if (feedbackMode) postAnimState();
  }, true);
  document.addEventListener('transitionrun', function() {
    syncNewAnimRates();
    if (feedbackMode) postAnimState();
  }, true);

  window.addEventListener('message', function(ev) {
    var msg = ev.data;
    if (!msg || !msg.__gdtParent) return;
    if (msg.type === 'gdt:set-tokens' && msg.vars) {
      var docStyle = document.documentElement.style;
      var keys = Object.keys(msg.vars);
      for (var i = 0; i < keys.length; i++) {
        docStyle.setProperty(keys[i], msg.vars[keys[i]]);
      }
    } else if (msg.type === 'gdt:set-mode') {
      feedbackMode = Boolean(msg.pinMode);
      passthroughMode = Boolean(msg.passthrough);
      document.documentElement.classList.toggle('gdt-feedback-mode', feedbackMode && !passthroughMode);
      document.documentElement.classList.toggle('gdt-fb-passthrough', feedbackMode && passthroughMode);
      if (!isInspectActive()) {
        lastHoverId = null;
        altDepthStack = null;
        altDepthIndex = 0;
        dragState = null;
        if (marqueeEl) marqueeEl.style.display = 'none';
        post('gdt:hover', { nodeId: null });
      }
      if (!feedbackMode) {
        if (animPaused || animRate !== 1) {
          animRate = 1;
          playAllAnims();
        }
      } else {
        post('gdt:rects', { nodes: collectNodeMap() });
      }
      syncAnimPoll();
    } else if (msg.type === 'gdt:resolve-ids' && Array.isArray(msg.ids)) {
      var resolvedNodes = collectNodeMap();
      for (var ri = 0; ri < msg.ids.length; ri++) {
        var rid = String(msg.ids[ri] || '');
        if (!rid || resolvedNodes[rid]) continue;
        var foundEl = findElementByPickId(rid);
        if (foundEl && isElementVisible(foundEl)) {
          resolvedNodes[rid] = describeEl(foundEl);
        }
      }
      post('gdt:rects', { nodes: resolvedNodes });
    } else if (msg.type === 'gdt:set-act') {
      applyActVisibility(msg.actId || 'default');
      if (feedbackMode) setTimeout(postAnimState, 40);
    } else if (msg.type === 'gdt:query-rects') {
      post('gdt:rects', { nodes: collectNodeMap() });
    } else if (msg.type === 'gdt:choreo-frame') {
      applyChoreoFrame(msg);
    } else if (msg.type === 'gdt:anim-query') {
      postAnimState();
    } else if (msg.type === 'gdt:anim-freeze') {
      freezeAllAnims();
    } else if (msg.type === 'gdt:anim-play') {
      playAllAnims();
    } else if (msg.type === 'gdt:anim-rate') {
      setAllAnimRate(Number(msg.rate || 1));
    } else if (msg.type === 'gdt:anim-step') {
      stepAllAnims(Number(msg.deltaMs || 16.667));
    } else if (msg.type === 'gdt:anim-seek') {
      seekAllAnims(Number(msg.timeMs || 0));
    } else if (msg.type === 'gdt:anim-replay') {
      replayStageAnims();
    } else if (msg.type === 'gdt:motion-env') {
      var tier = msg.tier || 'full';
      var loopsPaused = Boolean(msg.loopsPaused);
      document.documentElement.classList.toggle('gdt-motion-reduced', tier === 'reduced');
      document.documentElement.classList.toggle('gdt-motion-off', tier === 'off');
      document.documentElement.classList.toggle('gdt-loops-paused', loopsPaused);
      var liveAnims = getLiveAnimations();
      for (var i = 0; i < liveAnims.length; i++) {
        var an = liveAnims[i];
        var tm = an.effect && an.effect.getComputedTiming ? an.effect.getComputedTiming() : null;
        var isInf = Boolean(tm && tm.iterations === Infinity);
        try {
          if (tier === 'off' || (isInf && (loopsPaused || tier === 'reduced'))) {
            an.pause();
          } else if (!animPaused && an.playState === 'paused') {
            an.play();
          }
        } catch (_) {}
      }
      postAnimState();
    }
  });

  function notifyReady() {
    applyActVisibility(root ? root.getAttribute('data-active-act') || 'default' : 'default');
    setTimeout(function() {
      post('gdt:ready', { nodes: collectNodeMap() });
      postAnimState();
      syncAnimPoll();
    }, 0);
  }
  window.addEventListener('DOMContentLoaded', notifyReady);
  window.addEventListener('load', function() {
    post('gdt:rects', { nodes: collectNodeMap() });
    postAnimState();
  });
  if (document.readyState !== 'loading') {
    notifyReady();
  }
})();`;

/** Stage rules shared by the studio frame and the standalone screen files */
export const IFRAME_BASE_CSS = `
html, body {
  width: 1600px;
  height: 900px;
  margin: 0;
  padding: 0;
  overflow: hidden;
  background: transparent;
  font-family: var(--gdt-font-ui, 'Noto Sans KR', sans-serif);
  color: var(--gdt-color-text-primary, #f4f6fb);
  line-height: var(--gdt-line-height-normal, 1.45);
  letter-spacing: var(--gdt-letter-spacing-normal, 0px);
  user-select: none;
  -webkit-font-smoothing: antialiased;
}
*, *::before, *::after { box-sizing: border-box; }
#gdt-stage-root {
  position: relative;
  width: 1600px;
  height: 900px;
  overflow: hidden;
}
.gdt-is-hidden-panel { display: none !important; }
html.gdt-feedback-mode, html.gdt-feedback-mode * { cursor: crosshair !important; }
html.gdt-feedback-mode #gdt-stage-root * { pointer-events: auto !important; }
.gdt-fb-marquee {
  position: fixed;
  display: none;
  border: 2px solid #3b82f6;
  background: rgba(59, 130, 246, 0.14);
  border-radius: 4px;
  pointer-events: none !important;
  z-index: 2147483647;
}

/* Reusable Token-Driven In / Out / Loop Choreography Keyframes */
@keyframes gdt-in-panel {
  from { opacity: 0; transform: translateY(var(--gdt-motion-in-panel-offset-y, 12px)) scale(var(--gdt-motion-in-panel-scale, 0.97)); }
  to   { opacity: 1; transform: translateY(0) scale(1); }
}
@keyframes gdt-in-modal {
  from { opacity: 0; transform: translateY(var(--gdt-motion-in-modal-offset-y, 16px)) scale(var(--gdt-motion-in-modal-scale, 0.94)); }
  to   { opacity: 1; transform: translateY(0) scale(1); }
}
@keyframes gdt-in-item {
  from { opacity: 0; transform: translateY(var(--gdt-motion-in-item-offset-y, 8px)) scale(var(--gdt-motion-in-item-scale, 0.96)); }
  to   { opacity: 1; transform: translateY(0) scale(1); }
}
@keyframes gdt-loop-ambient {
  0%, 100% { transform: translateY(0); filter: brightness(1); }
  50% { transform: translateY(calc(-6px * var(--gdt-motion-loop-ambient-amplitude, 0.22))); filter: brightness(calc(1 + var(--gdt-motion-loop-ambient-amplitude, 0.22) * 0.22)); }
}
@keyframes gdt-loop-focus {
  0%, 100% { box-shadow: 0 0 0 var(--gdt-interaction-focused-ring-width, 2px) color-mix(in srgb, var(--gdt-color-border-focus, #facc15) 42%, transparent); }
  50% { box-shadow: 0 0 0 calc(var(--gdt-interaction-focused-ring-width, 2px) + 1px) color-mix(in srgb, var(--gdt-color-border-focus, #facc15) 82%, transparent), 0 0 18px color-mix(in srgb, var(--gdt-color-accent-primary, #60a5fa) 45%, transparent); }
}
@keyframes gdt-loop-attention {
  0%, 60%, 100% { transform: scale(1); filter: brightness(1); }
  72% { transform: scale(calc(1 + var(--gdt-motion-loop-attention-amplitude, 0.72) * 0.08)); filter: brightness(1.16); }
  84% { transform: scale(0.985); filter: brightness(1.04); }
}
.gdt-anim-in-panel { animation: gdt-in-panel var(--gdt-motion-in-panel-duration, 220ms) var(--gdt-motion-in-panel-easing, cubic-bezier(0.18,0.9,0.24,1)) both; }
.gdt-anim-in-modal { animation: gdt-in-modal var(--gdt-motion-in-modal-duration, 260ms) var(--gdt-motion-in-modal-easing, cubic-bezier(0.22,1.12,0.36,1)) both; }
.gdt-anim-in-item { animation: gdt-in-item var(--gdt-motion-in-item-duration, 180ms) var(--gdt-motion-in-item-easing, cubic-bezier(0.18,0.9,0.24,1)) both; }
.gdt-anim-loop-ambient { animation: gdt-loop-ambient var(--gdt-motion-loop-ambient-cycle, 3600ms) var(--gdt-motion-loop-ambient-easing, ease-in-out) infinite; }
.gdt-anim-loop-focus { animation: gdt-loop-focus var(--gdt-motion-loop-focus-cycle, 1800ms) var(--gdt-motion-loop-focus-easing, ease-in-out) infinite; }
.gdt-anim-loop-attention { animation: gdt-loop-attention var(--gdt-motion-loop-attention-cycle, 3300ms) var(--gdt-motion-loop-attention-easing, ease-in-out) infinite; }

/* Live Stage 04 Accessibility Overrides (Synced from Toolbar via gdt:motion-env) */
html.gdt-motion-off *,
html.gdt-motion-off *::before,
html.gdt-motion-off *::after {
  animation: none !important;
  transition: none !important;
}
html.gdt-motion-reduced .gdt-anim-loop-ambient,
html.gdt-motion-reduced .gdt-anim-loop-focus,
html.gdt-motion-reduced .gdt-anim-loop-attention {
  animation: none !important;
}
html.gdt-motion-reduced *,
html.gdt-motion-reduced *::before,
html.gdt-motion-reduced *::after {
  transition-duration: var(--gdt-motion-accessibility-policy-reduced-crossfade, 150ms) !important;
}
html.gdt-loops-paused .gdt-anim-loop-ambient,
html.gdt-loops-paused .gdt-anim-loop-focus,
html.gdt-loops-paused .gdt-anim-loop-attention {
  animation-play-state: paused !important;
}
@media (prefers-reduced-motion: reduce) {
  .gdt-anim-loop-ambient, .gdt-anim-loop-focus, .gdt-anim-loop-attention { animation: none !important; }
}
`;

export function computeCustomScreenSourceSig(
  spec: { id: string; customHtml?: string; customCss?: string; customJs?: string },
  sharedCss = ''
): string {
  const raw = `${spec.id}|${spec.customHtml ?? ''}|${spec.customCss ?? ''}|${spec.customJs ?? ''}|${sharedCss}`;
  let h = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${raw.length}_${(h >>> 0).toString(36)}`;
}

/** Builds the isolated sandboxed 1600x900 HTML document for Stage 04 custom HTML/CSS/SVG/JS screens */
export function buildCustomScreenSrcdoc(ctx: StageRenderContext): string {
  const dir = ctx.ds.scriptProfile.direction;
  const cssVars = buildDesignSystemCssVars(ctx.ds);
  const compiledClipsCss = buildCompiledMotionClipsCss(ctx.ds);
  const compiledComponentsCss = buildCompiledComponentsCss(ctx.ds, buildDesignSystemCssVarsMap(ctx.ds));
  const { html: safeHtml, css: safeCss, js: safeJs, noticeHtml } = resolveCustomSourceAssets(
    {
      html: sanitizeCustomScreenHtml(ctx.screen.spec.customHtml || ''),
      css: sanitizeCustomScreenCss(ctx.screen.spec.customCss || ''),
      js: sanitizeCustomScreenJs(ctx.screen.spec.customJs || ''),
    },
    ctx.assetIds,
    ctx.assetBaseUrl
  );
  const fontLinks = collectSafeFontLinks(ctx);
  const hasCustomJs = safeJs.length > 0;
  const initPinMode = Boolean(ctx.pinMode);

  return `<!DOCTYPE html>
<html lang="ko" dir="${dir}"${initPinMode ? ' class="gdt-feedback-mode"' : ''}>
<head>
<meta charset="utf-8" />
${fontLinks}
<style>
:root { ${cssVars} }
${buildSharedPartsCss(ctx.ds)}
${IFRAME_BASE_CSS}
${compiledClipsCss}
${compiledComponentsCss}
${safeCss}
</style>
</head>
<body>
<div id="gdt-stage-root" class="gdt-custom-screen-root" data-screen-id="${esc(ctx.screen.spec.id)}" data-active-act="${esc(ctx.screen.activeActId)}">
${safeHtml}
</div>${noticeHtml}
<script>window.__GDT_HAS_CUSTOM_JS__=${hasCustomJs ? 'true' : 'false'};window.__GDT_INIT_PIN_MODE__=${initPinMode ? 'true' : 'false'};</script>
<script>
// Sounds play only on the parts page so far; a screen may hold a call copied from the script of the parts
window.gdtPlaySound = function () {};
${IFRAME_STUDIO_BRIDGE_JS}
</script>
${
  hasCustomJs
    ? `<script>
(function(){
  try {
${safeJs}
  } catch (err) {
    console.warn('[GDT Screen JS]', err);
  }
})();
</script>`
    : ''
}
</body>
</html>`;
}

/** Renders the complete Game-Native Stage HTML string (sandboxed iframe for custom HTML/CSS/SVG/JS, or legacy node renderer) */
export function renderScreenStageHtml(source: StageRenderContext): string {
  const ctx = { ...source, ds: withoutMalformedTokens(source.ds) };
  const dir = ctx.ds.scriptProfile.direction;
  const fontUi = getFontFamilyCss(ctx.ds, '{typography.family.ui}');
  const shake = ctx.frame?.shake;
  const shakeTransform =
    shake && (Math.abs(shake.offsetX) > 0.05 || Math.abs(shake.offsetY) > 0.05)
      ? `transform:translate(${shake.offsetX.toFixed(1)}px, ${shake.offsetY.toFixed(1)}px) rotate(${shake.angleDeg.toFixed(2)}deg);`
      : '';

  // Free-form token-driven 1600x900 HTML/CSS/SVG/JS screen mockup inside an isolated sandboxed iframe
  if (ctx.screen.spec.customHtml && ctx.screen.spec.customHtml.trim().length > 0) {
    const srcdoc = buildCustomScreenSrcdoc(ctx);
    const sig = computeCustomScreenSourceSig(ctx.screen.spec, buildSharedPartsCss(ctx.ds));
    return `<iframe
      id="gdt-screen-iframe"
      class="gdt-screen-iframe"
      data-custom-screen-iframe="1"
      data-screen-id="${esc(ctx.screen.spec.id)}"
      data-screen-sig="${esc(sig)}"
      sandbox="allow-scripts"
      scrolling="no"
      width="1600"
      height="900"
      srcdoc="${esc(srcdoc)}"
    ></iframe>`;
  }

  const nodesHtml = renderNode(ctx.screen.root, ctx, 'root');
  return `<div class="gdt-stage-viewport" dir="${dir}" style="position:relative;width:100%;height:100%;font-family:${fontUi};user-select:none;${shakeTransform}">
    ${nodesHtml}${buildNodeStateCss(ctx.ds, nodesHtml)}
  </div>`;
}
