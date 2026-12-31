import { resolveRecipeTiming, type ResolvedDesignSystem } from '@gdt/core';
import {
  collectCrossedSynthTracks,
  computeStaggerDelayMs,
  evaluateMotionClip,
  evaluateRecipeAtTime,
  getRecipeTotalDurationMs,
  type EvaluatedPose,
} from '@gdt/director';
import { renderCanvasFxOverlay } from '@gdt/renderer-web';
import type { MotionClipValue, MotionPhaseValue, SituationRecipe } from '@gdt/schema';
import type { StudioContext } from '../../app/context.js';

/** Stage size scene clips are authored for; their covers are previewed as a miniature of it. */
export const CLIP_REFERENCE_STAGE = { width: 1920, height: 1080 } as const;
export const STAGGER_SAMPLE_COUNT = 4;

/** Travel beyond this leaves any preview box, so the clip is shown as a scaled full-stage cover. */
const COVER_TRAVEL_PX = 400;
const SETTLE_HOLD_MS = 260;
const HIDDEN_HOLD_MS = 600;
const RESTORE_FADE_MS = 180;
const HIDDEN_OPACITY = 0.05;

export type ClipCoverKind = 'full' | 'top' | 'bottom';

/** Which part of the stage a long-travel clip covers; undefined for ordinary element motion. */
export function resolveClipCover(clip: MotionClipValue): ClipCoverKind | undefined {
  const farthest = (values: Array<number | undefined>) =>
    values.reduce<number>((far, v = 0) => (Math.abs(v) > Math.abs(far) ? v : far), 0);
  const kfs = clip.keyframes ?? [];
  const x = farthest(kfs.map((kf) => kf.translateX));
  const y = farthest(kfs.map((kf) => kf.translateY));
  if (Math.max(Math.abs(x), Math.abs(y)) < COVER_TRAVEL_PX) return undefined;
  if (Math.abs(x) >= Math.abs(y)) return 'full';
  return y < 0 ? 'top' : 'bottom';
}

export function resolveRecipeStagger(
  recipe: SituationRecipe,
  ds: ResolvedDesignSystem
): MotionPhaseValue | undefined {
  const entry = recipe.staggerToken ? ds.tokens[recipe.staggerToken.slice(1, -1)] : undefined;
  return entry?.type === 'motion.phase' ? (entry.resolvedValue as MotionPhaseValue) : undefined;
}

interface PreviewRun {
  totalMs: number;
  holdMs: number;
  draw(elapsedMs: number): void;
  reset(): void;
}

const activeRuns = new WeakMap<HTMLElement, () => void>();

/** Plays one preview per element: a new run cancels the previous one, including its pending reset. */
function startPreview(el: HTMLElement, run: PreviewRun): void {
  activeRuns.get(el)?.();
  el.getAnimations({ subtree: true }).forEach((a) => a.cancel());
  const startedAt = performance.now();
  let settled = false;
  let raf = 0;
  const step = (now: number) => {
    // A Studio render replaces the sheet DOM, so a detached element ends its run
    if (!el.isConnected) return;
    const elapsed = Math.max(0, now - startedAt);
    if (!settled) run.draw(Math.min(elapsed, run.totalMs));
    settled = elapsed >= run.totalMs;
    if (elapsed < run.totalMs + run.holdMs) {
      raf = requestAnimationFrame(step);
    } else {
      activeRuns.delete(el);
      run.reset();
    }
  };
  raf = requestAnimationFrame(step);
  activeRuns.set(el, () => {
    cancelAnimationFrame(raf);
    run.reset();
  });
}

function clearSample(el: HTMLElement): void {
  for (const prop of ['transform', 'opacity', 'filter', 'box-shadow']) el.style.removeProperty(prop);
}

function fadeBackIn(el: HTMLElement): void {
  el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: RESTORE_FADE_MS });
}

function isReducedMotion(context: StudioContext): boolean {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced) context.showToast("시스템의 '동작 줄이기' 설정에 따라 움직임을 빼고 재생합니다.");
  return reduced;
}

