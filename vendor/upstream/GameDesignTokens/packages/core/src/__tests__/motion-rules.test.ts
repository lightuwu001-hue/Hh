import { describe, expect, it } from 'vitest';
import type { SituationRecipe } from '@gdt/schema';
import {
  auditTokenMaturity,
  cloneDefaultRegistry,
  composeDesignSystem,
  createTasteComposition,
  DEFAULT_REGISTRY,
  readMotionUsage,
  resolveRecipeTiming,
  traceBoundTokens,
  validateProject,
} from '../index.js';

const PATH = 'motion.clip.probe';
const FAST = '{motion.duration.fast}';
const OK_TRACK = { prop: 'opacity', from: 0, to: 1, duration: FAST };

function projectWith(value: unknown, path = PATH) {
  return { ...createTasteComposition(), tokenOverrides: { [path]: { $type: 'motion.clip', $value: value } } };
}

function issuesFor(tracks: unknown, extra: Record<string, unknown> = {}) {
  const value = { trigger: 'event', domain: 'spatial', iterations: 1, reducedFallback: 'static', tracks, ...extra };
  return validateProject(DEFAULT_REGISTRY, projectWith(value)).issues.map((i) => `${i.severity}:${i.rule}:${i.path.replace(PATH, '')}`);
}

describe('clip track rules', () => {
  it('accepts a well-formed clip', () => {
    expect(issuesFor([OK_TRACK])).toEqual([]);
  });

  it.each([
    ['tracks with keyframes', [OK_TRACK], { keyframes: [] }, 'error:schema-integrity:'],
    ['empty tracks', [], {}, 'error:schema-integrity:.tracks'],
    ['tracks that is not a list', 'nope', {}, 'error:schema-integrity:.tracks'],
    ['a track that is not an object', [null], {}, 'error:schema-integrity:.tracks.0'],
    ['unknown property', [{ ...OK_TRACK, prop: 'toString' }], {}, 'error:schema-integrity:.tracks.0.prop'],
    ['non-finite number', [{ ...OK_TRACK, to: Number.NaN }], {}, 'error:schema-integrity:.tracks.0.to'],
    ['missing duration', [{ prop: 'opacity', from: 0, to: 1 }], {}, 'error:schema-integrity:.tracks.0.duration'],
    ['unknown duration ref', [{ ...OK_TRACK, duration: '{motion.duration.nope}' }], {}, 'error:reference-resolution:.tracks.0.duration'],
    ['wrong-type duration ref', [{ ...OK_TRACK, duration: '{motion.easing.smooth}' }], {}, 'error:reference-resolution:.tracks.0.duration'],
    ['wrong-type delay ref', [{ ...OK_TRACK, delay: '{motion.easing.smooth}' }], {}, 'error:reference-resolution:.tracks.0.delay'],
    ['wrong-type ease ref', [{ ...OK_TRACK, ease: FAST }], {}, 'error:reference-resolution:.tracks.0.ease'],
    ['malformed ease', [{ ...OK_TRACK, ease: [0, 1] }], {}, 'error:schema-integrity:.tracks.0.ease'],
    ['after without a predecessor', [{ ...OK_TRACK, after: 'previous' }], {}, 'error:schema-integrity:.tracks.0.after'],
    ['overlap', [OK_TRACK, { ...OK_TRACK, from: 1, to: 0 }], {}, 'error:schema-integrity:.tracks.1'],
    ['discontinuity', [OK_TRACK, { ...OK_TRACK, after: 'previous', from: 0.5 }], {}, 'error:schema-integrity:.tracks.1'],
    ['literal ms outside a loop', [{ ...OK_TRACK, duration: { value: 200, unit: 'ms' } }], {}, 'warning:zero-hardcoded-literal:.tracks.0.duration'],
  ])('reports %s', (_name, tracks, extra, expected) => {
    expect(issuesFor(tracks, extra)).toEqual([expected]);
  });

  it('reports scale overlapping scaleX once', () => {
    expect(issuesFor([{ ...OK_TRACK, prop: 'scale' }, { ...OK_TRACK, prop: 'scaleX' }])).toEqual(['error:schema-integrity:.tracks.1']);
  });

  it('allows literal ms in a loop', () => {
    expect(issuesFor([{ ...OK_TRACK, duration: { value: 900, unit: 'ms' } }], { iterations: 0 })).toEqual([]);
  });

  it('never throws and always composes a usable clip from malformed input', () => {
    for (const tracks of [null, 1, {}, '{motion.duration.fast}', [[]], [{}], [{ ...OK_TRACK, duration: '{nope}' }], [{ ...OK_TRACK, duration: { value: 'x' } }]]) {
      const spec = projectWith({ tracks });
      expect(validateProject(DEFAULT_REGISTRY, spec).valid).toBe(false);
      const clip = composeDesignSystem(DEFAULT_REGISTRY, spec).tokens[PATH].resolvedValue as { durationMs: number; keyframes: unknown[] };
      expect(clip.durationMs).toBeGreaterThan(0);
      expect(clip.keyframes).toEqual([]);
    }
  });

  it('warns when a project clip is named after a screen, but not for built-in clips', () => {
    const registry = cloneDefaultRegistry();
    const screen = { id: 'x', name: 'x', acts: [], root: { id: 'root', kind: 'Stack' } } as never;
    registry.screens = { 'main-menu': screen, enter: screen };
    const value = { trigger: 'enter', domain: 'effects', iterations: 1, reducedFallback: 'static', tracks: [OK_TRACK] };
    const named = (path: string) =>
      validateProject(registry, projectWith(value, path)).issues.filter((i) => i.rule === 'token-naming').map((i) => i.path);
    expect(named('motion.clip.mainMenuIntro')).toEqual(['motion.clip.mainMenuIntro']);
    expect(named('motion.clip.main-menu.intro')).toEqual(['motion.clip.main-menu.intro']);
    expect(named('motion.clip.mainMenus')).toEqual([]);
  });
});

