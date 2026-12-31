import { describe, expect, it } from 'vitest';
import {
  composeDesignSystem,
  createTasteComposition,
  DEFAULT_REGISTRY,
  evaluateCubicBezier as coreBezier,
  resolveRecipeTiming,
} from '@gdt/core';
import type { MotionClipValue, SituationRecipe } from '@gdt/schema';
import {
  compileMotionClipToCss,
  evaluateCubicBezier,
  evaluateMotionClip,
  evaluateRecipeAtTime,
  getRecipeTotalDurationMs,
  MasterClock,
} from '../index.js';

const compose = (motionWeight: number) => {
  const spec = createTasteComposition();
  return composeDesignSystem(DEFAULT_REGISTRY, { ...spec, vibeMacros: { ...spec.vibeMacros, motionWeight } });
};
const ds = compose(0.5);
const clip = ds.tokens['motion.clip.enter.rise'].resolvedValue as MotionClipValue;
const fastMs = (ds.tokens['motion.duration.fast'].resolvedValue as { value: number }).value;

const recipe: SituationRecipe = {
  ...DEFAULT_REGISTRY.recipes['ui.focusHover'],
  id: 'probe',
  tracks: [
    { id: 'in', label: 'in', kind: 'pose', phase: 'impact', startMs: 0, durationMs: 1, interp: 'bezier', clipToken: '{motion.clip.enter.rise}', keyframes: [] },
    { id: 'glint', label: 'glint', kind: 'surfaceFx', phase: 'impact', startMs: 20, durationMs: 1, durationToken: '{motion.duration.fast}', startAfterTrack: 'in', fxKind: 'flash', colorToken: '{color.accent.primary}', peakIntensity: 1 },
    { id: 'sfx', label: 'sfx', kind: 'synth', phase: 'impact', startMs: 0, durationMs: 10, startAfterTrack: 'in', soundEventId: 'ui.hover' },
  ],
};

describe('token-bound recipe timing', () => {
  it('returns recipes without token-bound timing by reference', () => {
    const plain = Object.values(DEFAULT_REGISTRY.recipes).filter((r) => !/durationToken|clipToken|startAfterTrack/.test(JSON.stringify(r)));
    expect(plain).toHaveLength(12);
    for (const builtIn of plain) expect(resolveRecipeTiming(builtIn, ds)).toBe(builtIn);
  });

  it('resolves clip, duration and follow links into plain numbers, idempotently and without mutation', () => {
    const before = structuredClone(recipe);
    const plain = resolveRecipeTiming(recipe, ds);
    expect(recipe).toEqual(before);
    expect(resolveRecipeTiming(plain, ds)).toBe(plain);
    const [pose, glint, sfx] = plain.tracks;
    expect(pose).toMatchObject({ durationMs: clip.durationMs, interp: 'linear' });
    expect(pose).not.toHaveProperty('clipToken');
    expect(glint).toMatchObject({ startMs: clip.durationMs + 20, durationMs: fastMs });
    expect(sfx.startMs).toBe(clip.durationMs);
  });

  it('lets durationToken stretch a clip and drops channels a pose cannot show', () => {
    const plain = resolveRecipeTiming(
      { ...recipe, tracks: [{ ...recipe.tracks[0], clipToken: '{motion.clip.emphasis.flash}', durationToken: '{motion.duration.fast}' } as never] },
      ds
    );
    const [pose] = plain.tracks;
    expect(pose.durationMs).toBe(fastMs);
    expect(pose.kind === 'pose' && Object.keys(pose.keyframes[0])).toEqual(['at']);
  });

  it('evaluates the pose exactly like the clip', () => {
    for (const share of [0, 0.1, 0.35, 0.6, 1]) {
      const timeMs = clip.durationMs * share;
      const pose = evaluateRecipeAtTime(recipe, ds, timeMs).pose;
      const expected = evaluateMotionClip(timeMs, clip);
      expect(pose.y).toBeCloseTo(expected.translateY, 1);
      expect(pose.opacity).toBeCloseTo(expected.opacity, 2);
    }
  });

  it('uses resolved timing for total duration and in the clock, and follows design system changes', () => {
    const total = clip.durationMs + 20 + fastMs;
    expect(getRecipeTotalDurationMs(recipe, ds)).toBe(total);
    expect(getRecipeTotalDurationMs(recipe)).toBe(200);

    const clock = new MasterClock(ds);
    const heardAt: number[] = [];
    clock.subscribe((state, synths) => {
      if (synths.length > 0) heardAt.push(state.currentTimeMs);
    });
    clock.triggerRecipe(recipe);
    expect(clock.getState()).toMatchObject({ totalDurationMs: total, recipe });
    for (let t = 0; t < total; t += 10) clock.tick(10, t);
    expect(heardAt).toHaveLength(1);
    expect(heardAt[0]).toBeGreaterThanOrEqual(clip.durationMs);

    const quick = compose(0);
    clock.scrubTo(total);
    clock.setDesignSystem(quick);
    const quickTotal = getRecipeTotalDurationMs(recipe, quick);
    expect(quickTotal).toBeLessThan(total);
    expect(clock.getState()).toMatchObject({ totalDurationMs: quickTotal, currentTimeMs: quickTotal });
  });
});

describe('baked clips in existing consumers', () => {
  it('shares one bezier implementation with core', () => {
    expect(evaluateCubicBezier).toBe(coreBezier);
  });

  it('compiles every built-in clip to CSS with ordered, unique stops', () => {
    for (const weighted of [compose(0), ds, compose(1)]) {
      for (const [path, entry] of Object.entries(weighted.tokens)) {
        if (!/^motion\.clip\.(enter|exit|emphasis|loop|scene)\./.test(path)) continue;
        const { css } = compileMotionClipToCss(path, entry.resolvedValue as MotionClipValue);
        const stops = [...css.matchAll(/^ {2}([\d.]+)% \{/gm)].map((m) => Number(m[1]));
        expect(stops.length, path).toBeGreaterThanOrEqual(2);
        expect(stops, path).toEqual([...new Set(stops)].sort((a, b) => a - b));
        expect(css).not.toMatch(/NaN|undefined/);
        expect(css).toContain('cubic-bezier(0, 0, 1, 1)');
      }
    }
  });
});