/** Whole plays for one-shot clips; loops repeat a few full cycles with their rest included. */
function clipPreviewMs(clip: MotionClipValue): number {
  // Same floor as evaluateMotionClip
  const activeMs = Math.max(40, clip.durationMs);
  if (clip.iterations !== 0) return activeMs * Math.max(1, clip.iterations);
  const cycleMs = activeMs + Math.max(0, clip.restIntervalMs ?? 0);
  return cycleMs * (cycleMs > 2000 ? 2 : 3);
}

function playClip(context: StudioContext, path: string): void {
  const box = document.querySelector<HTMLElement>(`[data-clip-box="${CSS.escape(path)}"]`);
  const clip = context.state.ds.tokens[path]?.resolvedValue as MotionClipValue | undefined;
  const stage = box?.parentElement;
  if (!box || !stage || !clip) return;

  const motionScale = isReducedMotion(context) ? 0 : 1;
  const cover = resolveClipCover(clip);
  const scaleX = cover ? stage.clientWidth / CLIP_REFERENCE_STAGE.width : 1;
  const scaleY = cover ? stage.clientHeight / CLIP_REFERENCE_STAGE.height : 1;
  const sheen = box.querySelector<HTMLElement>('[data-clip-sheen]');

  const lastFrame = (clip.keyframes ?? []).reduce<MotionClipValue['keyframes'][number] | undefined>(
    (last, kf) => (!last || kf.at >= last.at ? kf : last),
    undefined
  );
  const endsAway =
    motionScale > 0 && Boolean(cover) && Boolean(lastFrame?.translateX || lastFrame?.translateY);
  const endsHidden = clip.iterations !== 0 && ((lastFrame?.opacity ?? 1) <= HIDDEN_OPACITY || endsAway);

  let finished = false;
  const totalMs = clipPreviewMs(clip);
  startPreview(box, {
    totalMs,
    holdMs: endsHidden ? HIDDEN_HOLD_MS : clip.iterations === 0 ? 0 : SETTLE_HOLD_MS,
    draw: (ms) => {
      finished = ms >= totalMs;
      const pose = evaluateMotionClip(ms, clip, motionScale);
      box.style.transform = `translate3d(${pose.translateX * scaleX}px, ${pose.translateY * scaleY}px, 0) scale(${pose.scaleX}, ${pose.scaleY}) rotate(${pose.rotateDeg}deg)`;
      box.style.opacity = String(pose.opacity);
      box.style.filter = `brightness(${pose.brightness})`;
      box.style.boxShadow =
        pose.glow > 0.02
          ? `0 0 ${Math.round(6 + pose.glow * 18)}px rgba(96, 165, 250, ${(pose.glow * 0.72).toFixed(2)})`
          : '';
      if (sheen) {
        sheen.style.left = `${pose.sheenProgress * 100}%`;
        sheen.style.opacity = motionScale > 0 ? '1' : '0';
      }
    },
    reset: () => {
      clearSample(box);
      sheen?.removeAttribute('style');
      if (finished && endsHidden) fadeBackIn(box);
    },
  });
  context.playSfx(clip.trigger === 'event' ? 'ui.press' : 'ui.hover', false);
}

/** Shrinks recipes whose travel or full-stage effects would not fit the small preview stage. */
function resolveRecipeScale(
  recipe: SituationRecipe,
  ds: ResolvedDesignSystem,
  stageW: number,
  stageH: number
): number {
  const samples = 24;
  const totalMs = getRecipeTotalDurationMs(recipe);
  let scale = 1;
  const fit = (roomPx: number, neededPx: number) => {
    if (neededPx > roomPx) scale = Math.min(scale, roomPx / neededPx);
  };
  for (let i = 0; i <= samples; i++) {
    const frame = evaluateRecipeAtTime(recipe, ds, (totalMs * i) / samples);
    fit(stageW / 2, Math.abs(frame.pose.x));
    fit(stageH / 2, Math.abs(frame.pose.y));
    for (const fx of frame.surfaceFx) {
      if (fx.fxKind === 'shockwaveRing') fit(stageH / 2, fx.radiusOrThicknessPx);
      if (fx.fxKind === 'letterbox') fit(stageH / 5, fx.radiusOrThicknessPx);
    }
    if (frame.flights.length > 0) fit(stageH, CLIP_REFERENCE_STAGE.height / 2);
  }
  return scale;
}

