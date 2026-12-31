import { describe, expect, it } from 'vitest';
import { composeDesignSystem, createTasteComposition, DEFAULT_DESIGN_TASTE, DEFAULT_REGISTRY, resolveRecipeTiming, validateProject } from '@gdt/core';
import type { DesignTaste, PoseTrack, ProjectCompositionSpec, SituationRecipe } from '@gdt/schema';
import { evaluateRecipeAtTime, getRecipeTotalDurationMs, MasterClock } from '../index.js';

/** Tastes that push the tokens a clip or recipe depends on in opposite directions. */
const TASTES: Record<string, Partial<DesignTaste>> = {
  default: {},
  slow: { motionSpeed: 0.6, bounce: 0 },
  quick: { motionSpeed: 1.6, bounce: 0.9 },
  stepped: { motionSteps: 8, silhouette: 'rect' },
};
const projectWith = (taste: string): ProjectCompositionSpec => ({
  ...createTasteComposition(),
  taste: { ...DEFAULT_DESIGN_TASTE, ...TASTES[taste] },
});
/** Opacity each recipe must end on. */
const END_OPACITY: Record<string, number> = {
  'ui.modalClose': 0,
  'ui.itemRemove': 0,
  'ui.deltaFloat': 0,
  'ui.pageSwitch': 1,
  'ui.listEnter': 1,
  'ui.toggleChange': 1,
  'ui.newBadge': 1,
  'flow.saveProgress': 1,
};
const NEW_RECIPES = Object.keys(END_OPACITY).map((id) => [id, DEFAULT_REGISTRY.recipes[id]] as const);
const recipe = (id: string): SituationRecipe => DEFAULT_REGISTRY.recipes[id];

const compose = (taste = 'default', motionWeight = 0.5, tokenOverrides = {}) => {
  const spec = projectWith(taste);
  return composeDesignSystem(DEFAULT_REGISTRY, { ...spec, tokenOverrides, vibeMacros: { ...spec.vibeMacros, motionWeight } });
};
const ds = compose();
const lastTrackEnd = (r: SituationRecipe, system = ds) =>
  Math.max(...resolveRecipeTiming(r, system).tracks.map((t) => t.startMs + t.durationMs));

describe('token-timed recipes', () => {
  it('validate with 0 errors and 0 warnings in every taste', () => {
    for (const taste of Object.keys(TASTES)) expect(validateProject(DEFAULT_REGISTRY, projectWith(taste)).issues, taste).toEqual([]);
  });

  it.each(NEW_RECIPES)('%s takes every time from an existing token and says when to use it', (id, r) => {
    expect(r.id).toBe(id);
    for (const track of r.tracks) {
      const clipToken = track.kind === 'pose' ? track.clipToken : undefined;
      const ref = track.durationToken ?? clipToken;
      expect(ref && ds.tokens[ref.slice(1, -1)], `${id}.${track.id}`).toBeDefined();
      expect(track.startMs).toBe(0);
      if (track.kind === 'surfaceFx') expect(ds.compiledColors[track.colorToken.slice(1, -1)]).toBeDefined();
      if (track.kind === 'value') expect(ds.compiledColors[track.accentColorToken.slice(1, -1)]).toBeDefined();
      if (track.kind === 'synth') expect(DEFAULT_REGISTRY.soundEvents[track.soundEventId]).toBeDefined();
    }
    for (const tag of r.tags) expect(ds.tokens[tag] ?? DEFAULT_REGISTRY.soundEvents[tag], tag).toBeDefined();
    expect(r.usage?.when).toBeTruthy();
    expect(r.usage?.avoid).toBeTruthy();
    expect(r.reducedFallback).toBeDefined();
  });

  it.each(NEW_RECIPES)('%s keeps its fallback durationMs equal to the foundation timing', (_id, r) => {
    const foundation = (DEFAULT_REGISTRY.coreTokens.motion as { duration: Record<string, object> }).duration;
    const overrides = Object.fromEntries(Object.entries(foundation).map(([name, token]) => [`motion.duration.${name}`, token]));
    const base = resolveRecipeTiming(r, compose('default', 0.5, overrides));
    r.tracks.forEach((track, i) => expect(track.durationMs, track.id).toBe(base.tracks[i].durationMs));
  });

  it.each(NEW_RECIPES)('%s ends in its expected state in every taste', (id, r) => {
    for (const taste of Object.keys(TASTES)) {
      const themed = compose(taste);
      const end = evaluateRecipeAtTime(r, themed, getRecipeTotalDurationMs(r, themed)).pose;
      expect(end.opacity, taste).toBeCloseTo(END_OPACITY[id], 5);
      if (END_OPACITY[id] === 1) expect(end).toMatchObject({ x: 0, y: 0, scaleX: 1, scaleY: 1, rotateDeg: 0 });
    }
  });

  it.each(NEW_RECIPES)('%s gets longer as motionWeight rises', (_id, r) => {
    const totals = [0, 0.5, 1].map((w) => lastTrackEnd(r, compose('default', w)));
    expect(totals[0]).toBeLessThan(totals[1]);
    expect(totals[1]).toBeLessThan(totals[2]);
  });

  it('flow.saveProgress shows completion only after the ring is full', () => {
    const [ring, ...done] = resolveRecipeTiming(recipe('flow.saveProgress'), ds).tracks;
    for (const track of done) expect(track.startMs).toBe(ring.durationMs);
  });
});

describe('PoseTrack.holdEnd', () => {
  it.each(['ui.modalClose', 'ui.itemRemove'])('%s stays hidden while its sound is still playing', (id) => {
    const plain = resolveRecipeTiming(recipe(id), ds);
    const poseEnd = plain.tracks[0].durationMs;
    const soundEnd = lastTrackEnd(plain);
    const total = getRecipeTotalDurationMs(plain);
    expect(soundEnd).toBeGreaterThan(poseEnd);
    for (const t of [poseEnd, poseEnd + 1, soundEnd, total]) {
      expect(evaluateRecipeAtTime(plain, ds, t).pose.opacity).toBe(0);
    }
    expect(evaluateRecipeAtTime(plain, ds, soundEnd).activeTracks.map((t) => t.kind)).toEqual(['synth']);

    const clock = new MasterClock(ds);
    clock.triggerRecipe(recipe(id), { autoPlay: false });
    clock.scrubTo(total);
    expect(clock.getState().frame?.pose.opacity).toBe(0);
  });

  it('is opt-in: without it the pose returns to neutral, and no earlier recipe uses it', () => {
    const base = recipe('ui.modalClose');
    const released = { ...base, tracks: base.tracks.map((t) => ({ ...t, holdEnd: undefined })) } as SituationRecipe;
    expect(evaluateRecipeAtTime(released, ds, getRecipeTotalDurationMs(released, ds)).pose.opacity).toBe(1);
    const holders = Object.values(DEFAULT_REGISTRY.recipes).filter((r) => r.tracks.some((t) => (t as PoseTrack).holdEnd));
    expect(holders.map((r) => r.id).sort()).toEqual(['ui.deltaFloat', 'ui.itemRemove', 'ui.modalClose']);
  });
});
