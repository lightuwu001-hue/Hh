/**
 * @gdt/handoff — Engine-Neutral Implementation Guide.
 *
 * Turns a finished mockup into a guide any implementer (human or AI, any engine) can follow without
 * re-reading the mockup source: structure as size rules, tokens by role, component states, the
 * behavior table, overflow policies with worst-case samples, choreography, engine divergence notes,
 * and acceptance criteria. It contains no engine code on purpose.
 */

import {
  ACCEPTANCE_CRITERIA,
  BEHAVIOR_CHECKS,
  DEFAULT_CONTROL_BEHAVIORS,
  ENGINE_DIVERGENCE_NOTES,
  FOCUS_RESTORE_LABELS,
  IMPLEMENTATION_PROCESS,
  PRIMITIVE_CONTROL_KIND,
  VALUE_COMMIT_LABELS,
  auditTokenMaturity,
  buildScreenFlowGraph,
  collectScreenTokenUsage,
  composeDesignSystem,
  formatMaturityReport,
  isTextBearingNode,
  resolveScreenState,
  type ResolvedDesignSystem,
} from '@gdt/core';
import type {
  AssetManifest,
  BehaviorControlKind,
  BehaviorControlSpec,
  GdtRegistry,
  PrimitiveKind,
  ProjectCompositionSpec,
  ScreenFlowGraph,
  ScreenNode,
  ScreenSpec,
} from '@gdt/schema';
import { generateAssetGuide, type AssetGuideOptions } from './guide-assets.js';
import { renderComponentStateGuide } from './guide-components.js';
import { renderChoreographySection } from './guide-motion.js';
import { escapeCell } from './guide-text.js';

const GUIDE_DIR = 'guide';

/** The project's `gdt-workspace/assets.json`, read by the caller */
export interface GuideAssets extends AssetGuideOptions {
  manifest: AssetManifest;
}

function screenGuidePath(screenId: string): string {
  return `${GUIDE_DIR}/screens/${screenId}.md`;
}

function truncate(text: string, max = 90): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** One-line human-readable value of a resolved token */
function summarizeTokenValue(ds: ResolvedDesignSystem, path: string): string {
  const entry = ds.tokens[path];
  if (!entry) return '(정의 없음)';
  const color = ds.compiledColors[path];
  if (color) return `${color.hex} · oklch(${color.oklch.l.toFixed(2)} ${color.oklch.c.toFixed(3)} ${color.oklch.h})`;
  const v = entry.resolvedValue as unknown;
  if (typeof v === 'object' && v !== null && 'value' in v && 'unit' in v) {
    const dim = v as { value: number; unit: string };
    return `${dim.value}${dim.unit}`;
  }
  return truncate(typeof v === 'string' || typeof v === 'number' ? String(v) : JSON.stringify(v));
}

function describeSizeRule(node: ScreenNode): string {
  const rule = node.layout?.sizeRule;
  if (!rule) return '';
  if (rule.mode === 'auto') return 'auto';
  if (rule.mode === 'fill') return `fill×${rule.weight}`;
  return `fixed ${rule.tokenOrRatio}`;
}

function renderNodeTree(node: ScreenNode, depth = 0, out: string[] = []): string[] {
  const parts = [`\`${node.id}\` (${node.kind})`];
  if (node.layout?.direction) parts.push(node.layout.direction);
  const size = describeSizeRule(node);
  if (size) parts.push(`크기 ${size}`);
  if (node.layout?.anchor) parts.push(`기준 ${node.layout.anchor}`);
  if (node.layout?.gapToken) parts.push(`간격 ${node.layout.gapToken}`);
  if (node.layout?.paddingToken) parts.push(`안쪽 여백 ${node.layout.paddingToken}`);
  if (node.bindDataKey) parts.push(`데이터 \`${node.bindDataKey}\``);
  if (node.overflowPolicy) parts.push(`넘침 ${node.overflowPolicy}`);
  if (node.interaction?.focusable) parts.push(`포커스 #${node.interaction.focusOrder ?? '-'}`);
  out.push(`${'  '.repeat(depth)}- ${parts.join(' · ')}`);
  node.children?.forEach((c) => renderNodeTree(c, depth + 1, out));
  return out;
}

