import {
  addFeedbackItem,
  composeDesignSystem,
  createTasteComposition,
  createEmptyFeedbackDoc,
  DEFAULT_REGISTRY,
} from '@gdt/core';
import { describe, expect, it } from 'vitest';
import { intersectRects, stageCropForTarget, stageCropToPage } from '../crop.js';
import { setPicturePath } from '../model.js';
import { createInitialFeedbackUiState } from '../state.js';
import { renderFeedbackLayerHtml } from '../view.js';

describe('picture area', () => {
  it('shows the whole stage when the memo has no box', () => {
    expect(stageCropForTarget({ x: 960, y: 540 })).toEqual({ x: 0, y: 0, width: 1600, height: 900 });
  });

  it('pads the target and keeps the area on the stage', () => {
    // 600x360 reference px is 500x300 on the stage
    expect(stageCropForTarget({ x: 960, y: 540, width: 600, height: 360 })).toEqual({
      x: 518,
      y: 268,
      width: 564,
      height: 364,
    });
    expect(stageCropForTarget({ x: 1910, y: 5, width: 20, height: 10 })).toEqual({
      x: 1280,
      y: 0,
      width: 320,
      height: 200,
    });
  });

  it('maps to a scaled stage and cuts at the window edge', () => {
    const stage = { x: 100, y: 50, width: 800, height: 450 };
    const crop = { x: 1200, y: 100, width: 400, height: 200 };
    expect(stageCropToPage(crop, stage, { width: 850, height: 600 })).toEqual({ x: 700, y: 100, width: 150, height: 100 });
    expect(stageCropToPage(crop, stage, { width: 600, height: 600 })).toBeNull();
    expect(intersectRects(stage, { x: 2000, y: 0, width: 10, height: 10 })).toBeNull();
  });
});

describe('panels', () => {
  const ds = composeDesignSystem(DEFAULT_REGISTRY, createTasteComposition('Test'));

  it('escapes memo text and says why a picture is missing', () => {
    const doc = createEmptyFeedbackDoc('Test');
    const item = addFeedbackItem(doc, DEFAULT_REGISTRY, ds, {
      screenId: '<img src=x>',
      actId: '"><script>',
      spatial: { kind: 'point', x: 0, y: 0, hitNodeIds: [], primaryNodePath: '<b>버튼</b>' },
      comment: '<script>alert(1)</script>',
    });
    item.status = 'needs_review';
    const ui = createInitialFeedbackUiState();
    ui.listOpen = true;
    ui.filter = 'needs_review';
    ui.reviewItemId = item.id;
    ui.reopenNote = '</textarea><i>';
    const html = renderFeedbackLayerHtml(doc, ui, false);
    for (const raw of ['<script>', '<img src=x>', '<b>버튼', '</textarea><i>']) expect(html).not.toContain(raw);
    expect(html).toContain('그림은 데스크톱 앱에서만 저장됩니다.');
    expect(html).toContain(`data-fb-approve="${item.id}"`);

    setPicturePath(doc, item.id, 'before', 'ui-feedback-pictures/fb_1-before.png');
    expect(renderFeedbackLayerHtml(doc, ui, true)).toContain('/api/feedback-pictures/fb_1-before.png?t=');
  });

  it('offers edit, close and delete for lab memos and memos of removed screens', () => {
    const doc = createEmptyFeedbackDoc('Test');
    const ids = ['component-lab', 'removed-screen'].map(
      (screenId) =>
        addFeedbackItem(doc, DEFAULT_REGISTRY, ds, {
          screenId,
          actId: 'buttons',
          spatial: { kind: 'point', x: 0, y: 0, hitNodeIds: [] },
          comment: '메모',
        }).id
    );
    const ui = createInitialFeedbackUiState();
    ui.listOpen = true;
    const html = renderFeedbackLayerHtml(doc, ui, true);
    for (const id of ids) {
      for (const action of ['edit', 'close-own', 'delete']) expect(html).toContain(`data-fb-${action}="${id}"`);
    }
    expect(html).not.toContain('data-fb-confirm-delete');
    ui.deleteItemId = ids[0]!;
    ui.edit = { itemId: ids[1]!, comment: '</textarea><i>' };
    const asking = renderFeedbackLayerHtml(doc, ui, true);
    expect(asking).toContain(`data-fb-confirm-delete="${ids[0]}"`);
    expect(asking).not.toContain('</textarea><i>');
  });

  it('draws nothing while every panel is closed', () => {
    expect(renderFeedbackLayerHtml(createEmptyFeedbackDoc('Test'), createInitialFeedbackUiState(), true)).toBe('');
  });
});
