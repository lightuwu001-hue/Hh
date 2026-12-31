/**
 * @gdt/core — Token Maturity Audit.
 *
 * "98.7% of component values use tokens" said nothing about whether the tokens were meaningful.
 * This audit replaces usage-rate optimism with explicit criteria: reference direction, value-named
 * tokens, screens binding raw palette values, unused or single-screen custom tokens, behavior
 * contract coverage, overflow-policy coverage, and color literals left inside free-form mockups.
 */

import type { GdtRegistry, ProjectCompositionSpec, ScreenNode, ScreenSpec, TokenTier } from '@gdt/schema';
import { composeDesignSystem, type ResolvedDesignSystem } from './composer.js';
import { componentStylePathForNode, findComponentStylesInMarkup } from './component-styles.js';
import { resolveScreenState } from './scaffolder.js';
import { collectTokenRefs, findValueNamedSegment, isTierReferenceAllowed, tokenPathToCssVar } from './tiers.js';

export const TEXT_BEARING_KINDS: ReadonlySet<string> = new Set([
  'Text',
  'Button',
  'HoldButton',
  'Card',
  'DialogBox',
  'Badge',
  'CutinBanner',
]);

/** True when a node displays text and therefore needs an overflowPolicy. */
export function isTextBearingNode(node: ScreenNode): boolean {
  return (
    TEXT_BEARING_KINDS.has(node.kind) &&
    Boolean(node.bindDataKey || node.label || node.props?.text || node.props?.label)
  );
}

/** Color literals (hex/rgb/hsl/oklch) — the values that silently fork a theme inside free-form mockups. */
const COLOR_LITERAL_PATTERN = /#[0-9a-fA-F]{3,8}\b|\brgba?\s*\(|\bhsla?\s*\(|\boklch\s*\(/g;

export interface ScreenTokenUsage {
  /** Token path -> where it is used on this screen (node id, act id, or 'customCss' etc.) */
  bindings: Map<string, Set<string>>;
  /** Text-bearing node count and how many of them declare an overflowPolicy */
  textNodes: number;
  textNodesWithPolicy: number;
  /** Color literals found in customHtml/customCss/customJs */
  colorLiteralCount: number;
  mode: 'nodes' | 'customHtml' | 'mixed';
}

function buildCssVarIndex(ds: ResolvedDesignSystem): Map<string, string> {
  const index = new Map<string, string>();
  for (const path of Object.keys(ds.tokens)) index.set(tokenPathToCssVar(path), path);
  return index;
}

function hasFreeFormMarkup(screen: ScreenSpec): boolean {
  return Boolean(screen.customHtml?.trim() || screen.customJs?.trim());
}

function countNodes(node: ScreenNode): number {
  return 1 + (node.children ?? []).reduce((sum, c) => sum + countNodes(c), 0);
}