const USAGE = { when: '언제', avoid: '주의', interrupt: 'snap' };
/** Malformed usage notes and the fields each one must be reported for. */
const BAD_USAGE: Array<[unknown, string[]]> = [
  ['text', ['']],
  [null, ['']],
  [[], ['']],
  [{ when: 'x' }, ['.avoid', '.interrupt']],
  [{ ...USAGE, when: ' ', avoid: 3 }, ['.when', '.avoid']],
  [{ ...USAGE, interrupt: 'toString' }, ['.interrupt']],
];

describe('usage notes', () => {
  it.each(BAD_USAGE)('reports %j on track and keyframe clips', (usage, fields) => {
    const expected = fields.map((f) => `error:schema-integrity:.usage${f}`);
    expect(issuesFor([OK_TRACK], { usage })).toEqual(expected);
    const keyframes = [{ at: 0, opacity: 0 }, { at: 1, opacity: 1 }];
    expect(issuesFor(undefined, { usage, durationMs: 200, keyframes })).toEqual(expected);
  });

  it('accepts a complete note and keeps only valid fields when reading', () => {
    expect(issuesFor([OK_TRACK], { usage: USAGE })).toEqual([]);
    expect(readMotionUsage(USAGE)).toEqual(USAGE);
    expect(readMotionUsage({ ...USAGE, avoid: 3, interrupt: 'nope' })).toEqual({ when: '언제' });
    expect(readMotionUsage('text')).toEqual({});
  });
});

function recipeWith(patch: Partial<SituationRecipe>, tracks: unknown[]): SituationRecipe {
  return { ...DEFAULT_REGISTRY.recipes['ui.focusHover'], id: 'probe', ...patch, tracks: tracks as SituationRecipe['tracks'] };
}

const POSE = { id: 'in', label: 'in', kind: 'pose', phase: 'impact', startMs: 0, durationMs: 1, interp: 'bezier', keyframes: [] };
const SFX = { id: 'sfx', label: 'sfx', kind: 'synth', phase: 'impact', startMs: 0, durationMs: 10, soundEventId: 'ui.hover' };

