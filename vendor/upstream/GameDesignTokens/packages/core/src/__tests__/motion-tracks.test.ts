import { describe, expect, it } from 'vitest';
import type { DesignTaste, MotionClipTracksValue, MotionClipValue, ProjectCompositionSpec, VibeMacros } from '@gdt/schema';
import {
  cloneDefaultRegistry,
  composeDesignSystem,
  createTasteComposition,
  DEFAULT_DESIGN_TASTE,
  DEFAULT_REGISTRY,
  evaluateTrackChannel,
  hasClipTracks,
  MAX_BAKED_STOPS,
  resolveClipLiteralScale,
  resolveClipMacroScales,
  scheduleClipTracks,
  validateProject,
  type ClipChannel,
  type ResolvedDesignSystem,
} from '../index.js';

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

function specWith(
  overrides: Record<string, unknown> = {},
  macros: Partial<VibeMacros> = {},
  taste = 'default'
): ProjectCompositionSpec {
  const spec = projectWith(taste);
  return {
    ...spec,
    vibeMacros: { ...spec.vibeMacros, motionWeight: 0.5, juiceIntensity: 0.5, ...macros },
    tokenOverrides: overrides,
  };
}

function clipToken(value: unknown): unknown {
  return { $type: 'motion.clip', $value: value };
}

function tracksClip(tracks: unknown, extra: Record<string, unknown> = {}): unknown {
  return clipToken({ trigger: 'event', domain: 'spatial', iterations: 1, reducedFallback: 'static', tracks, ...extra });
}

function clipOf(ds: ResolvedDesignSystem, path: string): MotionClipValue {
  return ds.tokens[path].resolvedValue as MotionClipValue;
}

function durationOf(ds: ResolvedDesignSystem, name: string): number {
  return (ds.tokens[`motion.duration.${name}`].resolvedValue as { value: number }).value;
}

function sampleBaked(clip: MotionClipValue, channel: ClipChannel, at: number): number {
  const next = Math.max(1, clip.keyframes.findIndex((k) => k.at >= at));
  const a = clip.keyframes[next - 1];
  const b = clip.keyframes[next];
  return a[channel]! + (b[channel]! - a[channel]!) * ((at - a.at) / (b.at - a.at));
}

/** Core registry with an extra clip, so it is composed with macro scaling (unlike an override). */
function registryWithClip(value: unknown) {
  const registry = cloneDefaultRegistry();
  const motion = registry.coreTokens.motion as Record<string, Record<string, unknown>>;
  motion.clip.probe = clipToken(value);
  return registry;
}

const RISE = 'motion.clip.enter.rise';
const FAST = '{motion.duration.fast}';
const NORMAL = '{motion.duration.normal}';

