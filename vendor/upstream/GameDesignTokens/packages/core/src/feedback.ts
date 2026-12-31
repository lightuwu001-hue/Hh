/**
 * @gdt/core — Spatiotemporal Feedback Engine (v3)
 * Handles Pin / Region Box / Timeline Span [t0..t1] feedback creation, automatic bound-token tracing,
 * Open -> Needs-Review -> Resolved lifecycle, Before/After diffs, and Agent Markdown formatting.
 */

import type {
  FeedbackDefectClass,
  FeedbackDocument,
  FeedbackItem,
  FeedbackPriority,
  FeedbackProposedDelta,
  FeedbackScope,
  FeedbackSnapshot,
  FeedbackSpatialTarget,
  FeedbackStatus,
  FeedbackTemporalTarget,
  GdtRegistry,
  ScreenNode,
} from '@gdt/schema';
import type { ResolvedDesignSystem } from './composer.js';
import { ACCEPTANCE_CRITERIA } from './guide-knowledge.js';
import { resolveScreenState } from './scaffolder.js';

export interface CreateFeedbackInput {
  priority?: FeedbackPriority;
  scope?: FeedbackScope;
  defectClass?: FeedbackDefectClass;
  screenId: string;
  actId: string;
  fixtureVariant?: FeedbackItem['fixtureVariant'];
  spatial: FeedbackSpatialTarget;
  temporal?: FeedbackTemporalTarget;
  comment: string;
  proposedDelta?: FeedbackProposedDelta;
  cropDataUrl?: string;
}

export interface FeedbackBeforeAfterDiff {
  itemId: string;
  macroChanges: Array<{ key: string; before: number; after: number }>;
  tokenChanges: Array<{ path: string; before: unknown; after: unknown }>;
}

function findNodesByIds(root: ScreenNode, targetIds: Set<string>, found: ScreenNode[] = []): ScreenNode[] {
  if (targetIds.has(root.id)) found.push(root);
  root.children?.forEach((c) => findNodesByIds(c, targetIds, found));
  return found;
}

/** Automatically traces every token bound to the targeted widget(s) AND active timeline recipe/track */
export function traceBoundTokens(
  registry: GdtRegistry,
  ds: ResolvedDesignSystem,
  screenId: string,
  spatial: FeedbackSpatialTarget,
  temporal?: FeedbackTemporalTarget
): string[] {
  const tokenPaths = new Set<string>();
  const screen = registry.screens[screenId];

  if (screen && spatial.hitNodeIds.length > 0) {
    const expandedRoot = resolveScreenState(registry, screenId).root;
    const nodes = findNodesByIds(expandedRoot, new Set(spatial.hitNodeIds));
    for (const n of nodes) {
      for (const ref of Object.values(n.styleTokens ?? {})) {
        if (typeof ref === 'string' && ref.startsWith('{') && ref.endsWith('}')) {
          tokenPaths.add(ref.slice(1, -1));
        }
      }
      if (n.layout?.gapToken) tokenPaths.add(n.layout.gapToken.slice(1, -1));
      if (n.layout?.paddingToken) tokenPaths.add(n.layout.paddingToken.slice(1, -1));
    }
  }

  if (temporal?.recipeId) {
    const rec = registry.recipes[temporal.recipeId];
    if (rec) {
      if (rec.staggerToken) tokenPaths.add(rec.staggerToken.slice(1, -1));
      for (const trk of rec.tracks) {
        if (temporal.selectedTrackId && trk.id !== temporal.selectedTrackId) continue;
        if (trk.durationToken) tokenPaths.add(trk.durationToken.slice(1, -1));
        if (trk.kind === 'pose' && trk.clipToken) tokenPaths.add(trk.clipToken.slice(1, -1));
        if (trk.kind === 'pose' && trk.easingToken) tokenPaths.add(trk.easingToken.slice(1, -1));
        if (trk.kind === 'surfaceFx') tokenPaths.add(trk.colorToken.slice(1, -1));
        if (trk.kind === 'particle') {
          tokenPaths.add(trk.colorToken.slice(1, -1));
          if (trk.secondaryColorToken) tokenPaths.add(trk.secondaryColorToken.slice(1, -1));
        }
        if (trk.kind === 'flight') tokenPaths.add(trk.colorToken.slice(1, -1));
        if (trk.kind === 'value') tokenPaths.add(trk.accentColorToken.slice(1, -1));
        if (trk.kind === 'trauma') tokenPaths.add(trk.traumaToken.slice(1, -1));
      }
    }
  }

  return [...tokenPaths].filter((p) => Boolean(ds.tokens[p]));
}

