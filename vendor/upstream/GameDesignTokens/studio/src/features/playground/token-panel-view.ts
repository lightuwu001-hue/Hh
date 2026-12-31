import type { ResolvedDesignSystem } from '@gdt/core';
import { escapeHtml } from '../../shared/html.js';
import { renderSlideOverTokenDrawer } from '../tokens/drawer-view.js';
import { collectPartTokenPaths, listPartPaths } from './component-parts.js';
import { renderComponentParts } from './component-parts-view.js';
import type { PlaygroundState } from './state.js';
import { renderTokenRow } from './token-row-view.js';

export type TokenDockSelection = Pick<PlaygroundState, 'selectedId' | 'stylePart' | 'styleState'>;

/** 토큰 경로의 첫 마디 → 패널에서 묶이는 역할 */
const ROLE_BY_PREFIX = {
  color: '색',
  shape: '모양 · 표면',
  frame: '모양 · 표면',
  surface: '모양 · 표면',
  elevation: '모양 · 표면',
  scrim: '모양 · 표면',
  interaction: '상태 반응',
  motion: '모션',
  sizing: '크기 · 글자',
  spacing: '크기 · 글자',
  typography: '크기 · 글자',
} as const;

type TokenPrefix = keyof typeof ROLE_BY_PREFIX;
/** `component.*`는 역할 목록 대신 부품·상태 보기로 나온다 */
type LabTokenPath = `${TokenPrefix | 'component'}.${string}`;

const ROLE_ORDER = [...new Set(Object.values(ROLE_BY_PREFIX))];

export interface LabGroupMeta {
  id: string;
  num: string;
  name: string;
  shortName: string;
  /**
   * 이 구역이 실제로 읽는 토큰과, 보여 주는 부품의 component.style.
   * 그 밖에 바꿔도 화면이 달라지지 않는 토큰은 넣지 않는다.
   */
  tokens: readonly LabTokenPath[];
}

export const LAB_GROUPS: readonly LabGroupMeta[] = [
  {
    id: 'buttons',
    num: '01',
    name: '버튼 · 6상태 · 조작 안전장치',
    shortName: '버튼·안전',
    tokens: [
      'component.button',
      'component.buttonPrimary',
      'component.buttonGhost',
      'component.buttonDanger',
      'color.accent.primary',
      'color.accent.positive',
      'color.accent.danger',
      'color.text.onAccent',
      'color.text.primary',
      'color.text.secondary',
      'color.text.muted',
      'color.surface.panel',
      'color.surface.inset',
      'color.border.default',
      'color.border.subtle',
      'color.border.focus',
      'shape.button',
      'frame.button',
      'interaction.hover',
      'interaction.pressed',
      'interaction.focused',
      'interaction.disabled',
      'motion.feedback.holdConfirm',
      'motion.feedback.repeatDamping',
      'motion.input.pointer',
      'motion.input.gamepad',
      'motion.input.touch',
      'sizing.control.md',
      'spacing.md',
      'typography.family.ui',
      'typography.family.mono',
    ],
  },
  {
    id: 'panels',
    num: '02',
    name: '패널 · 카드 · In/Loop/Out',
    shortName: '패널·모션',
    tokens: [
      'component.card',
      'color.surface.panel',
      'color.surface.card',
      'color.border.default',
      'color.accent.primary',
      'color.text.primary',
      'color.text.secondary',
      'surface.panel',
      'surface.card',
      'shape.panel',
      'shape.card',
      'shape.badge',
      'frame.panel',
      'frame.card',
      'elevation.2',
      'motion.in.panel',
      'motion.out.panel',
      'motion.loop.ambient',
      'spacing.md',
      'typography.family.display',
      'typography.family.ui',
      'typography.family.mono',
    ],
  },
  {
    id: 'gauges',
    num: '03',
    name: '게이지 · 수치 롤링 · 로딩 교차',
    shortName: '게이지·로딩',
    tokens: [
      'color.surface.inset',
      'color.border.subtle',
      'color.accent.positive',
      'color.accent.primary',
      'color.accent.warning',
      'color.accent.danger',
      'color.text.primary',
      'color.text.secondary',
      'shape.input',
      'shape.badge',
      'motion.feedback.valueDelta',
      'motion.feedback.loadingCrossfade',
      'spacing.md',
      'typography.family.ui',
      'typography.family.mono',
    ],
  },
  {
    id: 'slots',
    num: '04',
    name: '그리드 슬롯 · 스태거 예산 · 이동 포커스',
    shortName: '슬롯·포커스',
    tokens: [
      'component.slot',
      'color.surface.inset',
      'color.border.default',
      'color.border.focus',
      'color.accent.primary',
      'color.text.primary',
      'color.text.muted',
      'shape.card',
      'motion.in.item',
      'motion.loop.focus',
      'motion.input.pointer',
      'motion.input.gamepad',
      'motion.input.touch',
      'sizing.slot.md',
      'spacing.md',
      'typography.family.mono',
    ],
  },
  {
    id: 'inputs',
    num: '05',
    name: '옵션 · 드롭다운 · 경계 탄성',
    shortName: '옵션·경계',
    tokens: [
      'component.toggle',
      'component.slider',
      'color.surface.panel',
      'color.surface.card',
      'color.surface.inset',
      'color.surface.elevated',
      'color.border.default',
      'color.border.subtle',
      'color.border.focus',
      'color.accent.primary',
      'color.text.primary',
      'color.text.secondary',
      'color.text.muted',
      'shape.input',
      'shape.button',
      'elevation.3',
      'motion.feedback.boundaryResistance',
      'motion.spring.spatialFast',
      'sizing.control.md',
      'spacing.md',
      'typography.family.ui',
      'typography.family.mono',
    ],
  },
  {
    id: 'navigation',
    num: '06',
    name: '화면 전환 토폴로지 · 인터럽트',
    shortName: '전환·탭',
    tokens: [
      'component.tab',
      'color.surface.panel',
      'color.surface.card',
      'color.surface.inset',
      'color.border.default',
      'color.border.subtle',
      'color.accent.primary',
      'color.text.primary',
      'color.text.secondary',
      'color.text.muted',
      'color.text.onAccent',
      'shape.button',
      'shape.badge',
      'elevation.3',
      'motion.transition.lateralPeer',
      'motion.transition.hierarchicalPush',
      'motion.transition.sharedContainer',
      'sizing.control.md',
      'spacing.md',
      'typography.family.ui',
      'typography.family.mono',
    ],
  },
  {
    id: 'overlays',
    num: '07',
    name: '모달 · 스크림 · 툴팁',
    shortName: '모달·스크림',
    tokens: [
      'color.surface.elevated',
      'color.border.default',
      'color.accent.primary',
      'color.accent.positive',
      'color.text.primary',
      'color.text.secondary',
      'color.text.muted',
      'surface.panel',
      'surface.card',
      'shape.panel',
      'shape.card',
      'frame.panel',
      'elevation.3',
      'elevation.4',
      'scrim.medium',
      'motion.in.modal',
      'motion.out.modal',
      'spacing.md',
      'typography.family.display',
      'typography.family.ui',
      'typography.family.mono',
    ],
  },
  {
    id: 'feedback',
    num: '08',
    name: '배지 · 알림 · 주의 루프',
    shortName: '알림·루프',
    tokens: [
      'color.accent.primary',
      'color.accent.positive',
      'color.accent.warning',
      'color.accent.danger',
      'color.surface.card',
      'color.border.default',
      'color.border.subtle',
      'color.text.primary',
      'shape.badge',
      'motion.loop.attention',
      'spacing.md',
      'typography.family.ui',
    ],
  },
];