function playRecipe(context: StudioContext, recipeId: string): void {
  const { ds, registry } = context.state;
  const source = registry.recipes[recipeId];
  const stage = document.querySelector<HTMLElement>(`[data-recipe-stage="${CSS.escape(recipeId)}"]`);
  const group = stage?.querySelector<HTMLElement>('[data-recipe-items]');
  const canvas = stage?.querySelector<HTMLCanvasElement>('[data-recipe-fx]');
  const ctx = canvas?.getContext('2d');
  if (!source || !stage || !group || !canvas || !ctx) return;

  const recipe = resolveRecipeTiming(source, ds);
  const items = Array.from(group.querySelectorAll<HTMLElement>('[data-recipe-item]'));
  const reduced = isReducedMotion(context);
  const stagger = resolveRecipeStagger(recipe, ds);
  const delays = items.map((_, i) =>
    stagger && !reduced ? computeStaggerDelayMs(i, items.length, stagger) : 0
  );
  const recipeMs = getRecipeTotalDurationMs(recipe);

  const stageW = stage.clientWidth;
  const stageH = stage.clientHeight;
  const scale = resolveRecipeScale(recipe, ds, stageW, stageH);
  const badge = stage.querySelector<HTMLElement>('[data-recipe-scale]');
  if (badge) {
    badge.hidden = scale >= 1;
    badge.textContent = `${Math.round(scale * 100)}%로 축소해 표시`;
  }

  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(stageW * dpr);
  canvas.height = Math.round(stageH * dpr);
  const target = items[0];
  const targetBox = target && {
    x: target.offsetLeft / scale,
    y: target.offsetTop / scale,
    width: target.offsetWidth / scale,
    height: target.offsetHeight / scale,
  };

  const endsHidden = evaluateRecipeAtTime(recipe, ds, recipeMs).pose.opacity <= HIDDEN_OPACITY;

  const applyPose = (el: HTMLElement, pose: EvaluatedPose) => {
    el.style.opacity = String(pose.opacity);
    if (reduced) return;
    el.style.transform = `translate(${pose.x * scale}px, ${pose.y * scale}px) scale(${pose.scaleX}, ${pose.scaleY}) rotate(${pose.rotateDeg}deg)`;
  };

  let prevMs = -1;
  let finished = false;
  const totalMs = recipeMs + Math.max(0, ...delays);
  startPreview(stage, {
    totalMs,
    holdMs: endsHidden ? HIDDEN_HOLD_MS : SETTLE_HOLD_MS,
    draw: (ms) => {
      finished = ms >= totalMs;
      const lead = evaluateRecipeAtTime(recipe, ds, ms);
      items.forEach((el, i) => {
        // Each item plays the whole recipe on its own clock; the evaluator clamps it to start and end
        applyPose(el, evaluateRecipeAtTime(recipe, ds, ms - (delays[i] ?? 0)).pose);
      });
      if (!reduced) {
        const { offsetX, offsetY, angleDeg } = lead.shake;
        group.style.transform = `translate(${offsetX * scale}px, ${offsetY * scale}px) rotate(${angleDeg}deg)`;
        // Effects are drawn for the first item only: the overlay renderer clears the canvas per frame
        ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
        renderCanvasFxOverlay(ctx, stageW / scale, stageH / scale, lead, targetBox);
      }
      for (const trk of collectCrossedSynthTracks(recipe, prevMs, ms)) context.playSfx(trk.soundEventId);
      prevMs = ms;
    },
    reset: () => {
      clearSample(group);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const el of items) {
        clearSample(el);
        if (finished && endsHidden) fadeBackIn(el);
      }
    },
  });
}

export function handleMotionPreviewClick(context: StudioContext, btn: HTMLElement): boolean {
  if (btn.dataset.replayClip) {
    playClip(context, btn.dataset.replayClip);
    return true;
  }
  if (btn.dataset.playRecipe) {
    playRecipe(context, btn.dataset.playRecipe);
    return true;
  }
  return false;
}
