/**
 * @gdt/director — Deterministic MasterClock & Spatiotemporal Replay Controller
 * Powers instant Freeze (Space / F / Alt+Click), ±16.67ms frame stepping, loop ranges [t0..t1],
 * Before/After A/B replay comparisons, and a 5-second rolling history buffer.
 */

import { resolveRecipeTiming, type ResolvedDesignSystem } from '@gdt/core';
import type { SituationRecipe, SynthTrack } from '@gdt/schema';
import {
  collectCrossedSynthTracks,
  evaluateRecipeAtTime,
  getRecipeTotalDurationMs,
  type EvaluatedRecipeFrame,
} from './evaluator.js';

export interface ReplayHistoryEntry {
  realTimestampMs: number;
  recipeId: string;
  targetNodeId?: string;
  timeMs: number;
  seed: number;
}

export interface MasterClockState {
  recipe: SituationRecipe | null;
  targetNodeId?: string;
  seed: number;
  currentTimeMs: number;
  totalDurationMs: number;
  playing: boolean;
  playbackRate: number;
  loop: boolean;
  loopRange: [number, number] | null;
  frame: EvaluatedRecipeFrame | null;
}

export type ClockListener = (state: MasterClockState, crossedSynthTracks: SynthTrack[]) => void;

export class MasterClock {
  private ds: ResolvedDesignSystem;
  private recipe: SituationRecipe | null = null;
  /** `recipe` with token-bound timing resolved against `ds` */
  private timedRecipe: SituationRecipe | null = null;
  private targetNodeId?: string;
  private seed = 101;
  private currentTimeMs = 0;
  private totalDurationMs = 1000;
  private playing = false;
  private playbackRate = 1.0;
  private loop = false;
  private loopRange: [number, number] | null = null;
  private lastEvaluatedFrame: EvaluatedRecipeFrame | null = null;
  private listeners = new Set<ClockListener>();
  private replayHistory: ReplayHistoryEntry[] = [];
  private readonly maxHistoryMs = 5000;

  constructor(ds: ResolvedDesignSystem) {
    this.ds = ds;
  }

  public setDesignSystem(ds: ResolvedDesignSystem): void {
    this.ds = ds;
    if (this.recipe) {
      this.resolveTiming(this.recipe);
      this.currentTimeMs = Math.min(this.currentTimeMs, this.totalDurationMs);
      if (this.loopRange) {
        const [a, b] = this.loopRange;
        const end = Math.min(b, this.totalDurationMs);
        this.loopRange = [Math.min(a, Math.max(0, end - 16)), end];
      }
    }
    this.recomputeAndNotify([]);
  }