function roleOf(path: string): string | undefined {
  return ROLE_BY_PREFIX[path.slice(0, path.indexOf('.')) as TokenPrefix];
}

/** 역할 순서대로 묶은 토큰. 프로젝트가 새로 만든 경로는 '그 밖'에 모인다. */
export function groupTokensByRole(paths: readonly string[]): Array<[role: string, paths: string[]]> {
  return [...ROLE_ORDER, '그 밖']
    .map((role): [string, string[]] => [role, paths.filter((p) => (roleOf(p) ?? '그 밖') === role)])
    .filter(([, own]) => own.length > 0);
}

/** 구역 메모에 붙일 토큰: 직접 읽는 토큰과 부품들이 모든 상태에서 쓰는 토큰 */
export function labTokenPaths(ds: ResolvedDesignSystem, groupId: string): string[] {
  const own = LAB_GROUPS.find((g) => g.id === groupId)?.tokens.filter((p) => ds.tokens[p]) ?? [];
  return [...new Set([...own, ...collectPartTokenPaths(ds, listPartPaths(ds, own))])];
}

function renderTokenList(ds: ResolvedDesignSystem, group: LabGroupMeta, selection: TokenDockSelection): string {
  const parts = listPartPaths(ds, group.tokens);
  const partTokens = collectPartTokenPaths(ds, parts);
  // 부품 보기에 나온 토큰은 아래 목록에서 뺀다
  const paths = group.tokens.filter((p) => ds.tokens[p] && roleOf(p) && !partTokens.has(p));
  const sections = ROLE_ORDER.map((role) => {
    const own = paths.filter((p) => roleOf(p) === role);
    if (own.length === 0) return '';
    return `
      <section class="lab-tok-role">
        <h4>${role} <span>${own.length}</span></h4>
        ${own.map((p) => renderTokenRow(ds, p)).join('')}
      </section>
    `;
  }).join('');

  return `
    <header class="lab-tok-head">
      <div>
        <span class="lab-tok-num">${group.num}</span>
        <strong>${escapeHtml(group.name)}</strong>
        <small>적용 토큰 ${paths.length + partTokens.size}개</small>
      </div>
      <button type="button" class="lab-tok-close" data-lab-close-inspector="1" aria-label="토큰 패널 닫기">×</button>
    </header>
    <div class="lab-tok-body">
      ${renderComponentParts(ds, parts, selection.stylePart, selection.styleState)}
      ${parts.length > 0 && paths.length > 0 ? '<h3 class="lab-tok-rest">이 구역의 다른 토큰</h3>' : ''}
      ${sections}
    </div>
  `;
}

/** 도크 안쪽 내용. 편집 중이면 편집 서랍, 아니면 고른 부품의 토큰 목록, 둘 다 없으면 빈 문자열. */
export function renderTokenDockContent(
  ds: ResolvedDesignSystem,
  selection: TokenDockSelection,
  editingPath: string | null
): string {
  if (editingPath) return renderSlideOverTokenDrawer(ds, editingPath);
  const group = LAB_GROUPS.find((g) => g.id === selection.selectedId);
  return group ? renderTokenList(ds, group, selection) : '';
}

export function renderTokenDock(
  ds: ResolvedDesignSystem,
  selection: TokenDockSelection,
  editingPath: string | null
): string {
  const content = renderTokenDockContent(ds, selection, editingPath);
  return `
    <div class="lab-token-dock" id="lab-token-dock" role="region" aria-label="적용 토큰" ${content ? '' : 'hidden'}>
      ${content}
    </div>
  `;
}