describe('motion clip track baking', () => {
  it('stays within 2% of direct track evaluation for every built-in clip in every taste', () => {
    for (const taste of Object.keys(TASTES)) {
      const spec = projectWith(taste);
      const ds = composeDesignSystem(DEFAULT_REGISTRY, spec);
      const { juiceScale } = resolveClipMacroScales(spec.vibeMacros);
      const authored = Object.entries(ds.tokens).filter(([, e]) => e.type === 'motion.clip' && hasClipTracks(e.rawValue));
      expect(authored).toHaveLength(24);
      for (const [path, entry] of authored) {
        const clip = clipOf(ds, path);
        const raw = entry.rawValue as MotionClipTracksValue;
        const scheduled = scheduleClipTracks(raw.tracks, ds.tokens, resolveClipLiteralScale(spec, path));
        const span = Math.max(...scheduled.map((t) => t.endMs));
        expect(clip.keyframes.length, path).toBeLessThanOrEqual(MAX_BAKED_STOPS);
        for (const channel of new Set(scheduled.flatMap((t) => t.channels))) {
          const own = scheduled.filter((t) => t.channels.includes(channel));
          const travels = ['translateX', 'translateY', 'rotateDeg'].includes(channel) && path !== 'motion.clip.loop.spin';
          const scale = raw.domain === 'spatial' && travels ? juiceScale : 1;
          const range = (Math.max(...own.flatMap((t) => [t.from, t.to])) - Math.min(...own.flatMap((t) => [t.from, t.to]))) * scale;
          for (let i = 0; i <= 200; i++) {
            const exact = evaluateTrackChannel(own, (i / 200) * span) * scale;
            expect(Math.abs(sampleBaked(clip, channel, i / 200) - exact) / range, `${taste} ${path} ${channel} @${i}`).toBeLessThan(0.02);
          }
        }
      }
    }
  });

  it('produces a plain keyframe clip and keeps the authored tracks in rawValue', () => {
    const ds = composeDesignSystem(DEFAULT_REGISTRY, specWith());
    const clip = clipOf(ds, RISE);
    expect('tracks' in clip).toBe(false);
    expect(clip.easingRef).toEqual([0, 0, 1, 1]);
    expect(clip.usage?.when.length).toBeGreaterThan(5);
    expect(hasClipTracks(ds.tokens[RISE].rawValue)).toBe(true);
    for (const frame of clip.keyframes) expect(Object.keys(frame).sort()).toEqual(['at', 'opacity', 'translateY']);
  });

  it('keeps ordered, distinct percentages when printed with one decimal', () => {
    for (const path of Object.keys(composeDesignSystem(DEFAULT_REGISTRY, specWith()).tokens)) {
      if (!path.startsWith('motion.clip.')) continue;
      const clip = clipOf(composeDesignSystem(DEFAULT_REGISTRY, specWith()), path);
      if (clip.keyframes.length < 4) continue;
      const ratio = clip.iterations === 0 ? clip.durationMs / (clip.durationMs + (clip.restIntervalMs ?? 0)) : 1;
      const printed = clip.keyframes.map((k) => Number((k.at * ratio * 100).toFixed(1)));
      expect(printed).toEqual([...new Set(printed)].sort((a, b) => a - b));
    }
  });

  it('merges boundaries that would print as the same percentage', () => {
    const literal = (value: number) => ({ value, unit: 'ms' });
    const ds = composeDesignSystem(
      DEFAULT_REGISTRY,
      specWith({
        'motion.clip.long': tracksClip([
          { prop: 'opacity', from: 0, to: 1, duration: literal(5000) },
          { prop: 'glow', from: 0, to: 1, delay: literal(1), duration: literal(4998) },
        ]),
      })
    );
    expect(clipOf(ds, 'motion.clip.long').keyframes.map((k) => k.at)).toEqual([0, 1]);
  });

  it('eases each property independently, including overshoot', () => {
    const ds = composeDesignSystem(
      DEFAULT_REGISTRY,
      specWith({
        'motion.clip.mix': tracksClip([
          { prop: 'opacity', from: 0, to: 1, duration: NORMAL },
          { prop: 'scale', from: 0, to: 1, duration: NORMAL, ease: [0.3, 1.8, 0.5, 1] },
        ]),
      })
    );
    const clip = clipOf(ds, 'motion.clip.mix');
    expect(sampleBaked(clip, 'opacity', 0.5)).toBeCloseTo(0.5, 2);
    expect(Math.max(...clip.keyframes.map((k) => k.scaleX!))).toBeGreaterThan(1.05);
    for (const frame of clip.keyframes) expect(frame.scaleX).toBe(frame.scaleY);
  });

  it('holds `from` before a delayed track, the previous value in a gap, and `to` afterwards', () => {
    const ds = composeDesignSystem(
      DEFAULT_REGISTRY,
      specWith({
        'motion.clip.hold': tracksClip([
          { prop: 'opacity', from: 0.2, to: 0.6, delay: FAST, duration: FAST },
          { prop: 'opacity', from: 0.6, to: 1, after: 'previous', delay: FAST, duration: FAST },
          { prop: 'glow', from: 0, to: 1, duration: FAST },
        ]),
      })
    );
    const clip = clipOf(ds, 'motion.clip.hold');
    expect(clip.durationMs).toBe(durationOf(ds, 'fast') * 4);
    expect(sampleBaked(clip, 'opacity', 0.2)).toBeCloseTo(0.2, 3);
    expect(sampleBaked(clip, 'opacity', 0.6)).toBeCloseTo(0.6, 3);
    expect(sampleBaked(clip, 'opacity', 1)).toBe(1);
    expect(sampleBaked(clip, 'glow', 0.7)).toBe(1);
  });
});