  public subscribe(listener: ClockListener): () => void {
    this.listeners.add(listener);
    listener(this.getState(), []);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getState(): MasterClockState {
    return {
      recipe: this.recipe,
      targetNodeId: this.targetNodeId,
      seed: this.seed,
      currentTimeMs: this.currentTimeMs,
      totalDurationMs: this.totalDurationMs,
      playing: this.playing,
      playbackRate: this.playbackRate,
      loop: this.loop,
      loopRange: this.loopRange ? [...this.loopRange] : null,
      frame: this.lastEvaluatedFrame,
    };
  }

  /** Triggers a SituationRecipe deterministically from t=0ms */
  public triggerRecipe(
    recipe: SituationRecipe,
    options?: { targetNodeId?: string; seed?: number; autoPlay?: boolean; loop?: boolean }
  ): void {
    this.recipe = recipe;
    this.targetNodeId = options?.targetNodeId;
    this.seed = options?.seed ?? recipe.defaultSeed;
    const timed = this.resolveTiming(recipe);
    this.currentTimeMs = 0;
    this.loopRange = null;
    this.loop = options?.loop ?? false;
    this.playing = options?.autoPlay ?? true;

    const initialSynths = this.playing ? collectCrossedSynthTracks(timed, -1, 0) : [];
    this.recomputeAndNotify(initialSynths);
  }

  /** Instant Freeze — halts playback while preserving exact particle/shake/flash pose on screen */
  public freeze(): void {
    if (!this.playing) return;
    this.playing = false;
    this.recomputeAndNotify([]);
  }

  public play(): void {
    if (!this.timedRecipe) return;
    const endBound = this.loopRange ? this.loopRange[1] : this.totalDurationMs;
    const startBound = this.loopRange ? this.loopRange[0] : 0;
    let initialSynths: SynthTrack[] = [];
    if (this.currentTimeMs >= endBound - 0.5) {
      this.currentTimeMs = startBound;
      if (startBound === 0) {
        initialSynths = collectCrossedSynthTracks(this.timedRecipe, -1, 0);
      }
    }
    this.playing = true;
    this.recomputeAndNotify(initialSynths);
  }

  public togglePlay(): void {
    if (this.playing) this.freeze();
    else this.play();
  }

  public setPlaybackRate(rate: number): void {
    this.playbackRate = Math.max(0.05, Math.min(2.5, rate));
    this.recomputeAndNotify([]);
  }

  public setLoop(loop: boolean): void {
    this.loop = loop;
    this.recomputeAndNotify([]);
  }

  public setLoopRange(range: [number, number] | null): void {
    if (!range) {
      this.loopRange = null;
    } else {
      const a = Math.max(0, Math.min(this.totalDurationMs, Math.min(range[0], range[1])));
      const b = Math.max(a + 16, Math.min(this.totalDurationMs, Math.max(range[0], range[1])));
      this.loopRange = [a, b];
      this.loop = true;
      if (this.currentTimeMs < a || this.currentTimeMs > b) {
        this.currentTimeMs = a;
      }
    }
    this.recomputeAndNotify([]);
  }

  /** Scrubs to any arbitrary millisecond forward or backward with deterministic re-evaluation */
  public scrubTo(timeMs: number, pause = true): void {
    if (pause) this.playing = false;
    this.currentTimeMs = Math.max(0, Math.min(this.totalDurationMs, timeMs));
    this.recomputeAndNotify([]);
  }

  /** Frame-exact stepping (default 60fps = 16.667ms per frame) */
  public stepFrames(deltaFrames: number, frameDurationMs = 1000 / 60): void {
    this.playing = false;
    this.scrubTo(this.currentTimeMs + deltaFrames * frameDurationMs, true);
  }

  /** Rewinds using the 5-second rolling history buffer when user presses Freeze slightly after peak */
  public rewindRealMs(deltaRealMs: number, nowRealMs = performance.now()): boolean {
    if (this.replayHistory.length === 0) return false;
    const targetReal = nowRealMs - deltaRealMs;
    let best = this.replayHistory[0]!;
    for (const entry of this.replayHistory) {
      if (Math.abs(entry.realTimestampMs - targetReal) < Math.abs(best.realTimestampMs - targetReal)) {
        best = entry;
      }
    }
    this.playing = false;
    this.seed = best.seed;
    this.targetNodeId = best.targetNodeId;
    this.currentTimeMs = best.timeMs;
    this.recomputeAndNotify([]);
    return true;
  }

  /** Advances clock from requestAnimationFrame or headless test harness */
  public tick(deltaRealMs: number, nowRealMs = performance.now()): EvaluatedRecipeFrame | null {
    if (!this.playing || !this.timedRecipe) {
      return this.lastEvaluatedFrame;
    }

    const startBound = this.loopRange ? this.loopRange[0] : 0;
    const endBound = this.loopRange ? this.loopRange[1] : this.totalDurationMs;

    const prevMs = this.currentTimeMs;
    const scaledDelta = Math.max(0, Math.min(100, deltaRealMs)) * this.playbackRate;
    let nextMs = prevMs + scaledDelta;
    let synths: SynthTrack[] = [];

    if (nextMs >= endBound) {
      synths = collectCrossedSynthTracks(this.timedRecipe, prevMs, endBound);
      if (this.loop) {
        nextMs = startBound + ((nextMs - startBound) % Math.max(16, endBound - startBound));
        const wrapSynths = collectCrossedSynthTracks(
          this.timedRecipe,
          startBound === 0 ? -1 : startBound,
          nextMs
        );
        synths = [...synths, ...wrapSynths];
      } else {
        nextMs = endBound;
        this.playing = false;
      }
    } else {
      synths = collectCrossedSynthTracks(this.timedRecipe, prevMs, nextMs);
    }

    this.currentTimeMs = nextMs;
    this.recordHistory(nowRealMs);
    this.recomputeAndNotify(synths);
    return this.lastEvaluatedFrame;
  }

  private resolveTiming(recipe: SituationRecipe): SituationRecipe {
    this.timedRecipe = resolveRecipeTiming(recipe, this.ds);
    this.totalDurationMs = getRecipeTotalDurationMs(this.timedRecipe);
    return this.timedRecipe;
  }

  private recordHistory(nowRealMs: number): void {
    if (!this.recipe) return;
    this.replayHistory.push({
      realTimestampMs: nowRealMs,
      recipeId: this.recipe.id,
      targetNodeId: this.targetNodeId,
      timeMs: this.currentTimeMs,
      seed: this.seed,
    });
    const cutoff = nowRealMs - this.maxHistoryMs;
    while (this.replayHistory.length > 0 && this.replayHistory[0]!.realTimestampMs < cutoff) {
      this.replayHistory.shift();
    }
  }

  private recomputeAndNotify(crossedSynthTracks: SynthTrack[]): void {
    this.lastEvaluatedFrame = this.timedRecipe
      ? evaluateRecipeAtTime(this.timedRecipe, this.ds, this.currentTimeMs, this.seed)
      : null;
    const state = this.getState();
    for (const listener of this.listeners) {
      listener(state, crossedSynthTracks);
    }
  }
}
