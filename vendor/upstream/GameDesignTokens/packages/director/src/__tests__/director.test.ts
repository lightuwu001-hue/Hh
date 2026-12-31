import { describe, expect, it } from 'vitest';
import { DEFAULT_DESIGN_TASTE, DEFAULT_REGISTRY, composeDesignSystem, createTasteComposition } from '@gdt/core';
import {
  MasterClock,
  bounceToDampingRatio,
  compileMotionClipToCss,
  computeRepeatDampingScale,
  computeRubberBandOffset,
  computeStaggerDelayMs,
  dampingRatioToBounce,
  evaluateLoopWaveform,
  evaluateMotionClip,
  evaluateRecipeAtTime,
  evaluateSpringProgress,
  resolveClipCycleMs,
  sampleSpringCurve,
} from '../index.js';

describe('@gdt/director — Deterministic Time-Function Animation & MasterClock', () => {
  it('evaluates analytical springs with overshoot for bouncy damping (<1) and zero overshoot for >=1', () => {
    const bouncy = evaluateSpringProgress({ responseMs: 200, dampingRatio: 0.45 }, 115);
    const critical = evaluateSpringProgress({ responseMs: 200, dampingRatio: 1.0 }, 115);
    expect(bouncy).toBeGreaterThan(1.05);
    expect(critical).toBeLessThanOrEqual(1.0);
  });

  it('produces bit-identical particle & shake poses regardless of forward playback or backward scrubbing', () => {
    const ds = composeDesignSystem(DEFAULT_REGISTRY, createTasteComposition());
    const crit = DEFAULT_REGISTRY.recipes['ui.impactConfirm']!;

    const clock = new MasterClock(ds);
    clock.triggerRecipe(crit, { seed: 777, autoPlay: true });
    clock.tick(60, 1000);
    clock.tick(80, 1080);
    clock.tick(80, 1160); // t = 220ms
    const forwardSnapshot = structuredClone(clock.getState().frame);

    // Advance further, freeze, and scrub BACKWARD to 220ms
    clock.tick(90, 1250);
    clock.tick(90, 1340); // t = 400ms
    clock.freeze();
    clock.scrubTo(220);
    const scrubbedSnapshot = clock.getState().frame;

    expect(scrubbedSnapshot).toEqual(forwardSnapshot);
    expect(scrubbedSnapshot?.particles.length).toBe(24);

    // Check deterministic hitstop window at t = 60ms (45ms..100ms)
    const hitstopFrame = evaluateRecipeAtTime(crit, ds, 60, 777);
    expect(hitstopFrame.shake.inHitstop).toBe(true);
    expect(hitstopFrame.activePhase).toBe('hitstop');
  });

  it('quantizes coordinates and scale steps cleanly when motion.stepped.default is active (pixel-art taste)', () => {
    const retroSpec = { ...createTasteComposition(), taste: { ...DEFAULT_DESIGN_TASTE, motionSteps: 8 } };
    const retroDs = composeDesignSystem(DEFAULT_REGISTRY, retroSpec);
    const steppedToken = retroDs.tokens['motion.stepped.default']?.resolvedValue as {
      pixelSnap: number;
      scaleSteps: number;
    };
    expect(steppedToken).toBeDefined();
    expect(steppedToken.pixelSnap).toBeGreaterThanOrEqual(1);

    const crit = DEFAULT_REGISTRY.recipes['ui.impactConfirm']!;
    const frame = evaluateRecipeAtTime(crit, retroDs, 137, 42);

    const snap = steppedToken.pixelSnap;
    expect(Math.abs(frame.pose.x % snap)).toBeLessThan(1e-6);
    expect(Math.abs(frame.pose.y % snap)).toBeLessThan(1e-6);
    expect(Math.abs(frame.shake.offsetX % snap)).toBeLessThan(1e-6);
    expect(Math.abs(frame.shake.offsetY % snap)).toBeLessThan(1e-6);
    for (const pt of frame.particles) {
      expect(Math.abs(pt.x % snap)).toBeLessThan(1e-6);
      expect(Math.abs(pt.y % snap)).toBeLessThan(1e-6);
    }

    if (steppedToken.scaleSteps > 0) {
      const step = 1 / steppedToken.scaleSteps;
      expect(Math.abs(Math.round(frame.pose.scaleX / step) * step - frame.pose.scaleX)).toBeLessThan(1e-6);
    }
  });

  it('supports perceptual bounce <-> dampingRatio conversion and enforces Effects zero-overshoot in sampleSpringCurve', () => {
    const zeta = bounceToDampingRatio(0.3);
    expect(zeta).toBeCloseTo(0.7, 2);
    expect(dampingRatioToBounce(zeta)).toBeCloseTo(0.3, 2);

    const effectsSample = sampleSpringCurve(
      { responseMs: 200, dampingRatio: 0.4, domain: 'effects' },
      24
    );
    expect(effectsSample.points.every((p) => p.value <= 1.0001)).toBe(true);
    expect(effectsSample.cssLinear.startsWith('linear(')).toBe(true);

    const spatialSample = sampleSpringCurve(
      { responseMs: 240, dampingRatio: 0.5, domain: 'spatial' },
      24
    );
    expect(spatialSample.points.some((p) => p.value > 1.05)).toBe(true);
  });

  it('caps total stagger delay within maxTotalStaggerMs and evaluates repeat damping, rubber-band, and loop waveforms', () => {
    const phase = { staggerMs: 40, maxTotalStaggerMs: 420, staggerCurve: 'easeOut' as const };
    const lastDelay20 = computeStaggerDelayMs(19, 20, phase);
    expect(lastDelay20).toBeLessThanOrEqual(420);
    const midDelay = computeStaggerDelayMs(5, 20, phase);
    expect(midDelay).toBeGreaterThan(0);
    expect(midDelay).toBeLessThan(lastDelay20);

    const fb = { factor: 0.35, minScale: 0.35 };
    const rep0 = computeRepeatDampingScale(0, fb);
    const rep5 = computeRepeatDampingScale(5, fb);
    expect(rep0).toBe(1);
    expect(rep5).toBeGreaterThanOrEqual(0.35);
    expect(rep5).toBeLessThan(0.5);

    const rbSmall = computeRubberBandOffset(40, 100, 0.35);
    const rbHuge = computeRubberBandOffset(2000, 100, 0.35);
    expect(rbSmall).toBeGreaterThan(0);
    expect(rbSmall).toBeLessThan(40);
    expect(rbHuge).toBeLessThan(100);

    const waveRest = evaluateLoopWaveform(1500, {
      periodMs: 1000,
      restIntervalMs: 1000,
      amplitude: 0.8,
      waveform: 'pulse',
      phaseOffsetMs: 0,
      reducedMotionFallback: 'static',
    });
    expect(waveRest).toBe(0);
  });

  it('deterministically evaluates motion.clip keyframes with restIntervalMs and compiles to CSS @keyframes + helper class', () => {
    const clip = {
      trigger: 'loop' as const,
      domain: 'spatial' as const,
      durationMs: 600,
      iterations: 0,
      restIntervalMs: 400,
      reducedFallback: 'static' as const,
      keyframes: [
        { at: 0, translateY: 0, opacity: 0.8 },
        { at: 0.5, translateY: -6, opacity: 1.0 },
        { at: 1, translateY: 0, opacity: 0.8 },
      ],
    };

    expect(resolveClipCycleMs(clip)).toBe(1000);

    const mid = evaluateMotionClip(300, clip);
    expect(mid.translateY).toBeCloseTo(-6, 3);
    expect(mid.opacity).toBeCloseTo(1.0, 3);

    // During rest window (600ms..1000ms), holds final keyframe
    const resting = evaluateMotionClip(800, clip);
    expect(resting.translateY).toBeCloseTo(0, 3);
    expect(resting.opacity).toBeCloseTo(0.8, 3);

    // Wraps seamlessly into second cycle at 1300ms
    const secondCycleMid = evaluateMotionClip(1300, clip);
    expect(secondCycleMid.translateY).toBeCloseTo(-6, 3);

    const compiled = compileMotionClipToCss('motion.clip.floatIdle', clip);
    expect(compiled.slug).toBe('float-idle');
    expect(compiled.keyframeName).toBe('gdt-clip-float-idle');
    expect(compiled.className).toBe('gdt-clip-float-idle');
    expect(compiled.css).toContain('@keyframes gdt-clip-float-idle');
    expect(compiled.css).toContain('.gdt-clip-float-idle');
    expect(compiled.css).toContain('var(--gdt-motion-clip-float-idle-duration, 1000ms)');
  });
});

