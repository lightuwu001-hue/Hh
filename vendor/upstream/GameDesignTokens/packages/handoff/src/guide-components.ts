/**
 * @gdt/handoff — Component state section of the implementation guide.
 * Lists how every common part of a screen looks in each state, with token names and resolved values.
 */

import {
  collectScreenComponentStyles,
  componentSlotDisplay,
  mergeComponentStyle,
  resolveComponentStyle,
  type ResolvedDesignSystem,
} from '@gdt/core';
import {
  COMPONENT_STATES,
  type ComponentSlotId,
  type ComponentStateId,
  type CubicBezierValue,
  type DimensionValue,
  type GameFrameValue,
  type GameInteractionStateValue,
  type GameShapeValue,
  type GameSurfaceValue,
  type GdtRegistry,
  type TokenRef,
} from '@gdt/schema';
import { escapeCell } from './guide-text.js';

const STATE_LABELS: Record<ComponentStateId, string> = {
  normal: '평소',
  selected: '선택됨',
  hovered: '포인터 올림',
  focused: '포커스',
  pressed: '누름',
  disabled: '비활성',
};

/** Marks rows whose value the node mockup does not show as written. Explained above the tables. */
const DISPLAY_MARKS = { drawn: '', stage: ' ※', hidden: ' †' } as const;

const SLOT_LABELS: Record<ComponentSlotId, string> = {
  surface: '표면 재질',
  background: '바탕색',
  shape: '모서리 형태',
  frame: '테두리 규격',
  borderColor: '테두리 색',
  borderWidth: '테두리 두께',
  textColor: '글자색',
  labelColor: '이름표 글자색',
  accentColor: '채움색',
  ringColor: '포커스·선택 링 색',
  fontFamily: '서체',
  fontSize: '글자 크기',
  fontWeight: '글자 굵기',
  minHeight: '최소 높이',
  size: '가로·세로 크기',
  interaction: '상태 반응',
};

function describeInteraction(st: GameInteractionStateValue): string {
  const parts = [
    `크기 ×${st.scale}`,
    `세로 이동 ${st.offsetYPx}px`,
    `명도 ${st.lightnessDelta >= 0 ? '+' : ''}${st.lightnessDelta}`,
    `채도 ×${st.saturationScale}`,
  ];
  if (st.ringWidthPx > 0) parts.push(`링 ${st.ringWidthPx}px (간격 ${st.ringOffsetPx}px)`);
  if (st.glowIntensity > 0) parts.push(`발광 ${st.glowIntensity}`);
  if (st.opacity < 1) parts.push(`불투명도 ${st.opacity}`);
  return parts.join(', ');
}

function describeValue(ds: ResolvedDesignSystem, path: string): string {
  const color = ds.compiledColors[path];
  if (color) {
    const alpha = color.oklch.alpha ?? 1;
    return alpha < 1 ? `${color.hex} (불투명도 ${Math.round(alpha * 100)}%)` : color.hex;
  }
  const { type, resolvedValue: value } = ds.tokens[path];
  switch (type) {
    case 'dimension': {
      const d = value as DimensionValue;
      return `${d.value}${d.unit}`;
    }
    case 'fontFamily':
      return (value as string[]).join(', ');
    case 'game.shape': {
      const s = value as GameShapeValue;
      return `${s.silhouette}, 모서리 ${s.corners.join('/')}px`;
    }
    case 'game.frame': {
      const f = value as GameFrameValue;
      return `두께 ${f.strokeWidth}px, 하단 입체 ${f.bottomLipDepth}px, 장식 ${f.ornamentKind}`;
    }
    case 'game.surface': {
      const s = value as GameSurfaceValue;
      return `무늬 ${s.pattern.kind}, 광택 ${Number(s.sheenIntensity.toFixed(2))}, 배경 흐림 ${s.glassBlurPx}px`;
    }
    case 'game.interactionState':
      return describeInteraction(value as GameInteractionStateValue);
    default:
      return String(value);
  }
}

function describeEasing(easing: CubicBezierValue): string {
  return `cubic-bezier(${easing.join(', ')})`;
}

function renderPart(ds: ResolvedDesignSystem, path: string): string[] {
  const merged = mergeComponentStyle(ds.tokens, path);
  const style = resolveComponentStyle(ds, path);
  if (!merged || !style) return [];

  const { durationRef, easingRef } = merged.transition;
  const lines = [`#### \`${path}\``, ''];
  const description = ds.tokens[path].description;
  if (description) lines.push(description, '');
  if (merged.chain.length > 1) lines.push(`- **이어받음**: ${merged.chain.slice(1).map((p) => `\`${p}\``).join(' → ')}`);
  lines.push(
    `- **포커스**: ${style.focusable ? '받음' : '받지 않음'}`,
    `- **상태 전환**: ${style.transition.durationMs}ms${durationRef ? ` (\`${durationRef}\`)` : ''}, ${describeEasing(style.transition.easing)}${easingRef ? ` (\`${easingRef}\`)` : ''}`,
    '',
    '| 상태 | 모양 항목 | 토큰 | 값 |',
    '|---|---|---|---|'
  );
  for (const state of COMPONENT_STATES) {
    const slots = Object.entries(merged.states[state] ?? {}) as Array<[ComponentSlotId, TokenRef]>;
    for (const [slot, ref] of slots) {
      const tokenPath = ref.slice(1, -1);
      lines.push(
        `| ${STATE_LABELS[state]} (\`${state}\`) | ${SLOT_LABELS[slot]} (\`${slot}\`)${DISPLAY_MARKS[componentSlotDisplay(merged.chain, state, slot)]} | \`${escapeCell(tokenPath)}\` | ${escapeCell(describeValue(ds, tokenPath))} |`
      );
    }
  }
  lines.push('');
  return lines;
}

/** Markdown lines describing the common parts a screen uses, or an empty list when it uses none. */
export function renderComponentStateGuide(registry: GdtRegistry, ds: ResolvedDesignSystem, screenId: string): string[] {
  const paths = collectScreenComponentStyles(registry, ds, screenId);
  if (paths.length === 0) return [];
  const order = COMPONENT_STATES.map((s) => `${STATE_LABELS[s]}(\`${s}\`)`).join(' → ');
  return [
    '### 부품의 상태별 모양',
    '',
    '표에는 평소와 달라지는 항목만 적습니다. 적혀 있지 않은 항목은 평소 모양을 그대로 씁니다. 화면 노드에 직접 지정한 토큰(3. 토큰)이 있으면 그 값이 우선합니다.',
    '',
    `**상태가 겹칠 때**: ${order} 순서로 항목마다 덮어씁니다. 뒤에 오는 상태가 이깁니다. 예를 들어 선택된 부품에 포커스가 오면 포커스 항목이 이기고, 포커스에 없는 항목은 선택 모양을 유지합니다.`,
    '',
    '**※ 표시**: 노드로 만든 화면의 목업은 이 항목을 재생하지 않고 목업 무대의 자체 반응을 보여 줍니다. 목업의 움직임이 아니라 표의 토큰 값으로 구현하세요.',
    '',
    '**† 표시**: 노드로 만든 화면의 목업에는 보이지 않는 항목입니다. 구현할 때는 표의 토큰 값을 적용하세요.',
    '',
    ...paths.flatMap((p) => renderPart(ds, p)),
  ];
}