export function captureSnapshotForPaths(
  ds: ResolvedDesignSystem,
  paths: string[],
  cropDataUrl?: string
): FeedbackSnapshot {
  const relevantTokenValues: Record<string, unknown> = {};
  for (const p of paths) {
    if (ds.compiledColors[p]) {
      relevantTokenValues[p] = {
        oklch: ds.compiledColors[p].oklch,
        hex: ds.compiledColors[p].hex,
      };
    } else if (ds.tokens[p]) {
      relevantTokenValues[p] = structuredClone(ds.tokens[p].resolvedValue);
    }
  }
  return {
    capturedAt: new Date().toISOString(),
    vibeMacros: { ...ds.spec.vibeMacros },
    relevantTokenValues,
    cropDataUrl,
  };
}

export function createEmptyFeedbackDoc(projectName = 'MyGameUI'): FeedbackDocument {
  return {
    version: '1.0',
    projectName,
    items: [],
  };
}

export function addFeedbackItem(
  doc: FeedbackDocument,
  registry: GdtRegistry,
  ds: ResolvedDesignSystem,
  input: CreateFeedbackInput
): FeedbackItem {
  const nextNo = doc.items.reduce((max, x) => Math.max(max, x.no), 0) + 1;
  const screen = registry.screens[input.screenId];
  const act = screen?.acts.find((a) => a.id === input.actId) ?? screen?.acts[0];
  const boundTokenPaths = traceBoundTokens(
    registry,
    ds,
    input.screenId,
    input.spatial,
    input.temporal
  );
  const now = new Date().toISOString();

  const item: FeedbackItem = {
    id: `fb_${String(nextNo).padStart(3, '0')}_${Date.now().toString(36).slice(-4)}`,
    no: nextNo,
    status: 'open',
    priority: input.priority ?? 'must',
    scope:
      input.scope ??
      (input.temporal?.rangeStartMs !== undefined
        ? 'timeline_span'
        : input.spatial.kind === 'box'
          ? 'region'
          : 'node'),
    ...(input.defectClass ? { defectClass: input.defectClass } : {}),
    screenId: input.screenId,
    screenName:
      screen?.name ??
      ds.spec.plannedScreens?.find((p) => p.id === input.screenId)?.name ??
      input.screenId,
    actId: input.actId,
    actLabel: act?.label ?? input.actId,
    fixtureVariant: input.fixtureVariant ?? 'standard',
    spatial: structuredClone(input.spatial),
    temporal: input.temporal ? structuredClone(input.temporal) : undefined,
    boundTokenPaths,
    comment: input.comment.trim(),
    proposedDelta: input.proposedDelta ? structuredClone(input.proposedDelta) : undefined,
    beforeSnapshot: captureSnapshotForPaths(ds, boundTokenPaths, input.cropDataUrl),
    createdAt: now,
    updatedAt: now,
  };

  doc.items.push(item);
  return item;
}

/** Transitions an item to 'needs_review' (recommended for AI Agents so human can verify Before/After!) */
export function submitAgentFeedbackReview(
  doc: FeedbackDocument,
  itemId: string,
  updatedDs: ResolvedDesignSystem,
  summary: string,
  modifiedPaths: string[] = []
): FeedbackItem {
  const item = doc.items.find((x) => x.id === itemId);
  if (!item) throw new Error(`Feedback item '${itemId}' not found`);

  const trackedPaths = [...new Set([...item.boundTokenPaths, ...modifiedPaths])];
  item.status = 'needs_review';
  item.afterSnapshot = captureSnapshotForPaths(updatedDs, trackedPaths);
  item.resolution = {
    resolvedBy: 'agent',
    resolvedAt: new Date().toISOString(),
    summary,
    modifiedPaths,
  };
  item.updatedAt = new Date().toISOString();
  return item;
}

export function setFeedbackStatus(
  doc: FeedbackDocument,
  itemId: string,
  status: FeedbackStatus,
  note?: string
): FeedbackItem {
  const item = doc.items.find((x) => x.id === itemId);
  if (!item) throw new Error(`Feedback item '${itemId}' not found`);
  item.status = status;
  if (note) {
    item.comment = status === 'open' ? `${item.comment}\n[재요청] ${note}` : item.comment;
  }
  item.updatedAt = new Date().toISOString();
  return item;
}

export function updateFeedbackComment(
  doc: FeedbackDocument,
  itemId: string,
  nextComment: string
): FeedbackItem | null {
  const item = doc.items.find((x) => x.id === itemId);
  const trimmed = nextComment.trim();
  if (!item || !trimmed) return null;
  item.comment = trimmed;
  item.updatedAt = new Date().toISOString();
  return item;
}

export function removeFeedbackItem(doc: FeedbackDocument, itemId: string): boolean {
  const idx = doc.items.findIndex((x) => x.id === itemId);
  if (idx === -1) return false;
  doc.items.splice(idx, 1);
  return true;
}