function collectNodes(node: ScreenNode, out: ScreenNode[] = []): ScreenNode[] {
  out.push(node);
  node.children?.forEach((c) => collectNodes(c, out));
  return out;
}

function collectScreenRecipeIds(registry: GdtRegistry, screen: ScreenSpec, flow: ScreenFlowGraph): string[] {
  const ids = new Set<string>();
  for (const node of collectNodes(screen.root)) {
    const it = node.interaction;
    if (!it) continue;
    [it.hoverRecipeId, it.pressRecipeId, it.confirmRecipeId, it.rejectRecipeId].forEach((id) => id && ids.add(id));
    if (it.triggerAction?.type === 'playRecipe') ids.add(it.triggerAction.recipeId);
  }
  for (const act of screen.acts) act.recipes?.forEach((r) => ids.add(r.recipeId));
  for (const rule of screen.behavior?.rules ?? []) if (rule.feedback?.recipeId) ids.add(rule.feedback.recipeId);
  for (const edge of flow.edges) if (edge.fromScreenId === screen.id) ids.add(edge.transitionRecipeId);
  return [...ids].filter((id) => Boolean(registry.recipes[id]));
}

interface ControlRow {
  target: string;
  control: BehaviorControlKind;
  spec?: BehaviorControlSpec;
}

/** Controls declared in the contract plus primitives found in the node tree (defaults apply to the latter). */
function collectControls(screen: ScreenSpec, nodes: ScreenNode[]): ControlRow[] {
  const rows: ControlRow[] = (screen.behavior?.controls ?? []).map((c) => ({ target: c.target, control: c.control, spec: c }));
  const declared = new Set(rows.map((r) => r.target));
  for (const node of nodes) {
    const kind = PRIMITIVE_CONTROL_KIND[node.kind as PrimitiveKind];
    if (kind && !declared.has(node.id)) rows.push({ target: node.id, control: kind });
  }
  return rows;
}

