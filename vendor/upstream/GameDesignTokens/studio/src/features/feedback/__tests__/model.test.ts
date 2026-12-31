import {
  addFeedbackItem,
  composeDesignSystem,
  createTasteComposition,
  createEmptyFeedbackDoc,
  DEFAULT_REGISTRY,
  updateFeedbackComment,
} from '@gdt/core';
import type { FeedbackDocument, ScreenSpec } from '@gdt/schema';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  addLabFeedback,
  approveReview,
  buildAgentFeedback,
  closeOwnItem,
  countByStatus,
  formatListAsText,
  getPicturePath,
  groupByScreen,
  LAB_SCREEN_ID,
  listTokenChanges,
  markSentForReview,
  reopenItem,
  resolveJumpTarget,
  setPicturePath,
} from '../model.js';

const ds = composeDesignSystem(DEFAULT_REGISTRY, createTasteComposition('Test'));
const screen: ScreenSpec = {
  id: 'inventory',
  name: '인벤토리',
  category: 'custom',
  description: '',
  defaultBackdrop: 'dark-dungeon',
  layer: 'menu',
  root: { id: 'root', kind: 'SafeZone', children: [] },
  acts: [
    { id: 'default', label: '기본 상태', description: '' },
    { id: 'confirm', label: '확인 창', description: '' },
  ],
  fixtures: { standard: {}, empty: {}, maxOverflow: {}, longText: {}, cjk: {} },
};
const registry = { ...DEFAULT_REGISTRY, screens: { ...DEFAULT_REGISTRY.screens, [screen.id]: screen } };
let doc: FeedbackDocument;

function add(comment: string, screenId = screen.id) {
  return addFeedbackItem(doc, registry, ds, {
    screenId,
    actId: 'confirm',
    spatial: { kind: 'box', x: 960, y: 540, width: 100, height: 50, hitNodeIds: ['confirm'] },
    comment,
  });
}

beforeEach(() => {
  doc = createEmptyFeedbackDoc('Test');
});

describe('AI round trip', () => {
  it('sends only the open memos of the screen, with act and picture', () => {
    const a = add('a');
    setPicturePath(doc, a.id, 'before', 'ui-feedback-pictures/a-before.png');
    add('other', 'another-screen');
    const waiting = add('waiting');
    waiting.status = 'needs_review';
    const { payload, sent } = buildAgentFeedback(doc, screen.id);
    expect(sent.map((s) => s.id)).toEqual([a.id]);
    expect(payload).toHaveLength(1);
    expect(payload[0]).toMatchObject({
      actId: 'confirm',
      actLabel: '확인 창',
      picturePath: 'ui-feedback-pictures/a-before.png',
    });
  });

  it('moves sent memos to needs_review and leaves memos that changed meanwhile', () => {
    const a = add('a');
    const edited = add('edited');
    const deleted = add('deleted');
    const { sent } = buildAgentFeedback(doc, screen.id);
    updateFeedbackComment(doc, edited.id, 'edited later');
    doc.items = doc.items.filter((x) => x.id !== deleted.id);
    const late = add('late');
    // A picture that arrives during the run is not an edit
    setPicturePath(doc, a.id, 'before', 'ui-feedback-pictures/a-before.png');

    const moved = markSentForReview(doc, sent, ds, '버튼을 키웠습니다');
    expect(moved.map((x) => x.id)).toEqual([a.id]);
    expect(a.status).toBe('needs_review');
    expect(a.afterSnapshot).toBeDefined();
    expect(edited.status).toBe('open');
    expect(late.status).toBe('open');
    expect(buildAgentFeedback(doc, screen.id).sent.map((s) => s.id)).toEqual([edited.id, late.id]);
  });

  it('resolves only through approval, and reopens with a note', () => {
    const a = add('a');
    expect(approveReview(doc, a.id)).toBeNull();
    markSentForReview(doc, buildAgentFeedback(doc, screen.id).sent, ds, '수정함');
    setPicturePath(doc, a.id, 'after', 'ui-feedback-pictures/a-after.png');

    expect(reopenItem(doc, a.id, ' 아직 작아요 ')?.status).toBe('open');
    expect(a.comment).toBe('a\n[재요청] 아직 작아요');
    expect(a.resolution).toBeUndefined();
    const again = buildAgentFeedback(doc, screen.id);
    expect(again.payload[0]!.previousAttemptPicturePath).toBe('ui-feedback-pictures/a-after.png');

    markSentForReview(doc, again.sent, ds, '다시 수정함');
    expect(getPicturePath(a.afterSnapshot)).toBeUndefined();
    expect(approveReview(doc, a.id)?.status).toBe('resolved');
    expect(a.resolution).toMatchObject({ resolvedBy: 'human', summary: '다시 수정함' });
  });
});