export function computeBeforeAfterDiff(item: FeedbackItem): FeedbackBeforeAfterDiff | null {
  if (!item.afterSnapshot) return null;
  const macroChanges: Array<{ key: string; before: number; after: number }> = [];
  for (const key of Object.keys(item.beforeSnapshot.vibeMacros) as Array<
    keyof typeof item.beforeSnapshot.vibeMacros
  >) {
    const b = item.beforeSnapshot.vibeMacros[key];
    const a = item.afterSnapshot.vibeMacros[key];
    if (Math.abs(a - b) > 1e-4) {
      macroChanges.push({ key, before: b, after: a });
    }
  }

  const allPaths = new Set([
    ...Object.keys(item.beforeSnapshot.relevantTokenValues),
    ...Object.keys(item.afterSnapshot.relevantTokenValues),
  ]);
  const tokenChanges: Array<{ path: string; before: unknown; after: unknown }> = [];
  for (const p of allPaths) {
    const b = item.beforeSnapshot.relevantTokenValues[p];
    const a = item.afterSnapshot.relevantTokenValues[p];
    if (JSON.stringify(b) !== JSON.stringify(a)) {
      tokenChanges.push({ path: p, before: b, after: a });
    }
  }

  return { itemId: item.id, macroChanges, tokenChanges };
}

/** Formats open feedback items into an unambiguous, token-traced Markdown prompt for AI coding agents */
export function formatFeedbackForAgent(doc: FeedbackDocument, statusFilter: FeedbackStatus = 'open'): string {
  const list = doc.items.filter((x) => x.status === statusFilter);
  if (list.length === 0) {
    return `# UI / 연출 피드백 (${statusFilter}: 0건)\n현재 대기 중인 피드백 항목이 없습니다.`;
  }

  const lines: string[] = [
    `# UI / 연출 피드백 작업 지시서 (${list.length}건)`,
    `> 수정 시 원시 색상/픽셀/시간 하드코딩을 절대 사용하지 말고 연결된 토큰 또는 레시피를 수정한 뒤, 항목 상태를 \`needs_review\`(확인 필요)로 전환하세요. 해결 처리는 사용자가 확인한 뒤 직접 합니다.`,
    '',
  ];

  for (const it of list) {
    const prio = it.priority === 'must' ? '필수' : '권장';
    lines.push(`## #${it.no} [${prio}] (${it.id}) — ${it.screenName} · 상태 \`${it.actLabel}\``);
    lines.push(`- **범위**: \`${it.scope}\` | **Fixture**: \`${it.fixtureVariant}\``);
    if (it.defectClass) {
      const criterion = ACCEPTANCE_CRITERIA.find((c) => c.defectClass === it.defectClass);
      lines.push(
        it.defectClass === 'tolerance'
          ? `- **결함 분류**: 허용 차이 — 판정표상 고칠 대상이 아닙니다. 수정 시간을 쓰지 말고 사용자에게 확인만 받으세요.`
          : `- **결함 분류**: ${criterion?.label ?? it.defectClass} (불합격 — 반드시 수정)`
      );
    }
    if (it.spatial.kind === 'box') {
      lines.push(
        `- **선택 영역**: (${it.spatial.x}, ${it.spatial.y}) ${it.spatial.width}×${it.spatial.height}px · 대상: \`${it.spatial.primaryNodePath || it.spatial.hitNodeIds.join(', ') || '지정 영역'}\``
      );
    } else {
      lines.push(
        `- **대상 위젯**: \`${it.spatial.primaryNodePath || it.spatial.hitNodeIds.join(', ') || '(배경/전역)'}\` (x:${it.spatial.x}, y:${it.spatial.y})`
      );
    }
    if (it.spatial.cssSelector) {
      lines.push(`- **정밀 요소 선택자**: \`${it.spatial.cssSelector}\`${it.spatial.elementTag ? ` (<${it.spatial.elementTag}>)` : ''}`);
    }
    if (it.spatial.computedStyleHint) {
      lines.push(`- **현재 스타일 스냅샷**: ${it.spatial.computedStyleHint}`);
    }
    if (it.temporal) {
      const span =
        it.temporal.rangeStartMs !== undefined && it.temporal.rangeEndMs !== undefined
          ? `${it.temporal.rangeStartMs}ms ~ ${it.temporal.rangeEndMs}ms 구간`
          : `${it.temporal.frozenAtMs}ms 시점`;
      lines.push(
        `- **타임라인 문맥**: 레시피 \`${it.temporal.recipeId ?? 'none'}\` · **${span}** (단계: \`${it.temporal.phase ?? '-'}\`, 대상 트랙: \`${it.temporal.selectedTrackId ?? '전체'}\`)`
      );
    }
    if (it.boundTokenPaths.length > 0) {
      lines.push(`- **연결된 토큰 경로**: ${it.boundTokenPaths.map((p) => `\`${p}\``).join(', ')}`);
    }
    if (it.proposedDelta) {
      lines.push(`- **사용자 슬라이더 제안 델타**: \`${JSON.stringify(it.proposedDelta)}\``);
    }
    if (it.beforeSnapshot.picturePath) {
      lines.push(`- **메모 당시 그림**: \`${it.beforeSnapshot.picturePath}\``);
    }
    lines.push(`- **요청 내용**: ${it.comment}`);
    lines.push('');
  }

  return lines.join('\n');
}