/** Collects every token a screen binds: node styleTokens (compounds expanded), act patches, behavior, and `var(--gdt-*)`. */
export function collectScreenTokenUsage(
  registry: GdtRegistry,
  ds: ResolvedDesignSystem,
  screenId: string,
  cssVarIndex: Map<string, string> = buildCssVarIndex(ds)
): ScreenTokenUsage {
  const screen = registry.screens[screenId];
  const bindings = new Map<string, Set<string>>();
  const add = (path: string, where: string) => {
    const set = bindings.get(path) ?? new Set<string>();
    set.add(where);
    bindings.set(path, set);
  };
  let textNodes = 0;
  let textNodesWithPolicy = 0;
  let colorLiteralCount = 0;
  if (!screen) return { bindings, textNodes, textNodesWithPolicy, colorLiteralCount, mode: 'nodes' };

  const walk = (node: ScreenNode) => {
    for (const ref of collectTokenRefs(node.styleTokens ?? {})) add(ref, node.id);
    if (isTextBearingNode(node)) {
      textNodes++;
      if (node.overflowPolicy) textNodesWithPolicy++;
    }
    node.children?.forEach(walk);
  };
  walk(resolveScreenState(registry, screenId).root);

  for (const act of screen.acts) {
    for (const patch of act.nodePatches ?? []) {
      for (const ref of collectTokenRefs(patch.styleTokens ?? {})) add(ref, `${act.id}:${patch.nodeId}`);
    }
  }
  for (const control of screen.behavior?.controls ?? []) {
    for (const ref of collectTokenRefs(control.holdDurationToken)) add(ref, control.target);
  }

  const sources: Array<[string, string | undefined]> = [
    ['customHtml', screen.customHtml],
    ['customCss', screen.customCss],
    ['customJs', screen.customJs],
  ];
  for (const [label, text] of sources) {
    if (!text) continue;
    for (const match of text.matchAll(/var\(\s*(--gdt-[a-z0-9-]+)/gi)) {
      const path = cssVarIndex.get(match[1].toLowerCase());
      if (path) add(path, label);
    }
    colorLiteralCount += (text.match(COLOR_LITERAL_PATTERN) ?? []).length;
  }

  const freeForm = hasFreeFormMarkup(screen);
  const mode = !freeForm ? 'nodes' : countNodes(screen.root) > 1 ? 'mixed' : 'customHtml';
  return { bindings, textNodes, textNodesWithPolicy, colorLiteralCount, mode };
}

/** Component styles a screen draws: node kinds in every act, plus `gdt-c-*` classes in custom markup. */
export function collectScreenComponentStyles(
  registry: GdtRegistry,
  ds: ResolvedDesignSystem,
  screenId: string
): string[] {
  const screen = registry.screens[screenId];
  if (!screen) return [];
  const paths = new Set<string>();
  const walk = (node: ScreenNode) => {
    const path = componentStylePathForNode(ds.tokens, node);
    if (path) paths.add(path);
    node.children?.forEach(walk);
  };
  for (const actId of [undefined, ...screen.acts.map((a) => a.id)]) walk(resolveScreenState(registry, screenId, actId).root);

  const stylePaths = Object.keys(ds.tokens).filter((p) => ds.tokens[p].type === 'component.style');
  const markup = [screen.customHtml, screen.customCss, screen.customJs].filter(Boolean).join('\n');
  for (const path of findComponentStylesInMarkup(stylePaths, markup)) paths.add(path);
  return stylePaths.filter((p) => paths.has(p));
}

export type MaturityStatus = 'pass' | 'warn' | 'fail';

export interface MaturityCriterion {
  id:
    | 'tier-direction'
    | 'value-named'
    | 'ref-binding'
    | 'unused-custom'
    | 'screen-only-custom'
    | 'behavior-coverage'
    | 'overflow-coverage'
    | 'mockup-color-literals';
  label: string;
  standard: string;
  status: MaturityStatus;
  detail: string;
}

export interface ScreenMaturityRow {
  id: string;
  name: string;
  mode: ScreenTokenUsage['mode'];
  boundTokenCount: number;
  hasBehavior: boolean;
  behaviorRuleCount: number;
  textNodes: number;
  textNodesWithPolicy: number;
  colorLiteralCount: number;
}

export interface TokenMaturityReport {
  projectName: string;
  grade: 'mature' | 'developing' | 'immature';
  tokenCount: number;
  tierCounts: Record<TokenTier, number>;
  /** Tokens reachable from selected screens, compounds and recipes (transitively through references) */
  referencedCount: number;
  customTokens: string[];
  unusedCustomTokens: string[];
  /** Custom tokens bound by exactly one screen — a sign of per-screen sprawl */
  screenOnlyCustomTokens: Array<{ path: string; screenId: string }>;
  valueNamedTokens: Array<{ path: string; segment: string }>;
  tierViolations: Array<{ from: string; fromTier: TokenTier; to: string; toTier: TokenTier }>;
  refTierBindings: Array<{ owner: string; where: string; path: string }>;
  screens: ScreenMaturityRow[];
  criteria: MaturityCriterion[];
}

/** Share of a project's custom tokens that may be bound by a single screen before it counts as sprawl. */
export const SCREEN_ONLY_CUSTOM_TOKEN_RATIO = 0.3;

export function auditTokenMaturity(registry: GdtRegistry, spec: ProjectCompositionSpec): TokenMaturityReport {
  const ds = composeDesignSystem(registry, spec);
  const baseDs = composeDesignSystem(registry, { ...spec, tokenOverrides: {} });
  const cssVarIndex = buildCssVarIndex(ds);

  const tierCounts: Record<TokenTier, number> = { ref: 0, sys: 0, comp: 0 };
  const valueNamedTokens: TokenMaturityReport['valueNamedTokens'] = [];
  const tierViolations: TokenMaturityReport['tierViolations'] = [];
  for (const [path, entry] of Object.entries(ds.tokens)) {
    tierCounts[entry.tier]++;
    const segment = findValueNamedSegment(path, entry.tier);
    if (segment) valueNamedTokens.push({ path, segment });
    for (const target of collectTokenRefs(entry.rawValue)) {
      const targetEntry = ds.tokens[target];
      if (targetEntry && !isTierReferenceAllowed(entry.tier, targetEntry.tier)) {
        tierViolations.push({ from: path, fromTier: entry.tier, to: target, toTier: targetEntry.tier });
      }
    }
  }

  // Direct consumers: selected screens, compounds, recipes
  const direct = new Map<string, Set<string>>();
  const addDirect = (path: string, owner: string) => {
    const set = direct.get(path) ?? new Set<string>();
    set.add(owner);
    direct.set(path, set);
  };
  const refTierBindings: TokenMaturityReport['refTierBindings'] = [];
  const screens: ScreenMaturityRow[] = [];
  for (const screenId of spec.selectedScreens) {
    const screen = registry.screens[screenId];
    if (!screen) continue;
    const usage = collectScreenTokenUsage(registry, ds, screenId, cssVarIndex);
    for (const [path, whereSet] of usage.bindings) {
      addDirect(path, `screen:${screenId}`);
      if (ds.tokens[path]?.tier === 'ref') {
        for (const where of whereSet) refTierBindings.push({ owner: `screens.${screenId}`, where, path });
      }
    }
    for (const path of collectScreenComponentStyles(registry, ds, screenId)) addDirect(path, `screen:${screenId}`);
    screens.push({
      id: screenId,
      name: screen.name,
      mode: usage.mode,
      boundTokenCount: usage.bindings.size,
      hasBehavior: Boolean(screen.behavior),
      behaviorRuleCount: screen.behavior?.rules?.length ?? 0,
      textNodes: usage.textNodes,
      textNodesWithPolicy: usage.textNodesWithPolicy,
      colorLiteralCount: usage.colorLiteralCount,
    });
  }
  for (const [compId, comp] of Object.entries(registry.compounds)) {
    const walk = (node: ScreenNode) => {
      for (const ref of collectTokenRefs(node.styleTokens ?? {})) addDirect(ref, `compound:${compId}`);
      node.children?.forEach(walk);
    };
    walk(comp.root);
  }
  for (const [recipeId, recipe] of Object.entries(registry.recipes)) {
    for (const ref of collectTokenRefs(recipe)) addDirect(ref, `recipe:${recipeId}`);
  }

  // Transitive closure through token references
  const referenced = new Set<string>();
  const stack = [...direct.keys()];
  while (stack.length > 0) {
    const path = stack.pop()!;
    if (referenced.has(path) || !ds.tokens[path]) continue;
    referenced.add(path);
    for (const next of collectTokenRefs(ds.tokens[path].rawValue)) stack.push(next);
  }

  const customTokens = Object.keys(ds.tokens).filter((p) => !baseDs.tokens[p]).sort();
  const unusedCustomTokens = customTokens.filter((p) => !referenced.has(p));
  const screenOnlyCustomTokens: TokenMaturityReport['screenOnlyCustomTokens'] = [];
  for (const path of customTokens) {
    const owners = [...(direct.get(path) ?? [])];
    if (owners.length === 1 && owners[0].startsWith('screen:')) {
      screenOnlyCustomTokens.push({ path, screenId: owners[0].slice('screen:'.length) });
    }
  }

  const usedCustomCount = customTokens.length - unusedCustomTokens.length;
  const screenOnlyRatio = usedCustomCount > 0 ? screenOnlyCustomTokens.length / usedCustomCount : 0;
  const withBehavior = screens.filter((s) => s.hasBehavior).length;
  const textTotal = screens.reduce((n, s) => n + s.textNodes, 0);
  const textWithPolicy = screens.reduce((n, s) => n + s.textNodesWithPolicy, 0);
  const literalTotal = screens.reduce((n, s) => n + s.colorLiteralCount, 0);

  const criteria: MaturityCriterion[] = [
    {
      id: 'tier-direction',
      label: '참조 방향',
      standard: 'comp → sys/ref, sys → ref만 허용',
      status: tierViolations.length === 0 ? 'pass' : 'fail',
      detail: tierViolations.length === 0 ? '역방향 참조 없음' : `역방향 참조 ${tierViolations.length}건`,
    },
    {
      id: 'value-named',
      label: '의미 있는 이름',
      standard: '값을 이름으로 쓴 토큰 0개 (예: size-46q)',
      status: valueNamedTokens.length === 0 ? 'pass' : 'fail',
      detail: valueNamedTokens.length === 0 ? '값 이름 토큰 없음' : `${valueNamedTokens.length}개`,
    },
    {
      id: 'ref-binding',
      label: '화면의 원시값 직접 참조',
      standard: '화면은 sys/comp 토큰만 바인딩',
      status: refTierBindings.length === 0 ? 'pass' : 'warn',
      detail: refTierBindings.length === 0 ? '없음' : `${refTierBindings.length}곳`,
    },
    {
      id: 'unused-custom',
      label: '미사용 커스텀 토큰',
      standard: '프로젝트가 추가한 토큰은 어딘가에서 쓰임',
      status: unusedCustomTokens.length === 0 ? 'pass' : 'warn',
      detail: `${customTokens.length}개 중 미사용 ${unusedCustomTokens.length}개`,
    },
    {
      id: 'screen-only-custom',
      label: '화면 전용 토큰 비율',
      standard: `커스텀 토큰 중 한 화면만 쓰는 비율 ≤ ${Math.round(SCREEN_ONLY_CUSTOM_TOKEN_RATIO * 100)}%`,
      status: screenOnlyRatio <= SCREEN_ONLY_CUSTOM_TOKEN_RATIO ? 'pass' : 'warn',
      detail: usedCustomCount === 0 ? '사용 중인 커스텀 토큰 없음' : `${Math.round(screenOnlyRatio * 100)}% (${screenOnlyCustomTokens.length}/${usedCustomCount})`,
    },
    {
      id: 'behavior-coverage',
      label: '행동 계약',
      standard: '선택한 모든 화면에 행동 계약(behavior)',
      status: screens.length === 0 || withBehavior === screens.length ? 'pass' : withBehavior === 0 ? 'fail' : 'warn',
      detail: screens.length === 0 ? '선택한 화면 없음' : `${withBehavior}/${screens.length} 화면`,
    },
    {
      id: 'overflow-coverage',
      label: '글자 넘침 정책',
      standard: '글자를 표시하는 모든 노드에 overflowPolicy',
      status: textWithPolicy === textTotal ? 'pass' : 'fail',
      detail: textTotal === 0 ? '글자 노드 없음' : `${textWithPolicy}/${textTotal} 노드`,
    },
    {
      id: 'mockup-color-literals',
      label: '자유 목업 색 리터럴',
      standard: 'customHtml/Css/Js의 색은 var(--gdt-*)로만',
      status: literalTotal === 0 ? 'pass' : 'warn',
      detail: literalTotal === 0 ? '없음' : `${literalTotal}곳`,
    },
  ];

  const grade = criteria.some((c) => c.status === 'fail')
    ? 'immature'
    : criteria.some((c) => c.status === 'warn')
      ? 'developing'
      : 'mature';

  return {
    projectName: spec.projectName,
    grade,
    tokenCount: Object.keys(ds.tokens).length,
    tierCounts,
    referencedCount: referenced.size,
    customTokens,
    unusedCustomTokens,
    screenOnlyCustomTokens,
    valueNamedTokens,
    tierViolations,
    refTierBindings,
    screens,
    criteria,
  };
}

const STATUS_MARK: Record<MaturityStatus, string> = { pass: '✓', warn: '△', fail: '✗' };
const GRADE_LABEL: Record<TokenMaturityReport['grade'], string> = {
  mature: '성숙 (mature)',
  developing: '정리 중 (developing)',
  immature: '미성숙 (immature)',
};

/** Human/agent-readable Markdown summary of a maturity report. */
export function formatMaturityReport(report: TokenMaturityReport): string {
  const lines = [
    `# 토큰 성숙도 — ${report.projectName}: ${GRADE_LABEL[report.grade]}`,
    '',
    `- 토큰 ${report.tokenCount}개 (ref ${report.tierCounts.ref} · sys ${report.tierCounts.sys} · comp ${report.tierCounts.comp}), 화면·부품·레시피에서 닿는 토큰 ${report.referencedCount}개`,
    `- 커스텀 토큰 ${report.customTokens.length}개`,
    '',
    '| 기준 | 판정 | 내용 | 기준값 |',
    '|---|---|---|---|',
    ...report.criteria.map((c) => `| ${c.label} | ${STATUS_MARK[c.status]} | ${c.detail} | ${c.standard} |`),
  ];
  const listSection = (title: string, items: string[]) => {
    if (items.length === 0) return;
    lines.push('', `## ${title}`, ...items.slice(0, 30).map((i) => `- ${i}`));
    if (items.length > 30) lines.push(`- … 외 ${items.length - 30}개`);
  };
  listSection('역방향 참조', report.tierViolations.map((v) => `\`${v.from}\` (${v.fromTier}) → \`${v.to}\` (${v.toTier})`));
  listSection('값 이름 토큰', report.valueNamedTokens.map((v) => `\`${v.path}\` (구간 \`${v.segment}\`)`));
  listSection('원시값(ref) 직접 바인딩', report.refTierBindings.map((b) => `${b.owner} · ${b.where} → \`${b.path}\``));
  listSection('미사용 커스텀 토큰', report.unusedCustomTokens.map((p) => `\`${p}\``));
  listSection('한 화면 전용 커스텀 토큰', report.screenOnlyCustomTokens.map((s) => `\`${s.path}\` (${s.screenId})`));
  if (report.screens.length > 0) {
    lines.push('', '## 화면별', '| 화면 | 방식 | 토큰 | 행동 계약 | 글자 정책 | 색 리터럴 |', '|---|---|---|---|---|---|');
    for (const s of report.screens) {
      lines.push(
        `| \`${s.id}\` ${s.name} | ${s.mode} | ${s.boundTokenCount} | ${s.hasBehavior ? `${s.behaviorRuleCount}줄` : '없음'} | ${s.textNodesWithPolicy}/${s.textNodes} | ${s.colorLiteralCount} |`
      );
    }
  }
  return lines.join('\n');
}