describe('macro scaling', () => {
  it('follows token durations without scaling them twice', () => {
    for (const motionWeight of [0, 0.5, 1]) {
      for (const taste of Object.keys(TASTES)) {
        const ds = composeDesignSystem(DEFAULT_REGISTRY, specWith({}, { motionWeight }, taste));
        expect(clipOf(ds, RISE).durationMs).toBe(durationOf(ds, 'normal'));
        expect(clipOf(ds, 'motion.clip.enter.titleSettle').durationMs).toBe(durationOf(ds, 'normal') + durationOf(ds, 'deliberate'));
      }
    }
  });

  it('scales literal times like existing clips and leaves overridden clips alone', () => {
    const value = {
      trigger: 'loop', domain: 'spatial', iterations: 0, reducedFallback: 'static',
      tracks: [{ prop: 'translateY', from: 0, to: 10, duration: { value: 1000, unit: 'ms' } }],
    };
    const macros = { motionWeight: 0, juiceIntensity: 1 };
    const scaled = clipOf(composeDesignSystem(registryWithClip(value), specWith({}, macros)), 'motion.clip.probe');
    expect(scaled.durationMs).toBe(760);
    expect(scaled.keyframes.at(-1)?.translateY).toBe(12.5);

    const overridden = clipOf(
      composeDesignSystem(DEFAULT_REGISTRY, specWith({ 'motion.clip.probe': clipToken(value) }, macros)),
      'motion.clip.probe'
    );
    expect(overridden.durationMs).toBe(1000);
    expect(overridden.keyframes.at(-1)?.translateY).toBe(10);
  });

  it('keeps whole-turn loops at 360 degrees and does not scale effects clips by juice', () => {
    const ds = composeDesignSystem(DEFAULT_REGISTRY, specWith({}, { juiceIntensity: 0 }));
    expect(clipOf(ds, 'motion.clip.loop.spin').keyframes.at(-1)?.rotateDeg).toBe(360);
    expect(clipOf(ds, RISE).keyframes[0].translateY).toBeCloseTo(16 * 0.65, 2);
    expect(clipOf(ds, 'motion.clip.emphasis.flash').keyframes.some((k) => k.brightness === 1.6)).toBe(true);
  });

  it('keeps consecutive tracks contiguous at every motionWeight', () => {
    for (const motionWeight of [0, 0.13, 0.37, 0.71, 1]) {
      expect(validateProject(DEFAULT_REGISTRY, specWith({}, { motionWeight })).issues).toEqual([]);
    }
  });

  it('bakes aliases to a track clip and lets a keyframe override replace one', () => {
    const plain = { trigger: 'enter', domain: 'effects', durationMs: 90, iterations: 1, reducedFallback: 'none', keyframes: [{ at: 0, opacity: 0 }, { at: 1, opacity: 1 }] };
    const ds = composeDesignSystem(
      DEFAULT_REGISTRY,
      specWith({ 'motion.clip.cardIn': clipToken(`{${RISE}}`), 'motion.clip.enter.pop': plain })
    );
    expect(clipOf(ds, 'motion.clip.cardIn')).toEqual(clipOf(ds, RISE));
    expect(clipOf(ds, 'motion.clip.enter.pop')).toMatchObject(plain);
  });
});

describe('built-in clips', () => {
  it('validate with 0 errors and 0 warnings in every taste at both motionWeight extremes', () => {
    for (const taste of Object.keys(TASTES)) {
      expect(validateProject(DEFAULT_REGISTRY, projectWith(taste)).issues).toEqual([]);
      for (const motionWeight of [0, 1]) {
        expect(validateProject(DEFAULT_REGISTRY, specWith({}, { motionWeight }, taste)).issues).toEqual([]);
      }
    }
  });

  it('exits end invisible and are shorter than their entrances; scene clips clear the stage at minimum juice', () => {
    const pairs = { fade: 'fade', sink: 'rise', slideStart: 'slideStart', slideEnd: 'slideEnd' };
    for (const taste of Object.keys(TASTES)) {
      for (const motionWeight of [0, 1]) {
        const ds = composeDesignSystem(DEFAULT_REGISTRY, specWith({}, { motionWeight, juiceIntensity: 0 }, taste));
        for (const [exit, enter] of Object.entries(pairs)) {
          const out = clipOf(ds, `motion.clip.exit.${exit}`);
          expect(out.durationMs).toBeLessThan(clipOf(ds, `motion.clip.enter.${enter}`).durationMs);
          expect(out.keyframes.at(-1)?.opacity).toBe(0);
        }
        const scene = (name: string) => clipOf(ds, `motion.clip.scene.${name}`);
        expect(scene('wipeOut').durationMs).toBeLessThan(scene('wipeIn').durationMs);
        expect(scene('wipeIn').keyframes[0].translateX).toBeLessThanOrEqual(-1920);
        expect(scene('wipeOut').keyframes.at(-1)?.translateX).toBeGreaterThanOrEqual(1920);
        expect(scene('splitUp').keyframes.at(-1)?.translateY).toBeLessThanOrEqual(-540);
        expect(scene('splitDown').keyframes.at(-1)?.translateY).toBeGreaterThanOrEqual(540);
      }
    }
  });
});
