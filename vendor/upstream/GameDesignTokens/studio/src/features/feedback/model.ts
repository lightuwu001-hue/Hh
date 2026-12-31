import {
  addFeedbackItem,
  captureSnapshotForPaths,
  computeBeforeAfterDiff,
  formatFeedbackForAgent,
  setFeedbackStatus,
  submitAgentFeedbackReview,
  type ResolvedDesignSystem,
} from '@gdt/core';
import type {
  FeedbackDocument,
  FeedbackItem,
  FeedbackSnapshot,
  FeedbackStatus,
  GdtRegistry,
} from '@gdt/schema';

/** Reserved screen ID for memos on the component lab. The lab section is stored as the act. */
export const LAB_SCREEN_ID = 'component-lab';
export const LAB_SCREEN_NAME = '컴포넌트 랩';

export function isLabItem(item: FeedbackItem): boolean {
  return item.screenId === LAB_SCREEN_ID;
}

// ── Pictures ──

export function getPicturePath(snapshot: FeedbackSnapshot | undefined): string | undefined {
  return snapshot?.picturePath;
}

/** Returns false when the item or its snapshot no longer exists */
export function setPicturePath(
  doc: FeedbackDocument,
  itemId: string,
  phase: 'before' | 'after',
  path: string
): boolean {
  const item = doc.items.find((x) => x.id === itemId);
  const snapshot = phase === 'before' ? item?.beforeSnapshot : item?.afterSnapshot;
  if (!snapshot) return false;
  snapshot.picturePath = path;
  return true;
}

// ── AI round trip ──

/** Identifies the exact version of a memo that was sent, so later edits are not marked as handled */
export interface SentItemRef {
  id: string;
  updatedAt: string;
  comment: string;
}

export function buildAgentFeedback(doc: FeedbackDocument, screenId: string) {
  const items = doc.items.filter((x) => x.screenId === screenId && x.status === 'open');
  const sent: SentItemRef[] = items.map(({ id, updatedAt, comment }) => ({ id, updatedAt, comment }));
  const payload = items.map((it) => ({
    id: it.id,
    comment: it.comment,
    actId: it.actId,
    actLabel: it.actLabel,
    x: it.spatial.x,
    y: it.spatial.y,
    width: it.spatial.width,
    height: it.spatial.height,
    hitNodeIds: it.spatial.hitNodeIds,
    componentKind: it.spatial.primaryNodeKind,
    componentLabel: it.spatial.primaryNodePath,
    cssSelector: it.spatial.cssSelector,
    elementTag: it.spatial.elementTag,
    computedStyleHint: it.spatial.computedStyleHint,
    boundTokenPaths: it.boundTokenPaths,
    picturePath: getPicturePath(it.beforeSnapshot),
    /** Only present on a reopened memo: what the last attempt looked like */
    previousAttemptPicturePath: getPicturePath(it.afterSnapshot),
    temporal: it.temporal
      ? {
          recipeId: it.temporal.recipeId,
          timeMs: Math.round(it.temporal.frozenAtMs),
          phase: it.temporal.phase,
        }
      : undefined,
  }));
  return { sent, payload };
}

/**
 * Moves the memos that were sent to 'needs_review'. A memo that was edited, deleted or handled in
 * another way while the AI was working is left alone. Attaching a picture is not an edit.
 */
export function markSentForReview(
  doc: FeedbackDocument,
  sent: readonly SentItemRef[],
  ds: ResolvedDesignSystem,
  summary: string,
  modifiedPaths: string[] = []
): FeedbackItem[] {
  const moved: FeedbackItem[] = [];
  for (const ref of sent) {
    const item = doc.items.find((x) => x.id === ref.id);
    if (!item || item.status !== 'open') continue;
    if (item.updatedAt !== ref.updatedAt || item.comment !== ref.comment) continue;
    moved.push(submitAgentFeedbackReview(doc, ref.id, ds, summary, modifiedPaths));
  }
  return moved;
}

// Only the user resolves a memo, by approving an AI result or by closing a memo they handled themselves

export function approveReview(doc: FeedbackDocument, itemId: string): FeedbackItem | null {
  return resolveByUser(doc, itemId, 'needs_review', '');
}

export function closeOwnItem(doc: FeedbackDocument, itemId: string): FeedbackItem | null {
  return resolveByUser(doc, itemId, 'open', '사용자가 직접 해결했습니다.');
}

function resolveByUser(
  doc: FeedbackDocument,
  itemId: string,
  from: FeedbackStatus,
  defaultSummary: string
): FeedbackItem | null {
  const item = doc.items.find((x) => x.id === itemId);
  if (item?.status !== from) return null;
  setFeedbackStatus(doc, itemId, 'resolved');
  item.resolution = {
    resolvedBy: 'human',
    resolvedAt: item.updatedAt,
    summary: item.resolution?.summary ?? defaultSummary,
    modifiedPaths: item.resolution?.modifiedPaths ?? [],
  };
  return item;
}

