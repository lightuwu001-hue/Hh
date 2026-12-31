import { describe, expect, it } from 'vitest';
import { DEFAULT_REGISTRY, createTasteComposition, mergeRegistryOverlay, validateProject } from '@gdt/core';
import type { ScreenSpec } from '@gdt/schema';
import { createStarterScreen, withRawValueWarnings } from '../index.js';

const plan = (id: string) => ({ id, name: id, category: 'custom' as never, layer: 'menu' as const });
const warningsFor = (screens: ScreenSpec[], extra = {}) => {
  const registry = mergeRegistryOverlay(DEFAULT_REGISTRY, { screens: Object.fromEntries(screens.map((s) => [s.id, s])) });
  const spec = { ...createTasteComposition('테스트'), ...extra };
  const before = validateProject(registry, spec);
  const after = withRawValueWarnings(before, registry, spec);
  expect(after.valid).toBe(before.valid);
  expect(after.errorCount).toBe(before.errorCount);
  const added = after.issues.slice(before.issues.length);
  expect(after.warningCount).toBe(before.warningCount + added.length);
  return added;
};

describe('withRawValueWarnings', () => {
  it('leaves a screen that takes everything from tokens', () => {
    expect(warningsFor([createStarterScreen(plan('shop'))])).toEqual([]);
  });

  it('warns once per screen with the count, also for a screen that is not selected', () => {
    const raw = { ...createStarterScreen(plan('bag')), customCss: '.a { color: #123456; transition: opacity 200ms; top: var(--gdt-nope) }' };
    const added = warningsFor([createStarterScreen(plan('shop')), raw]);
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({ severity: 'warning', path: 'screens.bag', message: expect.stringContaining('3곳') });
    expect(added[0]!.agentFixHint).toContain('color: #123456');
  });

  it('knows variables that the shared parts define', () => {
    const uses = { ...createStarterScreen(plan('bag')), customCss: '.a { top: var(--gdt-part-gap) }' };
    const parts = { html: '', css: '.p { --gdt-part-gap: 4px }' };
    expect(warningsFor([uses])).toHaveLength(1);
    expect(warningsFor([uses], { authoredDesign: { tokens: {}, parts } })).toEqual([]);
  });

  it('adds nothing when the project cannot be composed', () => {
    const broken = { tokenOverrides: { 'color.text.primary': '{color.none}' } };
    const raw = { ...createStarterScreen(plan('bag')), customCss: '.a { color: #123456 }' };
    expect(warningsFor([raw], broken)).toEqual([]);
  });
});
