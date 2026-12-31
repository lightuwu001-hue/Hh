import {
  computeRepeatDampingScale,
  computeRubberBandOffset,
  computeStaggerDelayMs,
  sampleSpringCurve,
} from '@gdt/director';
import type {
  MotionAccessibilityValue,
  MotionFeedbackValue,
  MotionInputProfileValue,
  MotionTransitionValue,
  SpringPhysicsValue,
  StaggerCurveKind,
} from '@gdt/schema';
import type { StudioContext } from '../../app/context.js';
import { bindPartDemos } from './part-demos-handlers.js';
import type { LabInputModality, LabMotionScheme, LabMotionTier } from './state.js';
import { createTokenPanelController } from './token-panel-handlers.js';

const TAB_NOTES: Record<string, string> = {
  catA: '카테고리 A · 활성 항목 12건 (연속 클릭 시 즉시 방향 선회)',
  catB: '카테고리 B · 보조 항목 8건 (중첩 교차 전환)',
  catC: '카테고리 C · 전체 항목 24건 (입력 차단 없음)',
};

export function bindPlaygroundEvents({ root, state, playSfx, render, showToast }: StudioContext): void {
  const tokenPanel = createTokenPanelController({ root, state, render });
  const repeatTimestamps: number[] = [];
  let activeHoldRaf = 0;
  let activeHoldBtn: HTMLElement | null = null;
  let rubberDrag: {
    track: HTMLElement;
    pill: HTMLElement;
    out: HTMLElement | null;
    startX: number;
    coeff: number;
    pointerId: number;
    lastOffset: number;
  } | null = null;

  function getMotionEnv() {
    const tier = state.pg.motionTier;
    const modality = state.pg.inputModality;
    const scheme = state.pg.motionScheme;
    const a11y = (state.ds.tokens['motion.accessibility.policy']?.resolvedValue as
      | MotionAccessibilityValue
      | undefined) ?? {
      defaultTier: 'full',
      reducedMotionScale: 0.12,
      reducedCrossfadeMs: 150,
      pauseAutonomousLoops: true,
      maxFlashHz: 3.0,
      maxTotalStaggerMs: 500,
      maxProductiveDurationMs: 260,
    };
    const inputProfile = (state.ds.tokens[`motion.input.${modality}`]?.resolvedValue as
      | MotionInputProfileValue
      | undefined) ?? {
      modality,
      motionScale: 1,
      hoverWeight: 1,
      focusTravelMs: 140,
      pressScaleWeight: 1,
      focusTravelSpring: { responseMs: 180, dampingRatio: 0.9 },
    };
    const schemeSpring = (state.ds.tokens[
      scheme === 'expressive' ? 'motion.spring.expressive' : 'motion.spring.productive'
    ]?.resolvedValue as SpringPhysicsValue | undefined) ?? {
      responseMs: scheme === 'expressive' ? 320 : 180,
      dampingRatio: scheme === 'expressive' ? 0.7 : 0.9,
      domain: 'spatial',
      scheme,
    };
    const spatialScale =
      tier === 'off'
        ? 0
        : tier === 'reduced'
          ? a11y.reducedMotionScale
          : inputProfile.motionScale;
    const durScale = tier === 'off' ? 0 : tier === 'reduced' ? 0.65 : scheme === 'expressive' ? 1.15 : 0.92;
    return { tier, modality, scheme, a11y, inputProfile, schemeSpring, spatialScale, durScale };
  }

  function resolveTransitionSprings(tr: MotionTransitionValue | undefined) {
    const spSpatial =
      tr && typeof tr.spatialSpring === 'object'
        ? tr.spatialSpring
        : ((state.ds.tokens['motion.spring.spatialDefault']?.resolvedValue as SpringPhysicsValue | undefined) ?? {
            responseMs: 260,
            dampingRatio: 0.85,
          });
    const spEffects =
      tr && typeof tr.effectsSpring === 'object'
        ? tr.effectsSpring
        : ((state.ds.tokens['motion.spring.effectsDefault']?.resolvedValue as SpringPhysicsValue | undefined) ?? {
            responseMs: 180,
            dampingRatio: 1.0,
            domain: 'effects',
          });
    return { spSpatial, spEffects };
  }

  function moveFocusRingToSlot(stage: HTMLElement, slot: HTMLElement, animate: boolean): void {
    const ring = stage.querySelector<HTMLElement>('[data-lab-focus-ring]');
    if (!ring) return;
    const env = getMotionEnv();
    const x = slot.offsetLeft - 3;
    const y = slot.offsetTop - 3;
    const w = slot.offsetWidth + 6;
    const h = slot.offsetHeight + 6;

    ring.style.opacity = '1';
    ring.style.width = `${w}px`;
    ring.style.height = `${h}px`;

    const travelMs =
      env.tier === 'off'
        ? 0
        : env.tier === 'reduced'
          ? 0
          : env.inputProfile.focusTravelMs;

    if (!animate || travelMs <= 0) {
      ring.getAnimations().forEach((a) => a.cancel());
      ring.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      return;
    }

    const prevTransform = getComputedStyle(ring).transform;
    const sp =
      typeof env.inputProfile.focusTravelSpring === 'object'
        ? env.inputProfile.focusTravelSpring
        : env.schemeSpring;
    const sampled = sampleSpringCurve(sp, 20);
    ring.getAnimations().forEach((a) => a.cancel());
    const targetTransform = `translate3d(${x}px, ${y}px, 0)`;
    ring.animate(
      [
        { transform: prevTransform && prevTransform !== 'none' ? prevTransform : targetTransform },
        { transform: targetTransform },
      ],
      {
        duration: Math.max(80, Math.round((travelMs + sampled.durationMs) * 0.5)),
        easing: sampled.cssLinear,
        fill: 'forwards',
      }
    );
    ring.style.transform = targetTransform;
  }

  function animateNumericCounter(
    labelEl: HTMLElement,
    fromVal: number,
    toVal: number,
    durationMs: number,
    maxUpdateHz: number
  ): void {
    const env = getMotionEnv();
    labelEl.dataset.gaugeVal = String(toVal);
    if (env.tier === 'off' || durationMs <= 0) {
      labelEl.textContent = `${Math.round(toVal).toLocaleString()} / 1,000`;
      return;
    }
    const minIntervalMs = maxUpdateHz > 0 ? 1000 / maxUpdateHz : 0;
    const start = performance.now();
    let lastDraw = 0;

    const tick = (now: number) => {
      const elapsed = now - start;
      const t = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      if (t >= 1 || now - lastDraw >= minIntervalMs) {
        lastDraw = now;
        const val = Math.round(fromVal + (toVal - fromVal) * eased);
        labelEl.textContent = `${val.toLocaleString()} / 1,000`;
      }
      if (t < 1) {
        requestAnimationFrame(tick);
      }
    };
    requestAnimationFrame(tick);
  }

  function closeLiveModal(shell: HTMLElement, confirm: boolean): void {
    const backdrop = shell.querySelector<HTMLElement>('[data-lab-modal-backdrop]');
    const box = shell.querySelector<HTMLElement>('[data-lab-modal-box]');
    if (!backdrop || !box || backdrop.hidden) return;
    const env = getMotionEnv();
    playSfx(confirm ? 'ui.confirmMajor' : 'ui.modalClose', false);
    if (env.tier === 'off') {
      backdrop.hidden = true;
      return;
    }
    const dur =
      env.tier === 'reduced'
        ? env.a11y.reducedCrossfadeMs
        : Math.max(60, Math.round(Number(box.dataset.outDur ?? 180) * env.durScale));
    const y = Number(box.dataset.outY ?? 10) * env.spatialScale;
    const sc = 1 - (1 - Number(box.dataset.outScale ?? 0.95)) * env.spatialScale;
    const ease = box.dataset.outEase || 'ease-in';
    backdrop.animate([{ opacity: 1 }, { opacity: 0 }], { duration: dur, easing: 'ease-out', fill: 'forwards' });
    const anim = box.animate(
      [
        { opacity: 1, transform: 'translateY(0px) scale(1)' },
        { opacity: 0, transform: `translateY(${y.toFixed(1)}px) scale(${sc.toFixed(3)})` },
      ],
      { duration: dur, easing: ease, fill: 'forwards' }
    );
    anim.onfinish = () => {
      backdrop.hidden = true;
      backdrop.getAnimations().forEach((a) => a.cancel());
      box.getAnimations().forEach((a) => a.cancel());
    };
  }

  function cancelHold(btn: HTMLElement, completed: boolean): void {
    if (activeHoldRaf) {
      cancelAnimationFrame(activeHoldRaf);
      activeHoldRaf = 0;
    }
    const fill = btn.querySelector<HTMLElement>('[data-lab-hold-fill]');
    const label = btn.querySelector<HTMLElement>('[data-lab-hold-label]');
    const dur = Number(btn.dataset.holdDur ?? 720);
    const rollback = Number(btn.dataset.holdRollback ?? 200);
    btn.classList.remove('is-holding');
    if (!completed && fill) {
      const curWidth = parseFloat(fill.style.width) || 0;
      if (curWidth > 1) {
        playSfx('ui.cancel', false);
      }
      fill.style.transition = `width ${rollback}ms ease-out`;
      fill.style.width = '0%';
      if (label) label.textContent = `길게 눌러 확정 (${dur}ms)`;
    }
    activeHoldBtn = null;
  }

  // Pointer events for Hold-to-Confirm and Soft Boundary Rubber-Band
  root.addEventListener('pointerdown', (event) => {
    const target = event.target as HTMLElement | null;
    if (!target) return;

    const holdBtn = target.closest<HTMLElement>('[data-lab-hold-btn]');
    if (holdBtn) {
      event.stopPropagation();
      if (activeHoldBtn) cancelHold(activeHoldBtn, false);
      activeHoldBtn = holdBtn;
      const fill = holdBtn.querySelector<HTMLElement>('[data-lab-hold-fill]');
      const label = holdBtn.querySelector<HTMLElement>('[data-lab-hold-label]');
      const holdDur = Math.max(200, Number(holdBtn.dataset.holdDur ?? 720));
      const start = performance.now();
      holdBtn.classList.add('is-holding');
      holdBtn.classList.remove('is-confirmed');
      if (fill) {
        fill.style.transition = 'none';
        fill.style.width = '0%';
      }
      playSfx('ui.press', false);

      const step = (now: number) => {
        if (activeHoldBtn !== holdBtn) return;
        const pct = Math.min(1, (now - start) / holdDur);
        if (fill) fill.style.width = `${(pct * 100).toFixed(1)}%`;
        if (label) label.textContent = pct < 1 ? `확정 진행 중 ${Math.round(pct * 100)}%` : '확정 완료!';
        if (pct < 1) {
          activeHoldRaf = requestAnimationFrame(step);
        } else {
          holdBtn.classList.add('is-confirmed');
          cancelHold(holdBtn, true);
          playSfx('ui.confirmMajor', false);
          showToast('Hold-to-Confirm 확정 동작이 안전하게 완료되었습니다.');
          window.setTimeout(() => {
            holdBtn.classList.remove('is-confirmed');
            if (fill) {
              fill.style.transition = 'width 180ms ease-out';
              fill.style.width = '0%';
            }
            if (label) label.textContent = `길게 눌러 확정 (${holdDur}ms)`;
          }, 900);
        }
      };
      activeHoldRaf = requestAnimationFrame(step);
      return;
    }

    const rubberTrack = target.closest<HTMLElement>('[data-lab-rubber-track]');
    if (rubberTrack) {
      const pill = rubberTrack.querySelector<HTMLElement>('[data-lab-rubber-pill]');
      const out = rubberTrack.querySelector<HTMLElement>('[data-lab-rubber-out]');
      if (!pill) return;
      event.stopPropagation();
      pill.getAnimations().forEach((a) => a.cancel());
      rubberTrack.setPointerCapture?.(event.pointerId);
      rubberDrag = {
        track: rubberTrack,
        pill,
        out,
        startX: event.clientX,
        coeff: Number(rubberTrack.dataset.rubberCoeff ?? 0.35),
        pointerId: event.pointerId,
        lastOffset: 0,
      };
    }
  });

  window.addEventListener('pointermove', (event) => {
    if (!rubberDrag || event.pointerId !== rubberDrag.pointerId) return;
    const rawDx = event.clientX - rubberDrag.startX;
    const sign = rawDx < 0 ? -1 : 1;
    const env = getMotionEnv();
    const damped = sign * computeRubberBandOffset(Math.abs(rawDx), 96, rubberDrag.coeff) * Math.max(0.25, env.spatialScale);
    rubberDrag.lastOffset = damped;
    rubberDrag.pill.style.transform = `translateX(${damped.toFixed(1)}px)`;
    if (rubberDrag.out) {
      rubberDrag.out.textContent = `${damped >= 0 ? '+' : ''}${Math.round(damped)}px (입력 ${Math.round(rawDx)}px)`;
    }
  });

  const endPointerInteractions = (event: PointerEvent) => {
    if (activeHoldBtn) {
      cancelHold(activeHoldBtn, false);
    }
    if (rubberDrag && event.pointerId === rubberDrag.pointerId) {
      const { pill, out, lastOffset } = rubberDrag;
      rubberDrag = null;
      const env = getMotionEnv();
      const sp = (state.ds.tokens['motion.spring.spatialFast']?.resolvedValue as SpringPhysicsValue | undefined) ?? {
        responseMs: 180,
        dampingRatio: 0.85,
      };
      const sampled = sampleSpringCurve(sp, 20);
      pill.style.transform = 'translateX(0px)';
      if (env.tier !== 'off' && Math.abs(lastOffset) > 1) {
        pill.animate(
          [
            { transform: `translateX(${lastOffset.toFixed(1)}px)` },
            { transform: 'translateX(0px)' },
          ],
          {
            duration: env.tier === 'reduced' ? env.a11y.reducedCrossfadeMs : sampled.durationMs,
            easing: env.tier === 'reduced' ? 'ease-out' : sampled.cssLinear,
          }
        );
      }
      if (out) out.textContent = '0px';
      playSfx('ui.sliderTick', false);
    }
  };

  window.addEventListener('pointerup', endPointerInteractions);
  window.addEventListener('pointercancel', endPointerInteractions);

  root.addEventListener('click', (event) => {
    const target = event.target as HTMLElement | null;
    if (!target) return;
    const shell = target.closest<HTMLElement>('.gdt-pg-shell');
    if (!shell) return;

    // UX Motion Environment Bar controls
    const tierBtn = target.closest<HTMLElement>('[data-lab-env-tier]');
    if (tierBtn?.dataset.labEnvTier) {
      state.pg.motionTier = tierBtn.dataset.labEnvTier as LabMotionTier;
      playSfx('ui.press', false);
      render();
      return;
    }

    if (target.closest('[data-lab-env-loops]')) {
      state.pg.loopsPaused = !state.pg.loopsPaused;
      playSfx(state.pg.loopsPaused ? 'ui.toggleOff' : 'ui.toggle', false);
      render();
      return;
    }

    const inputBtn = target.closest<HTMLElement>('[data-lab-env-input]');
    if (inputBtn?.dataset.labEnvInput) {
      state.pg.inputModality = inputBtn.dataset.labEnvInput as LabInputModality;
      playSfx('ui.tabSwitch', false);
      render();
      return;
    }

    const schemeBtn = target.closest<HTMLElement>('[data-lab-env-scheme]');
    if (schemeBtn?.dataset.labEnvScheme) {
      state.pg.motionScheme = schemeBtn.dataset.labEnvScheme as LabMotionScheme;
      playSfx('ui.tabSwitch', false);
      render();
      return;
    }

    // Repeat Damping test button
    const repeatBtn = target.closest<HTMLElement>('[data-lab-repeat-btn]');
    if (repeatBtn) {
      event.stopPropagation();
      const now = performance.now();
      const winMs = Number(repeatBtn.dataset.repeatWindow ?? 1200);
      const decay = Number(repeatBtn.dataset.repeatDecay ?? 0.65);
      const minScale = Number(repeatBtn.dataset.repeatMin ?? 0.35);
      while (repeatTimestamps.length > 0 && now - repeatTimestamps[0]! > winMs) {
        repeatTimestamps.shift();
      }
      const recentCount = repeatTimestamps.length;
      repeatTimestamps.push(now);
      const scale = computeRepeatDampingScale(recentCount, { factor: decay, minScale });
      const badge = repeatBtn.querySelector<HTMLElement>('[data-lab-repeat-badge]');
      if (badge) badge.textContent = `${Math.round(scale * 100)}%`;

      const env = getMotionEnv();
      if (env.tier !== 'off') {
        const kick = 1 + 0.1 * scale * env.spatialScale;
        repeatBtn.getAnimations().forEach((a) => a.cancel());
        repeatBtn.animate(
          [
            { transform: 'scale(1)' },
            { transform: `scale(${kick.toFixed(3)})` },
            { transform: 'scale(1)' },
          ],
          { duration: Math.max(90, Math.round(180 * scale)), easing: 'ease-out' }
        );
      }
      playSfx('ui.press', false);
      return;
    }

    // Skeleton -> Live Content Crossfade toggle
    if (target.closest('[data-lab-skeleton-toggle]')) {
      event.stopPropagation();
      state.pg.loadingSkeleton = !state.pg.loadingSkeleton;
      playSfx(state.pg.loadingSkeleton ? 'ui.toggleOff' : 'ui.toggle', false);
      render();
      const env = getMotionEnv();
      if (!state.pg.loadingSkeleton && env.tier !== 'off') {
        const fbLoad = state.ds.tokens['motion.feedback.loadingCrossfade']?.resolvedValue as
          | MotionFeedbackValue
          | undefined;
        const stage = root.querySelector<HTMLElement>('[data-lab-gauge-stage]');
        if (stage) {
          stage.animate([{ opacity: 0.35 }, { opacity: 1 }], {
            duration: env.tier === 'reduced' ? env.a11y.reducedCrossfadeMs : (fbLoad?.durationMs ?? 200),
            easing: 'ease-out',
          });
        }
      }
      return;
    }

    // Slot count 6 <-> 12 toggle
    if (target.closest('[data-lab-slot-count]')) {
      event.stopPropagation();
      state.pg.slotCount = state.pg.slotCount === 6 ? 12 : 6;
      playSfx('ui.press', false);
      render();
      return;
    }

    // Hierarchical Push / Back demo
    const pushBtn = target.closest<HTMLButtonElement>('[data-lab-push-toggle]');
    if (pushBtn) {
      event.stopPropagation();
      const stage = pushBtn.closest('.g-topo-demo-card')?.querySelector<HTMLElement>('[data-lab-push-stage]');
      const rootLayer = stage?.querySelector<HTMLElement>('[data-lab-push-root]');
      const detailLayer = stage?.querySelector<HTMLElement>('[data-lab-push-detail]');
      if (stage && rootLayer && detailLayer) {
        const isPushed = stage.dataset.labPushStage === '1';
        const nextPushed = !isPushed;
        stage.dataset.labPushStage = nextPushed ? '1' : '0';
        pushBtn.textContent = nextPushed ? '← 상위 복귀' : '상세 진입 →';
        const env = getMotionEnv();
        const tr = state.ds.tokens['motion.transition.hierarchicalPush']?.resolvedValue as
          | MotionTransitionValue
          | undefined;
        const { spSpatial, spEffects } = resolveTransitionSprings(tr);
        const spatialSample = sampleSpringCurve(spSpatial, 18);
        const effectsSample = sampleSpringCurve(spEffects, 14);
        const travel = (tr?.travelPx ?? 32) * env.spatialScale;
        const sc = 1 - (1 - (tr?.scaleDelta ?? 0.96)) * env.spatialScale;

        rootLayer.getAnimations().forEach((a) => a.cancel());
        detailLayer.getAnimations().forEach((a) => a.cancel());

        if (nextPushed) {
          detailLayer.hidden = false;
          if (env.tier !== 'off') {
            rootLayer.animate(
              [
                { opacity: 1, transform: 'translateX(0px) scale(1)' },
                { opacity: 0.35, transform: `translateX(-${(travel * 0.5).toFixed(1)}px) scale(${sc.toFixed(3)})` },
              ],
              { duration: env.tier === 'reduced' ? env.a11y.reducedCrossfadeMs : effectsSample.durationMs, easing: effectsSample.cssLinear, fill: 'forwards' }
            );
            detailLayer.animate(
              [
                { opacity: 0, transform: `translateX(${travel.toFixed(1)}px)` },
                { opacity: 1, transform: 'translateX(0px)' },
              ],
              { duration: env.tier === 'reduced' ? env.a11y.reducedCrossfadeMs : spatialSample.durationMs, easing: env.tier === 'reduced' ? 'ease-out' : spatialSample.cssLinear, fill: 'both' }
            );
          }
          playSfx('ui.tabSwitch', false);
        } else {
          if (env.tier === 'off') {
            detailLayer.hidden = true;
            rootLayer.style.opacity = '1';
            rootLayer.style.transform = 'none';
          } else {
            rootLayer.animate(
              [
                { opacity: 0.35, transform: `translateX(-${(travel * 0.5).toFixed(1)}px) scale(${sc.toFixed(3)})` },
                { opacity: 1, transform: 'translateX(0px) scale(1)' },
              ],
              { duration: env.tier === 'reduced' ? env.a11y.reducedCrossfadeMs : spatialSample.durationMs, easing: spatialSample.cssLinear, fill: 'forwards' }
            );
            const anim = detailLayer.animate(
              [
                { opacity: 1, transform: 'translateX(0px)' },
                { opacity: 0, transform: `translateX(${travel.toFixed(1)}px)` },
              ],
              { duration: env.tier === 'reduced' ? env.a11y.reducedCrossfadeMs : Math.round(effectsSample.durationMs * 0.9), easing: effectsSample.cssLinear, fill: 'forwards' }
            );
            anim.onfinish = () => {
              detailLayer.hidden = true;
            };
          }
          playSfx('ui.cancel', false);
        }
      }
      return;
    }

    // Shared Container Expand / Collapse demo
    const sharedBtn = target.closest<HTMLButtonElement>('[data-lab-shared-toggle]');
    if (sharedBtn) {
      event.stopPropagation();
      const box = sharedBtn.closest('.g-topo-demo-card')?.querySelector<HTMLElement>('[data-lab-shared-box]');
      if (box) {
        const nextExpanded = box.dataset.labSharedBox !== 'expanded';
        box.dataset.labSharedBox = nextExpanded ? 'expanded' : 'collapsed';
        box.classList.toggle('is-expanded', nextExpanded);
        const env = getMotionEnv();
        if (env.tier !== 'off') {
          const tr = state.ds.tokens['motion.transition.sharedContainer']?.resolvedValue as
            | MotionTransitionValue
            | undefined;
          const { spSpatial } = resolveTransitionSprings(tr);
          const sampled = sampleSpringCurve(spSpatial, 20);
          box.getAnimations().forEach((a) => a.cancel());
          const scFrom = nextExpanded ? 0.94 : 1.04;
          box.animate(
            [
              { transform: `scale(${(1 + (scFrom - 1) * env.spatialScale).toFixed(3)})`, opacity: 0.85 },
              { transform: 'scale(1)', opacity: 1 },
            ],
            {
              duration: env.tier === 'reduced' ? env.a11y.reducedCrossfadeMs : sampled.durationMs,
              easing: env.tier === 'reduced' ? 'ease-out' : sampled.cssLinear,
            }
          );
        }
        playSfx(nextExpanded ? 'ui.modalOpen' : 'ui.modalClose', false);
      }
      return;
    }

    // Live modal close / backdrop click
    const closeModalBtn = target.closest<HTMLElement>('[data-lab-close-modal]');
    if (closeModalBtn) {
      closeLiveModal(shell, closeModalBtn.dataset.labCloseModal === 'confirm');
      return;
    }
    if (target.matches('[data-lab-modal-backdrop]')) {
      closeLiveModal(shell, false);
      return;
    }

    // Live modal open (L3 Modal + scrim.medium + motion.in.modal + ui.modalOpen)
    if (target.closest('[data-lab-open-modal]')) {
      event.stopPropagation();
      const backdrop = shell.querySelector<HTMLElement>('[data-lab-modal-backdrop]');
      const box = shell.querySelector<HTMLElement>('[data-lab-modal-box]');
      if (backdrop && box) {
        const env = getMotionEnv();
        backdrop.hidden = false;
        backdrop.getAnimations().forEach((a) => a.cancel());
        box.getAnimations().forEach((a) => a.cancel());
        if (env.tier !== 'off') {
          const dur =
            env.tier === 'reduced'
              ? env.a11y.reducedCrossfadeMs
              : Math.max(60, Math.round(Number(box.dataset.inDur ?? 260) * env.durScale));
          const y = Number(box.dataset.inY ?? 16) * env.spatialScale;
          const sc = 1 - (1 - Number(box.dataset.inScale ?? 0.94)) * env.spatialScale;
          const ease = box.dataset.inEase || 'ease-out';
          backdrop.animate([{ opacity: 0 }, { opacity: 1 }], { duration: Math.round(dur * 0.8), easing: 'ease-out', fill: 'both' });
          box.animate(
            [
              { opacity: 0, transform: `translateY(${y.toFixed(1)}px) scale(${sc.toFixed(3)})` },
              { opacity: 1, transform: 'translateY(0px) scale(1)' },
            ],
            { duration: dur, easing: ease, fill: 'both' }
          );
        }
        playSfx('ui.modalOpen', false);
      }
      return;
    }

    // Reject shake demo
    if (target.closest('[data-lab-reject-demo]')) {
      event.stopPropagation();
      const row = shell.querySelector<HTMLElement>('#lab-sec-buttons .lab-flex-row');
      const env = getMotionEnv();
      if (row && env.tier !== 'off') {
        const amp = env.spatialScale;
        row.getAnimations().forEach((a) => a.cancel());
        row.animate(
          [
            { transform: 'translateX(0px)' },
            { transform: `translateX(${(-7 * amp).toFixed(1)}px)` },
            { transform: `translateX(${(6 * amp).toFixed(1)}px)` },
            { transform: `translateX(${(-4 * amp).toFixed(1)}px)` },
            { transform: `translateX(${(3 * amp).toFixed(1)}px)` },
            { transform: 'translateX(0px)' },
          ],
          { duration: 260, easing: 'ease-out' }
        );
      }
      playSfx('ui.reject', false);
      return;
    }

    // Panel In / Out->In replay
    const panelPlayBtn = target.closest<HTMLElement>('[data-lab-panel-play]');
    if (panelPlayBtn) {
      event.stopPropagation();
      const stage = shell.querySelector<HTMLElement>('[data-lab-panel-stage]');
      const env = getMotionEnv();
      if (stage) {
        if (env.tier === 'off') {
          playSfx('ui.tabSwitch', false);
          return;
        }
        const mode = panelPlayBtn.dataset.labPanelPlay;
        const inDur =
          env.tier === 'reduced'
            ? env.a11y.reducedCrossfadeMs
            : Math.max(60, Math.round(Number(stage.dataset.inDur ?? 220) * env.durScale));
        const inY = Number(stage.dataset.inY ?? 12) * env.spatialScale;
        const inSc = 1 - (1 - Number(stage.dataset.inScale ?? 0.97)) * env.spatialScale;
        const inEase = stage.dataset.inEase || 'ease-out';
        const outDur =
          env.tier === 'reduced'
            ? Math.round(env.a11y.reducedCrossfadeMs * 0.8)
            : Math.max(50, Math.round(Number(stage.dataset.outDur ?? 160) * env.durScale));
        const outY = Number(stage.dataset.outY ?? 8) * env.spatialScale;
        const outSc = 1 - (1 - Number(stage.dataset.outScale ?? 0.98)) * env.spatialScale;
        const outEase = stage.dataset.outEase || 'ease-in';
        stage.getAnimations().forEach((a) => a.cancel());
        if (mode === 'in') {
          stage.animate(
            [
              { opacity: 0, transform: `translateY(${inY.toFixed(1)}px) scale(${inSc.toFixed(3)})` },
              { opacity: 1, transform: 'translateY(0px) scale(1)' },
            ],
            { duration: inDur, easing: inEase, fill: 'both' }
          );
          playSfx('ui.tabSwitch', false);
        } else {
          playSfx('ui.cancel', false);
          const outAnim = stage.animate(
            [
              { opacity: 1, transform: 'translateY(0px) scale(1)' },
              { opacity: 0, transform: `translateY(${outY.toFixed(1)}px) scale(${outSc.toFixed(3)})` },
            ],
            { duration: outDur, easing: outEase, fill: 'forwards' }
          );
          outAnim.onfinish = () => {
            window.setTimeout(() => {
              playSfx('ui.tabSwitch', false);
              stage.animate(
                [
                  { opacity: 0, transform: `translateY(${inY.toFixed(1)}px) scale(${inSc.toFixed(3)})` },
                  { opacity: 1, transform: 'translateY(0px) scale(1)' },
                ],
                { duration: inDur, easing: inEase, fill: 'forwards' }
              );
            }, 160);
          };
        }
      }
      return;
    }

    // Autonomous Loop toggles (ambient / focus / attention)
    const loopToggleBtn = target.closest<HTMLButtonElement>('[data-lab-toggle-loop]');
    if (loopToggleBtn) {
      event.stopPropagation();
      const kind = loopToggleBtn.dataset.labToggleLoop;
      const next = loopToggleBtn.getAttribute('aria-pressed') !== 'true';
      loopToggleBtn.setAttribute('aria-pressed', String(next));
      if (kind === 'ambient') {
        shell.querySelector('[data-lab-panel-stage]')?.classList.toggle('is-loop-ambient', next);
      } else if (kind === 'focus') {
        shell.querySelector('[data-lab-slot-stage]')?.classList.toggle('is-loop-focus', next);
      } else if (kind === 'attention') {
        shell.querySelector('[data-lab-attention-target]')?.classList.toggle('is-loop-attention', next);
      }
      playSfx(next ? 'ui.toggle' : 'ui.toggleOff', false);
      return;
    }

    // Gauge catch-up lag + numeric rolling counter demo (motion.feedback.valueDelta)
    const gaugeBtn = target.closest<HTMLButtonElement>('[data-lab-gauge-step]');
    if (gaugeBtn) {
      event.stopPropagation();
      const delta = Number(gaugeBtn.dataset.labGaugeStep ?? 0);
      const fbDelta = state.ds.tokens['motion.feedback.valueDelta']?.resolvedValue as
        | MotionFeedbackValue
        | undefined;
      const trailDelay = Math.round((fbDelta?.durationMs ?? 320) * 0.72);
      const rollMs = fbDelta?.secondaryDurationMs ?? 380;
      const maxHz = fbDelta?.maxUpdateHz ?? 20;

      const primaryFill = shell.querySelector<HTMLElement>('[data-gauge-fill="primary"]');
      const primaryLag = shell.querySelector<HTMLElement>('[data-gauge-lag="primary"]');
      const primaryLabel = shell.querySelector<HTMLElement>('[data-gauge-label="primary"]');
      const accentFill = shell.querySelector<HTMLElement>('[data-gauge-fill="accent"]');
      const accentLag = shell.querySelector<HTMLElement>('[data-gauge-lag="accent"]');
      const accentLabel = shell.querySelector<HTMLElement>('[data-gauge-label="accent"]');

      const stepGauge = (fill: HTMLElement | null, lag: HTMLElement | null, lbl: HTMLElement | null, d: number) => {
        if (!fill || !lag) return;
        const cur = parseFloat(fill.style.width) || 50;
        const next = Math.max(8, Math.min(100, Math.round(cur + d)));
        if (next < cur) {
          fill.style.width = `${next}%`;
          window.setTimeout(() => {
            lag.style.width = `${next}%`;
          }, trailDelay);
        } else {
          lag.style.width = `${next}%`;
          window.setTimeout(() => {
            fill.style.width = `${next}%`;
          }, 110);
        }
        if (lbl) {
          const fromNum = Number(lbl.dataset.gaugeVal ?? cur * 10);
          animateNumericCounter(lbl, fromNum, next * 10, rollMs, maxHz);
        }
      };

      stepGauge(primaryFill, primaryLag, primaryLabel, delta);
      stepGauge(accentFill, accentLag, accentLabel, Math.round(delta * 0.7));
      playSfx(delta < 0 ? 'ui.press' : 'ui.stepComplete', false);
      return;
    }

    // Budget-capped Slot Stagger replay (computeStaggerDelayMs)
    if (target.closest('[data-lab-slot-stagger]')) {
      event.stopPropagation();
      const stage = shell.querySelector<HTMLElement>('[data-lab-slot-stage]');
      const env = getMotionEnv();
      if (stage) {
        if (env.tier === 'off') {
          playSfx('ui.tabSwitch', false);
          return;
        }
        const dur =
          env.tier === 'reduced'
            ? env.a11y.reducedCrossfadeMs
            : Math.max(60, Math.round(Number(stage.dataset.inDur ?? 180) * env.durScale));
        const y = Number(stage.dataset.inY ?? 8) * env.spatialScale;
        const sc = 1 - (1 - Number(stage.dataset.inScale ?? 0.96)) * env.spatialScale;
        const stagger = Math.max(0, Number(stage.dataset.inStagger ?? 36));
        const maxTotal = Math.max(0, Number(stage.dataset.inMaxStagger ?? 420));
        const curve = (stage.dataset.inStaggerCurve ?? 'easeOut') as StaggerCurveKind;
        const ease = stage.dataset.inEase || 'ease-out';
        const slots = Array.from(stage.querySelectorAll<HTMLElement>('.g-slot'));
        slots.forEach((slot, idx) => {
          const delay =
            env.tier === 'reduced'
              ? 0
              : computeStaggerDelayMs(idx, slots.length, {
                  staggerMs: stagger,
                  maxTotalStaggerMs: maxTotal,
                  staggerCurve: curve,
                });
          slot.getAnimations().forEach((a) => a.cancel());
          slot.animate(
            [
              { opacity: 0, transform: `translateY(${y.toFixed(1)}px) scale(${sc.toFixed(3)})` },
              // 불투명도는 적지 않아야 잠긴 칸이 부품 스타일의 값으로 끝난다
              { transform: 'translateY(0px) scale(1)' },
            ],
            { duration: dur, delay, easing: ease, fill: 'both' }
          );
        });
        playSfx('ui.tabSwitch', false);
      }
      return;
    }

    // Stepper (< val >)
    const stepBtn = target.closest<HTMLButtonElement>('[data-stepper-dir]');
    if (stepBtn) {
      event.stopPropagation();
      const wrap = stepBtn.closest<HTMLElement>('[data-lab-stepper]');
      if (wrap) {
        const opts = (wrap.dataset.options ?? '').split('|').filter(Boolean);
        if (opts.length > 0) {
          const curIdx = Number(wrap.dataset.idx ?? 0);
          const dir = Number(stepBtn.dataset.stepperDir ?? 0);
          const nextIdx = (curIdx + dir + opts.length) % opts.length;
          wrap.dataset.idx = String(nextIdx);
          const out = wrap.querySelector<HTMLElement>('[data-stepper-out]');
          if (out) out.textContent = opts[nextIdx] ?? '';
          playSfx('ui.sliderTick', false);
        }
      }
      return;
    }

    // Dropdown (Floating layer)
    const ddToggle = target.closest<HTMLButtonElement>('[data-dropdown-toggle]');
    if (ddToggle) {
      event.stopPropagation();
      const wrap = ddToggle.closest<HTMLElement>('[data-lab-dropdown]');
      const menu = wrap?.querySelector<HTMLElement>('[data-dropdown-menu]');
      if (menu) {
        const nextOpen = menu.hidden;
        menu.hidden = !nextOpen;
        ddToggle.setAttribute('aria-expanded', String(nextOpen));
        const env = getMotionEnv();
        if (nextOpen && env.tier !== 'off') {
          menu.animate(
            [
              { opacity: 0, transform: `translateY(${(-6 * env.spatialScale).toFixed(1)}px) scale(${(1 - 0.03 * env.spatialScale).toFixed(3)})` },
              { opacity: 1, transform: 'translateY(0px) scale(1)' },
            ],
            { duration: env.tier === 'reduced' ? env.a11y.reducedCrossfadeMs : 150, easing: 'cubic-bezier(0.18, 0.9, 0.24, 1)', fill: 'both' }
          );
        }
        playSfx(nextOpen ? 'ui.press' : 'ui.cancel', false);
      }
      return;
    }

    const ddOpt = target.closest<HTMLButtonElement>('[data-dropdown-opt]');
    if (ddOpt) {
      event.stopPropagation();
      const wrap = ddOpt.closest<HTMLElement>('[data-lab-dropdown]');
      const menu = wrap?.querySelector<HTMLElement>('[data-dropdown-menu]');
      const lbl = wrap?.querySelector<HTMLElement>('[data-dropdown-label]');
      const trigger = wrap?.querySelector<HTMLButtonElement>('[data-dropdown-toggle]');
      if (lbl) lbl.textContent = ddOpt.dataset.dropdownOpt ?? '';
      wrap?.querySelectorAll<HTMLElement>('[data-dropdown-opt]').forEach((o) => {
        o.classList.toggle('active', o === ddOpt);
      });
      if (menu) menu.hidden = true;
      trigger?.setAttribute('aria-expanded', 'false');
      playSfx('ui.confirmMajor', false);
      return;
    }

    // Close open dropdowns on outside click
    shell.querySelectorAll<HTMLElement>('[data-dropdown-menu]:not([hidden])').forEach((m) => {
      m.hidden = true;
      m.closest('[data-lab-dropdown]')?.querySelector('[data-dropdown-toggle]')?.setAttribute('aria-expanded', 'false');
    });

    if (tokenPanel.handleClick(target, shell)) return;

    // Interactive demo controls inside showcase
    const toggleBtn = target.closest<HTMLButtonElement>('[data-lab-toggle]');
    if (toggleBtn) {
      const next = toggleBtn.getAttribute('aria-pressed') !== 'true';
      toggleBtn.setAttribute('aria-pressed', String(next));
      toggleBtn.textContent = next ? '선택됨' : '선택하기';
      playSfx(next ? 'ui.toggle' : 'ui.toggleOff', false);
    }

    const menuBtn = target.closest<HTMLButtonElement>('[data-lab-menu]');
    if (menuBtn) {
      const stack = menuBtn.closest('.g-menu-stack');
      stack?.querySelectorAll<HTMLButtonElement>('[data-lab-menu]').forEach((m) => {
        m.classList.toggle('active', m === menuBtn);
      });
      playSfx('ui.hover', false);
    }

    // Slot selection + Traveling Focus Ring (Gamepad / Input-Modality aware)
    const slotBtn = target.closest<HTMLButtonElement>('[data-lab-slot]');
    if (slotBtn && !slotBtn.disabled) {
      const stage = slotBtn.closest<HTMLElement>('[data-lab-slot-stage]');
      stage?.querySelectorAll<HTMLButtonElement>('[data-lab-slot]').forEach((s) => {
        const isTarget = s === slotBtn;
        s.classList.toggle('selected', isTarget);
        s.setAttribute('aria-pressed', String(isTarget));
      });
      if (stage) moveFocusRingToSlot(stage, slotBtn, true);
      playSfx('ui.hover', false);
    }

    // Lateral Peer Tab Transition with Rapid-Click Retargeting
    const tabBtn = target.closest<HTMLButtonElement>('[data-lab-tab]');
    if (tabBtn && tabBtn.dataset.labTab) {
      const group = tabBtn.closest('[data-lab-section]');
      group?.querySelectorAll<HTMLButtonElement>('[data-lab-tab]').forEach((t) => {
        t.setAttribute('aria-pressed', String(t === tabBtn));
      });
      const note = group?.querySelector<HTMLElement>('[data-lab-tab-note]');
      if (note) {
        const prevIdx = Number(note.dataset.curIdx ?? 0);
        const nextIdx = Number(tabBtn.dataset.tabIdx ?? 0);
        const dir = nextIdx >= prevIdx ? 1 : -1;
        note.dataset.curIdx = String(nextIdx);
        note.textContent = TAB_NOTES[tabBtn.dataset.labTab] ?? '';

        const env = getMotionEnv();
        if (env.tier !== 'off') {
          const tr = state.ds.tokens['motion.transition.lateralPeer']?.resolvedValue as
            | MotionTransitionValue
            | undefined;
          const { spSpatial } = resolveTransitionSprings(tr);
          const sampled = sampleSpringCurve(spSpatial, 18);
          const travel = (tr?.travelPx ?? 24) * env.spatialScale * dir;
          note.getAnimations().forEach((a) => a.cancel());
          note.animate(
            [
              { opacity: 0.2, transform: `translateX(${travel.toFixed(1)}px)` },
              { opacity: 1, transform: 'translateX(0px)' },
            ],
            {
              duration: env.tier === 'reduced' ? env.a11y.reducedCrossfadeMs : sampled.durationMs,
              easing: env.tier === 'reduced' ? 'ease-out' : sampled.cssLinear,
              fill: 'both',
            }
          );
        }
      }
      playSfx('ui.tabSwitch', false);
    }
  });

  bindPartDemos({ root, playSfx });

  root.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    const shell = root.querySelector<HTMLElement>('.gdt-pg-shell');
    if (!shell) return;
    const openBackdrop = shell.querySelector<HTMLElement>('[data-lab-modal-backdrop]:not([hidden])');
    if (openBackdrop) {
      closeLiveModal(shell, false);
      return;
    }
    tokenPanel.handleEscape(shell);
  });
}