describe('recipe motion references', () => {
  const registryWith = (recipe: SituationRecipe) => {
    const registry = cloneDefaultRegistry();
    registry.recipes.probe = recipe;
    return registry;
  };
  const issues = (recipe: SituationRecipe) =>
    validateProject(registryWith(recipe), createTasteComposition()).issues.map((i) => `${i.severity}:${i.path}`);

  it('accepts valid references and reports broken, wrong-type and circular ones', () => {
    expect(
      issues(recipeWith({ staggerToken: '{motion.in.item}' }, [
        { ...POSE, clipToken: '{motion.clip.enter.rise}' },
        { ...SFX, durationToken: FAST, startAfterTrack: 'in' },
      ]))
    ).toEqual([]);
    expect(
      issues(recipeWith({ staggerToken: '{motion.duration.fast}' }, [
        { ...POSE, clipToken: '{motion.clip.nope}', startAfterTrack: 'sfx' },
        { ...SFX, durationToken: 'fast', startAfterTrack: 'in' },
        { ...SFX, id: 'late', startAfterTrack: 'ghost' },
      ]))
    ).toEqual([
      'error:recipes.probe.staggerToken',
      'error:recipes.probe.in.clipToken',
      'error:recipes.probe.in.startAfterTrack',
      'error:recipes.probe.sfx.durationToken',
      'error:recipes.probe.sfx.startAfterTrack',
      'error:recipes.probe.late.startAfterTrack',
    ]);
  });

  it.each(BAD_USAGE)('reports usage %j', (usage, fields) => {
    expect(issues(recipeWith({ usage: usage as never }, [SFX]))).toEqual(fields.map((f) => `error:recipes.probe.usage${f}`));
  });

  it('reports empty poses, duplicate ids and looping clips', () => {
    expect(issues(recipeWith({}, [POSE]))).toEqual(['error:recipes.probe.in.keyframes']);
    expect(issues(recipeWith({}, [SFX, SFX, SFX]))).toEqual(['error:recipes.probe.sfx']);
    expect(issues(recipeWith({}, [{ ...POSE, clipToken: '{motion.clip.loop.nudge}' }]))).toEqual(['warning:recipes.probe.in.clipToken']);
  });

  it('warns when a hidden pose is released before the recipe ends', () => {
    const fade = (from: number, to: number) => [{ at: 0, opacity: from }, { at: 1, opacity: to }];
    const out = { ...POSE, durationMs: 300, keyframes: fade(1, 0) };
    const longSfx = { ...SFX, durationMs: 500 };
    const released = ['warning:recipes.probe.in.holdEnd'];
    const back = { ...POSE, id: 'back', durationMs: 200, startAfterTrack: 'in', keyframes: fade(0, 1) };

    expect(issues(recipeWith({}, [out, longSfx]))).toEqual(released);
    expect(issues(recipeWith({}, [{ ...POSE, clipToken: '{motion.clip.exit.sink}' }, longSfx]))).toEqual(released);
    // The director plays at least 200ms, so a lone short exit is released too
    expect(issues(recipeWith({}, [{ ...out, durationMs: 100 }]))).toEqual(released);
    // A gap before the next entrance shows the target
    expect(issues(recipeWith({}, [out, { ...back, startMs: 60 }]))).toEqual(released);

    expect(issues(recipeWith({}, [{ ...out, holdEnd: true }, longSfx]))).toEqual([]);
    expect(issues(recipeWith({}, [out, SFX]))).toEqual([]);
    expect(issues(recipeWith({}, [out, back]))).toEqual([]);
    expect(issues(recipeWith({}, [{ ...out, keyframes: fade(0, 1) }, longSfx]))).toEqual([]);
  });

  it('does not hang or throw when resolving broken links', () => {
    const ds = composeDesignSystem(DEFAULT_REGISTRY, createTasteComposition());
    const broken = recipeWith({}, [{ ...SFX, startAfterTrack: 'late' }, { ...SFX, id: 'late', startAfterTrack: 'sfx' }]);
    expect(() => resolveRecipeTiming(broken, ds)).not.toThrow();
  });

  it('traces and counts the new references', () => {
    const recipe = recipeWith({ staggerToken: '{motion.in.item}' }, [
      { ...POSE, clipToken: '{motion.clip.enter.rise}', durationToken: '{motion.duration.dramatic}' },
    ]);
    const registry = registryWith(recipe);
    const spec = createTasteComposition();
    const ds = composeDesignSystem(registry, spec);
    const traced = traceBoundTokens(registry, ds, 'none', { kind: 'point', x: 0, y: 0, hitNodeIds: [] }, {
      frozenAtMs: 0, totalDurationMs: 100, seed: 1, recipeId: 'probe', activeTracksAtMoment: [],
    });
    expect(traced.sort()).toEqual(['motion.clip.enter.rise', 'motion.duration.dramatic', 'motion.in.item']);

    const before = auditTokenMaturity(DEFAULT_REGISTRY, spec);
    // Built-in recipes already use these tokens, so count the probe on its own
    const countWith = (recipes: Record<string, SituationRecipe>) =>
      auditTokenMaturity({ ...registry, recipes }, spec).referencedCount;
    expect(countWith({ probe: recipe })).toBeGreaterThan(countWith({}));
    expect(before.grade).toBe('mature');
    expect(before.unusedCustomTokens).toEqual([]);
  });
});
