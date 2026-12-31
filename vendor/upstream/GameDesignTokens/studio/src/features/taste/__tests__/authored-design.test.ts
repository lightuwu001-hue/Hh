import { describe, expect, it } from 'vitest';
import { createTasteComposition, synthesizeConceptDrafts } from '@gdt/core';
import type { AuthoredDesign, ConceptDraftSession, ProjectCompositionSpec } from '@gdt/schema';
import { applyAuthoredDesign, buildDesignBase } from '../authored-design.js';

const drafts = synthesizeConceptDrafts({ prompt: '다크 판타지', references: [], pinnedDrafts: [], round: 1 });
const session = { drafts, pillarSelection: { shape: drafts[0]!.id } } as unknown as ConceptDraftSession;
const px = (value: number) => ({ value, unit: 'px' });
const rim = { $type: 'dimension', $value: px(7) };
const design: AuthoredDesign = { tokens: {}, parts: { html: '<b>탭</b>', css: 'b{}' } };
const project = (over: Partial<ProjectCompositionSpec>): ProjectCompositionSpec => ({ ...createTasteComposition('처음'), ...over });

function finish(before: ProjectCompositionSpec, live: ProjectCompositionSpec) {
  return applyAuthoredDesign(live, before, buildDesignBase(before, session, undefined), design);
}

describe('design made from a draft', () => {
  it('keeps what the user changed while the AI was working, on a first run too', () => {
    const before = project({ tokenOverrides: { 'spacing.md': px(10) } });
    const live = { ...before, projectName: '새 이름', tokenOverrides: { 'spacing.md': px(10), 'spacing.lg': px(30) } };
    const next = finish(before, live);
    expect(next.projectName).toBe('새 이름');
    expect(next.tokenOverrides).toEqual({ 'spacing.lg': px(30) });
    expect(next.authoredDesign).toBe(design);
  });

  it('keeps earlier edits on a later run, except one the user took back meanwhile', () => {
    const before = project({ authoredDesign: design, tokenOverrides: { 'spacing.md': px(10), 'spacing.lg': px(30) } });
    const next = finish(before, { ...before, tokenOverrides: { 'spacing.md': px(12) } });
    expect(next.tokenOverrides).toEqual({ 'spacing.md': px(12) });
  });

  it('keeps the sounds, whose script would be lost with the old parts', () => {
    const sounds = { script: 'sound()', items: [{ name: 'press', description: '누를 때', assetId: 'press' }] };
    const before = project({ authoredDesign: { ...design, sounds } });
    expect(finish(before, before).authoredDesign).toEqual({ ...design, sounds });
  });

  it('carries over a token the last design added when the user edited it', () => {
    const before = project({
      authoredDesign: { ...design, tokens: { 'tab.rim': rim, 'tab.gap': rim } },
      tokenOverrides: { 'tab.rim': px(9) },
    });
    const { tokens } = buildDesignBase(before, session, undefined).authoredDesign;
    expect(tokens['tab.rim']).toEqual(rim);
    expect(tokens['tab.gap']).toBeUndefined();
  });
});