describe('component lab memos', () => {
  it('uses the reserved screen and records the section tokens', () => {
    const item = addLabFeedback(
      doc,
      registry,
      ds,
      { groupId: 'buttons', groupLabel: '버튼', elementLabel: '확인', cssSelector: '#lab-sec-buttons .g-btn', elementTag: 'button' },
      '더 크게',
      ['color.accent.primary', 'not.a.token']
    );
    expect(item).toMatchObject({
      screenId: LAB_SCREEN_ID,
      screenName: '컴포넌트 랩',
      actId: 'buttons',
      actLabel: '버튼',
      boundTokenPaths: ['color.accent.primary'],
    });
    expect(Object.keys(item.beforeSnapshot.relevantTokenValues)).toEqual(['color.accent.primary']);
    expect(resolveJumpTarget(item, registry, [])).toEqual({ kind: 'lab', groupId: 'buttons' });
    expect(DEFAULT_REGISTRY.screens[LAB_SCREEN_ID]).toBeUndefined();
  });
});

describe('list', () => {
  it('groups by screen in the order they were written and counts every status', () => {
    add('first');
    add('second');
    add('other', 'another-screen').status = 'resolved';
    expect(groupByScreen(doc, 'open').map((g) => g.items.map((x) => x.comment))).toEqual([['first', 'second']]);
    expect(countByStatus(doc)).toEqual({ open: 2, needs_review: 0, resolved: 1 });
  });

  it('copies the filtered memos as text', () => {
    const a = add('열린 메모');
    setPicturePath(doc, a.id, 'before', 'ui-feedback-pictures/a-before.png');
    add('끝난 메모').status = 'resolved';
    const open = formatListAsText(doc, 'open');
    expect(open).toContain('열린 메모');
    expect(open).toContain('ui-feedback-pictures/a-before.png');
    expect(open).not.toContain('끝난 메모');
    expect(formatListAsText(doc, 'resolved')).toContain('끝난 메모');
  });

  it('falls back to the first act and reports missing screens', () => {
    const item = add('a');
    item.actId = 'gone';
    expect(resolveJumpTarget(item, registry, [screen.id])).toEqual({
      kind: 'screen',
      screenId: screen.id,
      actId: screen.acts[0]!.id,
      actMissing: true,
    });
    expect(resolveJumpTarget(item, registry, [])).toEqual({ kind: 'missing' });
  });
});

describe('token changes', () => {
  it('lists changed values but not paths first seen after the fix', () => {
    const item = add('a');
    const snapshot = { capturedAt: '', vibeMacros: item.beforeSnapshot.vibeMacros };
    item.beforeSnapshot = { ...snapshot, relevantTokenValues: { 'color.a': { hex: '#111111' }, 'spacing.a': 4 } };
    item.afterSnapshot = {
      ...snapshot,
      relevantTokenValues: { 'color.a': { hex: '#222222' }, 'spacing.a': 4, 'spacing.new': 8 },
    };
    expect(listTokenChanges(item)).toEqual([{ path: 'color.a', before: '#111111', after: '#222222' }]);
  });
});

describe('closing a memo without the AI', () => {
  it('resolves an open memo as the user and leaves AI results to the review', () => {
    const own = add('직접 고침');
    const reviewed = add('AI가 고침');
    reviewed.status = 'needs_review';
    expect(closeOwnItem(doc, own.id)).toMatchObject({ status: 'resolved', resolution: { resolvedBy: 'human' } });
    expect(closeOwnItem(doc, reviewed.id)).toBeNull();
    expect(approveReview(doc, own.id)).toBeNull();
  });
});