function renderBehaviorSection(screen: ScreenSpec, nodes: ScreenNode[], lines: string[]): void {
  const contract = screen.behavior;
  const freeForm = Boolean(screen.customHtml?.trim() || screen.customJs?.trim());
  lines.push('## 5. 행동', '');
  if (!contract) {
    lines.push(
      '> ⚠ **행동 정보 없음.** 이 화면에는 행동 계약(`behavior`)이 없습니다.' +
        (freeForm ? ' 자유 목업이라 포커스·확정·복귀 동작이 스크립트와 브라우저 안에만 있습니다.' : '') +
        ' 구현 전에 목업을 직접 조작해 아래 4대 확인과 행동표를 먼저 채우세요. 짐작으로 채우면 화면마다 다른 곳이 틀립니다.',
      ''
    );
  } else {
    if (contract.initialFocus) lines.push(`- **첫 포커스**: \`${contract.initialFocus}\``);
    if (contract.cancelAction) lines.push(`- **뒤로/취소**: ${contract.cancelAction}`);
    if (contract.initialFocus || contract.cancelAction) lines.push('');
  }

  lines.push('### 4대 확인', '', '| 항목 | 이 화면 | 확인할 것 |', '|---|---|---|');
  for (const check of BEHAVIOR_CHECKS) {
    const raw = contract?.checks?.[check.key];
    let value = '**미확인**';
    if (raw !== undefined) {
      if (check.key === 'valueCommit') value = VALUE_COMMIT_LABELS[raw as keyof typeof VALUE_COMMIT_LABELS] ?? String(raw);
      else if (check.key === 'focusRestore') value = FOCUS_RESTORE_LABELS[raw as keyof typeof FOCUS_RESTORE_LABELS] ?? String(raw);
      else value = raw === true ? '예' : raw === false ? '아니오' : '해당 없음';
    }
    lines.push(`| ${check.label} | ${value} | ${check.question} |`);
  }
  lines.push('');

  const controls = collectControls(screen, nodes);
  if (controls.length > 0) {
    lines.push('### 컨트롤 동작 (브라우저가 대신 하던 일 포함)', '');
    for (const row of controls) {
      const def = DEFAULT_CONTROL_BEHAVIORS[row.control];
      const commit = row.spec?.valueCommit ?? def.valueCommit;
      const extras = [
        `확정: ${VALUE_COMMIT_LABELS[commit]}`,
        row.spec?.step !== undefined ? `단계: ${row.spec.step}` : '',
        row.spec?.wrap !== undefined ? `끝에서 ${row.spec.wrap ? '순환' : '멈춤'}` : '',
        row.spec?.holdDurationToken ? `홀드 시간: \`${row.spec.holdDurationToken}\`` : '',
        row.spec ? '' : '(계약에 없음 — 기본 동작 가정, 목업과 대조 필요)',
      ].filter(Boolean);
      lines.push(`- **\`${row.target}\`** ${def.label} — ${extras.join(' · ')}`);
      for (const b of def.implicitBehaviors) lines.push(`  - ${b}`);
      if (row.spec?.notes) lines.push(`  - 메모: ${row.spec.notes}`);
    }
    lines.push('');
  }

  lines.push('### 행동표', '');
  if (contract?.rules?.length) {
    lines.push('| 대상 | 입력 | 조건 | 결과 | 소리·알림 | 포커스 |', '|---|---|---|---|---|---|');
    for (const r of contract.rules) {
      const fb = [
        r.feedback?.soundEventId ? `소리 \`${r.feedback.soundEventId}\`` : '',
        r.feedback?.recipeId ? `연출 \`${r.feedback.recipeId}\`` : '',
        r.feedback?.notice ? `알림 "${r.feedback.notice}"` : '',
      ]
        .filter(Boolean)
        .join(', ');
      lines.push(
        `| \`${escapeCell(r.target)}\` | ${escapeCell(r.input)} | ${escapeCell(r.condition ?? '항상')} | ${escapeCell(r.result)} | ${escapeCell(fb || '-')} | ${escapeCell(r.focus ?? '-')} |`
      );
    }
  } else {
    const focusables = nodes.filter((n) => n.interaction?.focusable);
    lines.push('행동표가 비어 있습니다.' + (focusables.length > 0 ? ' 노드에 적힌 상호작용만 옮깁니다:' : ''));
    for (const n of focusables) {
      const t = n.interaction?.triggerAction;
      const action =
        t?.type === 'navigateScreen'
          ? `화면 이동 → ${t.targetScreenId}`
          : t?.type === 'playRecipe'
            ? `연출 ${t.recipeId}`
            : t?.type === 'activateAct'
              ? `상태 전환 → ${t.actId}`
              : '확정 동작 미기재';
      lines.push(`- \`${n.id}\` (${n.kind}, 포커스 #${n.interaction?.focusOrder ?? '-'}): ${action}`);
    }
  }
  for (const note of contract?.notes ?? []) lines.push(`- 메모: ${note}`);
  lines.push('');
}

