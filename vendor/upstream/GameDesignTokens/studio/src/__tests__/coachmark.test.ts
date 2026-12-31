import { afterEach, describe, expect, it, vi } from 'vitest';
import { getCurrentTour } from '../app/coachmark.js';
import { loadSeenTours, saveSeenTours, type AppState, type StudioStage } from '../app/state.js';

const tour = (stage: StudioStage, { drafts = 0, shown = '' } = {}) =>
  getCurrentTour(
    { stage, draftSession: { drafts: Array(drafts) } } as unknown as AppState,
    { querySelector: (selector: string) => (selector === shown ? {} : null) } as unknown as HTMLElement
  );

describe('tours', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('differ within a stage, so that seeing one does not hide the next', () => {
    expect([tour(1), tour(1, { drafts: 4 })]).toEqual(['concept', 'drafts']);
    expect([tour(2), tour(3)]).toEqual(['tokens', 'parts']);
    expect([tour(4, { shown: '.gdt-sp-main' }), tour(4, { shown: '.gdt-blank-guide' }), tour(4)]).toEqual([
      'screen-picker',
      'screen-pending',
      'screen-made',
    ]);
  });

  it('are remembered one by one', () => {
    const saved = new Map<string, string>();
    vi.stubGlobal('window', {
      localStorage: { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, text: string) => saved.set(key, text) },
    });
    expect(loadSeenTours()).toEqual({});
    saveSeenTours({ 'screen-picker': true });
    expect(loadSeenTours()).toEqual({ 'screen-picker': true });
  });
});