export function reopenItem(doc: FeedbackDocument, itemId: string, note: string): FeedbackItem | null {
  const item = doc.items.find((x) => x.id === itemId);
  if (!item || item.status === 'open') return null;
  setFeedbackStatus(doc, itemId, 'open', note.trim() || undefined);
  delete item.resolution;
  return item;
}

// ── Component lab memos ──

export interface LabMemoTarget {
  groupId: string;
  groupLabel: string;
  elementLabel: string;
  cssSelector: string;
  elementTag: string;
}

export function addLabFeedback(
  doc: FeedbackDocument,
  registry: GdtRegistry,
  ds: ResolvedDesignSystem,
  target: LabMemoTarget,
  comment: string,
  tokenPaths: readonly string[] = []
): FeedbackItem {
  const item = addFeedbackItem(doc, registry, ds, {
    scope: 'node',
    screenId: LAB_SCREEN_ID,
    actId: target.groupId,
    comment,
    spatial: {
      // The lab scrolls and has no fixed stage, so the selector is the position
      kind: 'point',
      x: 0,
      y: 0,
      hitNodeIds: [],
      primaryNodeKind: 'LabComponent',
      primaryNodePath: [target.groupLabel, target.elementLabel].filter(Boolean).join(' › '),
      cssSelector: target.cssSelector,
      elementTag: target.elementTag,
    },
  });
  item.screenName = LAB_SCREEN_NAME;
  item.actLabel = target.groupLabel;
  item.boundTokenPaths = tokenPaths.filter((p) => Boolean(ds.tokens[p]));
  item.beforeSnapshot = captureSnapshotForPaths(ds, item.boundTokenPaths);
  return item;
}

// ── List ──

export function countByStatus(doc: FeedbackDocument): Record<FeedbackStatus, number> {
  const counts: Record<FeedbackStatus, number> = { open: 0, needs_review: 0, resolved: 0 };
  for (const item of doc.items) counts[item.status]++;
  return counts;
}

export interface FeedbackGroup {
  screenId: string;
  screenName: string;
  items: FeedbackItem[];
}

export function groupByScreen(doc: FeedbackDocument, status: FeedbackStatus): FeedbackGroup[] {
  const groups = new Map<string, FeedbackGroup>();
  for (const item of doc.items) {
    if (item.status !== status) continue;
    const group = groups.get(item.screenId);
    if (group) group.items.push(item);
    else groups.set(item.screenId, { screenId: item.screenId, screenName: item.screenName, items: [item] });
  }
  for (const group of groups.values()) {
    group.items.sort((a, b) => a.no - b.no);
  }
  return [...groups.values()];
}

export function describeTarget(item: FeedbackItem): string {
  return item.spatial.primaryNodePath || (item.spatial.kind === 'box' ? '지정 영역' : '화면 전체');
}

export function formatListAsText(doc: FeedbackDocument, status: FeedbackStatus): string {
  const groups = groupByScreen(doc, status);
  if (status === 'open') {
    return `${formatFeedbackForAgent(doc, 'open').trimEnd()}\n`;
  }
  const lines = [`# UI 피드백 · ${status === 'resolved' ? '해결됨' : '확인 필요'}`];
  for (const group of groups) {
    lines.push('', `## ${group.screenName}`);
    for (const it of group.items) {
      lines.push(`- #${it.no} ${it.actLabel} · ${describeTarget(it)}: ${it.comment.replace(/\s*\n\s*/g, ' / ')}`);
    }
  }
  return `${lines.join('\n')}\n`;
}

export type JumpTarget =
  | { kind: 'lab'; groupId: string }
  | { kind: 'screen'; screenId: string; actId?: string; actMissing: boolean }
  | { kind: 'missing' };

export function resolveJumpTarget(
  item: FeedbackItem,
  registry: GdtRegistry,
  plannedScreenIds: readonly string[]
): JumpTarget {
  if (isLabItem(item)) return { kind: 'lab', groupId: item.actId };
  if (!plannedScreenIds.includes(item.screenId)) return { kind: 'missing' };
  const acts = registry.screens[item.screenId]?.acts ?? [];
  const act = acts.find((a) => a.id === item.actId);
  return {
    kind: 'screen',
    screenId: item.screenId,
    actId: act?.id ?? acts[0]?.id,
    actMissing: !act && acts.length > 0,
  };
}

// ── Review ──

export interface TokenChangeRow {
  path: string;
  before: string;
  after: string;
}

function describeValue(value: unknown): string {
  if (value === undefined) return '없음';
  if (value && typeof value === 'object' && 'hex' in value) return String(value.hex);
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text.length > 120 ? `${text.slice(0, 117)}...` : text;
}

/** Token changes between the two snapshots. Paths only recorded in one of them are not changes. */
export function listTokenChanges(item: FeedbackItem): TokenChangeRow[] {
  const before = item.beforeSnapshot.relevantTokenValues;
  return (computeBeforeAfterDiff(item)?.tokenChanges ?? [])
    .filter((c) => c.path in before)
    .map((c) => ({ path: c.path, before: describeValue(c.before), after: describeValue(c.after) }));
}