function renderScreenGuide(
  registry: GdtRegistry,
  ds: ResolvedDesignSystem,
  screen: ScreenSpec,
  flow: ScreenFlowGraph
): string {
  const usage = collectScreenTokenUsage(registry, ds, screen.id);
  const nodes = collectNodes(resolveScreenState(registry, screen.id).root);
  const lines: string[] = [`# ${screen.name} (\`${screen.id}\`) — 구현 가이드`, ''];

  // 1. Overview
  const incoming = flow.edges.filter((e) => e.toScreenId === screen.id);
  const outgoing = flow.edges.filter((e) => e.fromScreenId === screen.id);
  const modeLabel = { nodes: '노드 트리', customHtml: '자유 목업(HTML)', mixed: '노드 트리 + 자유 목업' }[usage.mode];
  lines.push(
    '## 1. 개요',
    '',
    `- **설명**: ${screen.description || '-'}`,
    `- **층(layer)**: \`${screen.layer}\` · **분류**: \`${screen.category}\` · **배경 검수**: \`${screen.defaultBackdrop}\``,
    `- **목업 방식**: ${modeLabel}`,
    `- **들어오는 길**: ${incoming.length ? incoming.map((e) => `\`${e.fromScreenId}\`의 "${e.triggerLabel}"`).join(', ') : '-'}`,
    `- **나가는 길**: ${outgoing.length ? outgoing.map((e) => `"${e.triggerLabel}" → \`${e.toScreenId}\` (전환 \`${e.transitionRecipeId}\`)`).join(', ') : '-'}`,
    ''
  );

  // 2. Structure
  lines.push('## 2. 구조', '', '좌표가 아니라 크기 분배 규칙을 옮깁니다. 엔진의 기본 레이아웃(자동·채우기·고정, 최소·최대)으로 표현하세요.', '');
  if (usage.mode === 'customHtml') {
    lines.push(`**원본은 프로젝트의 \`screens/${screen.id}.html\`입니다.** 모양·구조·동작은 이 파일을 직접 읽고 열어 확인하세요. 이 가이드와 다르면 원본을 따릅니다.`,
      '',
      '노드 트리가 없는 자유 목업입니다. 반복 행은 한 번만 정리하고 계산된 좌표는 옮기지 마세요.', '');
  } else {
    lines.push(...renderNodeTree(nodes[0]), '');
  }

  // 3. Tokens
  lines.push('## 3. 토큰', '');
  if (usage.bindings.size === 0) {
    lines.push('이 화면에서 찾은 토큰 바인딩이 없습니다.', '');
  } else {
    lines.push('| 토큰 | 계층 | 값 | 쓰인 곳 |', '|---|---|---|---|');
    for (const path of [...usage.bindings.keys()].sort()) {
      const entry = ds.tokens[path];
      const where = [...(usage.bindings.get(path) ?? [])].slice(0, 4).join(', ');
      lines.push(`| \`${path}\` | ${entry?.tier ?? '-'} | ${escapeCell(summarizeTokenValue(ds, path))} | ${escapeCell(where)} |`);
    }
    lines.push('');
  }
  if (usage.colorLiteralCount > 0) {
    lines.push(`> △ 자유 목업 안에 색 리터럴이 ${usage.colorLiteralCount}곳 있습니다. 구현할 때는 같은 쓰임새의 토큰으로 바꾸세요.`, '');
  }

  // 4. States
  lines.push('## 4. 상태', '');
  if (screen.acts.length === 0) {
    lines.push('정의된 상태(act)가 없습니다.', '');
  } else {
    for (const act of screen.acts) {
      lines.push(`- **\`${act.id}\` ${act.label}**: ${act.description || '-'}${act.fixtureVariant ? ` (데이터: \`${act.fixtureVariant}\`)` : ''}`);
      for (const p of act.nodePatches ?? []) {
        const changes = [
          ...Object.entries(p.props ?? {}).map(([k, v]) => `${k}=${String(v)}`),
          ...Object.entries(p.styleTokens ?? {}).map(([k, v]) => `${k}=${v}`),
        ];
        lines.push(`  - \`${p.nodeId}\`: ${changes.join(', ') || '-'}`);
      }
      for (const r of act.recipes ?? []) lines.push(`  - 연출 \`${r.recipeId}\` → \`${r.targetNodeId}\`${r.offsetMs ? ` (+${r.offsetMs}ms)` : ''}`);
    }
    lines.push('');
  }

  lines.push(...renderComponentStateGuide(registry, ds, screen.id));

  // 5. Behavior
  renderBehaviorSection(screen, nodes, lines);

  // 6. Overflow
  lines.push('## 6. 글자 넘침', '');
  const textNodes = nodes.filter(isTextBearingNode);
  if (textNodes.length === 0) {
    lines.push(usage.mode === 'nodes' ? '글자를 표시하는 노드가 없습니다.' : '자유 목업의 글자 요소는 목업 원문에서 넘침 처리를 확인하세요.', '');
  } else {
    lines.push('| 노드 | 데이터 | 정책 |', '|---|---|---|');
    for (const n of textNodes) {
      const policy = n.overflowPolicy ? (n.overflowPolicy === 'autoShrink' ? 'autoShrink (디자인 의도인지 확인)' : n.overflowPolicy) : '**없음**';
      lines.push(`| \`${n.id}\` | ${n.bindDataKey ? `\`${n.bindDataKey}\`` : '-'} | ${policy} |`);
    }
    lines.push(
      '',
      '- 글자를 담는 상자는 고정 높이를 두지 않습니다(최소 높이 + 내용만큼 확장). 목록은 제한된 영역 안의 스크롤에 둡니다.',
      '- 말줄임은 목업에 원래 있는 곳만 씁니다. 잘림을 숨기려고 말줄임·자동 축소·음수 간격을 새로 넣지 않습니다.',
      ''
    );
  }
  lines.push('### 최악의 견본 데이터', '', '부품을 만들 때 아래 데이터로 최소 폭을 먼저 확인하세요.', '');
  for (const variant of ['longText', 'maxOverflow'] as const) {
    const data = resolveScreenState(registry, screen.id, undefined, variant).boundData;
    lines.push(`- **${variant}**: \`${truncate(JSON.stringify(data), 400)}\``);
  }
  lines.push('');

  // 7. Choreography
  lines.push(...renderChoreographySection(registry, ds, collectScreenRecipeIds(registry, screen, flow)));

  // 8 & 9. Engine notes and acceptance
  lines.push(
    '## 8. 엔진에서 달라지기 쉬운 지점',
    '',
    '배치·글자·그림자·움직임·포커스 차이는 [가이드 개요](../README.md#엔진에서-달라지기-쉬운-지점)를 따릅니다.',
    ''
  );
  lines.push('## 9. 검수', '', '정지 화면 비교가 아니라 직접 조작해서 확인합니다. 판정 기준은 [가이드 개요](../README.md#검수-판정표)에 있습니다.', '');
  const checklist: string[] = [];
  for (const r of screen.behavior?.rules ?? []) {
    checklist.push(`\`${r.target}\`: ${r.input}${r.condition ? ` (${r.condition})` : ''} → ${r.result}`);
  }
  for (const n of textNodes) checklist.push(`\`${n.id}\`: longText·maxOverflow 데이터에서 잘림·겹침 없음`);
  checklist.push('모든 포커스 대상에 focused 모양이 보이고, 방향 입력으로 막힘·튐 없이 이동');
  checklist.push('모달·취소 뒤 포커스가 4대 확인 ④의 기준대로 돌아옴');
  lines.push(...checklist.map((c) => `- [ ] ${c}`), '');

  return lines.join('\n');
}

function renderGuideReadme(
  registry: GdtRegistry,
  spec: ProjectCompositionSpec,
  ds: ResolvedDesignSystem,
  flow: ScreenFlowGraph,
  maturityMarkdown: string,
  hasAssetGuide: boolean
): string {
  const lines: string[] = [
    `# ${spec.projectName} — 구현 가이드`,
    '',
    '이 가이드는 목업을 다른 사람이나 다른 엔진에서 다시 만들 때 필요한 정보를 모은 것입니다. 엔진 코드는 들어 있지 않습니다.',
    '`exports/`의 파일은 토큰 값을 옮겨 적기 쉽게 만든 **참고 파일**이며, 엔진 연동 코드(어댑터)가 아닙니다.',
    '',
    `- **기준 화면 크기**: ${ds.ergonomics.refResolution.width}×${ds.ergonomics.refResolution.height} 논리 단위 (\`${ds.ergonomics.id}\`, 최소 글자 ${ds.ergonomics.minFontPx}, 최소 터치·클릭 ${ds.ergonomics.minHitTargetPx})`,
    `- **시작 화면**: ${flow.entryScreenId ? `\`${flow.entryScreenId}\`` : '-'}`,
    '',
    '## 화면',
    '',
  ];
  if (flow.screens.length === 0) {
    lines.push('목업이 준비된 화면이 없습니다. 스튜디오나 `gdt add-screen`으로 화면을 만든 뒤 다시 생성하세요.', '');
  } else {
    lines.push('| 화면 | 층 | 행동 계약 |', '|---|---|---|');
    for (const id of flow.screens) {
      const s = registry.screens[id]!;
      lines.push(`| [${s.name}](screens/${id}.md) \`${id}\` | \`${s.layer}\` | ${s.behavior ? `${s.behavior.rules?.length ?? 0}줄` : '⚠ 없음'} |`);
    }
    lines.push('');
    if (flow.edges.length > 0) {
      lines.push('### 화면 흐름', '');
      for (const e of flow.edges) lines.push(`- \`${e.fromScreenId}\` —"${e.triggerLabel}"→ \`${e.toScreenId}\` (전환 \`${e.transitionRecipeId}\`)`);
      lines.push('');
    }
  }

  lines.push(maturityMarkdown.replace(/^# /, '## ').replace(/\n## /g, '\n### '), '');

  lines.push('## 엔진에서 달라지기 쉬운 지점', '', '값을 모두 옮겨도 엔진이 그 값을 계산하는 방식이 달라 결과가 달라지는 곳입니다.', '');
  lines.push('| 영역 | 왜 달라지나 | 이렇게 다룬다 |', '|---|---|---|');
  for (const n of ENGINE_DIVERGENCE_NOTES) lines.push(`| ${n.area} | ${n.why} | ${n.guidance} |`);
  lines.push('');

  lines.push('## 검수 판정표', '');
  for (const c of ACCEPTANCE_CRITERIA) {
    lines.push(`- **${c.label}** (${c.verdict === 'allowed' ? '허용' : '불합격'}, \`${c.defectClass}\`): ${c.examples.join(' · ')}`);
  }
  lines.push('');

  lines.push('## 구현 진행 방식 권장', '');
  lines.push(...IMPLEMENTATION_PROCESS.map((p, i) => `${i + 1}. ${p}`), '');

  lines.push('## 함께 쓰는 파일', '');
  lines.push(
    '- `behavior.json`: 화면별 행동 계약과 컨트롤 기본 동작(기계가 읽는 형태)',
    ...(hasAssetGuide ? ['- `assets.md`: 화면별로 쓰는 이미지·영상·소리·폰트와 라이선스'] : []),
    '- `../tokens.resolved.json`: 모든 토큰의 최종 값',
    '- `../flow-graph.json`: 화면 흐름과 펼친 노드 트리',
    '- `../recipes.bundle.json`: 연출 레시피, 이 테마로 계산한 시간(`resolvedTiming`), 사운드 이벤트',
    '- `../exports/`: 토큰 값 참고 파일(CSS·C++·GDScript·USS)',
    ''
  );
  return lines.join('\n');
}

/** Builds the guide files (`guide/README.md`, `guide/screens/<id>.md`, `guide/behavior.json`, and `guide/assets.md` when screens use assets). */
export function generateImplementationGuide(
  registry: GdtRegistry,
  spec: ProjectCompositionSpec,
  assets?: GuideAssets
): Record<string, string> {
  const ds = composeDesignSystem(registry, spec);
  const flow = buildScreenFlowGraph(registry, spec.selectedScreens);
  const maturity = auditTokenMaturity(registry, spec);
  const files: Record<string, string> = {};

  const behaviorJson: Record<string, unknown> = {};
  for (const id of flow.screens) {
    const screen = registry.screens[id]!;
    files[screenGuidePath(id)] = renderScreenGuide(registry, ds, screen, flow) + '\n';
    const nodes = collectNodes(resolveScreenState(registry, id).root);
    behaviorJson[id] = {
      behavior: screen.behavior ?? null,
      controls: collectControls(screen, nodes).map((row) => ({
        target: row.target,
        control: row.control,
        declared: Boolean(row.spec),
        valueCommit: row.spec?.valueCommit ?? DEFAULT_CONTROL_BEHAVIORS[row.control].valueCommit,
        implicitBehaviors: DEFAULT_CONTROL_BEHAVIORS[row.control].implicitBehaviors,
        ...(row.spec ?? {}),
      })),
      focusables: nodes
        .filter((n) => n.interaction?.focusable)
        .map((n) => ({ id: n.id, kind: n.kind, focusOrder: n.interaction?.focusOrder ?? null, nav: n.interaction?.nav ?? null })),
    };
  }

  const assetGuide = assets
    ? generateAssetGuide(flow.screens.map((id) => registry.screens[id]!), assets.manifest, assets)
    : null;
  if (assetGuide) files[`${GUIDE_DIR}/assets.md`] = assetGuide + '\n';

  files[`${GUIDE_DIR}/README.md`] =
    renderGuideReadme(registry, spec, ds, flow, formatMaturityReport(maturity), assetGuide !== null) + '\n';
  files[`${GUIDE_DIR}/behavior.json`] =
    JSON.stringify({ projectName: spec.projectName, maturityGrade: maturity.grade, screens: behaviorJson }, null, 2) + '\n';
  return files;
}
