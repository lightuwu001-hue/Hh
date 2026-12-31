import { DEFAULT_DESIGN_TASTE, resetTokenOverrides, SOUND_MATERIAL_PRESETS } from '@gdt/core';
import { sampleSpringCurve } from '@gdt/director';
import {
  DEFAULT_VIBE_MACROS,
  type MotionTransitionValue,
  type SoundMaterialId,
  type SpringPhysicsValue,
} from '@gdt/schema';
import { handleMotionPreviewClick } from './motion-preview.js';
import type { CoreTokenSectionId } from './sheet-view.js';
import type { StudioContext } from '../../app/context.js';

const INTERACTION_FEEL_PRESETS: Record<
  string,
  { label: string; motionWeight: number; juiceIntensity: number; audioWarmth: number }
> = {
  snappy: {
    label: '경쾌 · 즉각',
    motionWeight: 0.2,
    juiceIntensity: 0.35,
    audioWarmth: 0.25,
  },
  balanced: {
    label: '표준 균형',
    motionWeight: 0.5,
    juiceIntensity: 0.5,
    audioWarmth: 0.5,
  },
  weighty: {
    label: '묵직 · 시네마틱',
    motionWeight: 0.82,
    juiceIntensity: 0.72,
    audioWarmth: 0.78,
  },
};

export function handleTokenClick(
  context: StudioContext,
  btn: HTMLElement
): boolean {
  const { state, playSfx, showToast, recomputeAndPersist, render } = context;

  if (btn.dataset.scrollSec) {
    const secId = btn.dataset.scrollSec as CoreTokenSectionId;
    state.activeTokenSection = secId;
    document.querySelectorAll('.gdt-core-pill').forEach((el) => {
      el.classList.toggle('active', (el as HTMLElement).dataset.scrollSec === secId);
    });
    document.getElementById(secId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return true;
  }

  if (btn.dataset.applyFeelPreset) {
    const preset = INTERACTION_FEEL_PRESETS[btn.dataset.applyFeelPreset];
    if (!preset) return true;
    state.project.vibeMacros = {
      ...DEFAULT_VIBE_MACROS,
      ...state.project.vibeMacros,
      motionWeight: preset.motionWeight,
      juiceIntensity: preset.juiceIntensity,
      audioWarmth: preset.audioWarmth,
    };
    recomputeAndPersist();
    playSfx('ui.confirmMajor', false);
    render();
    showToast(`모션 · 사운드 감각 프리셋을 '${preset.label}'(으)로 적용했습니다.`);
    return true;
  }

  if (btn.dataset.applySoundMaterial) {
    const matId = btn.dataset.applySoundMaterial as SoundMaterialId;
    const mat = SOUND_MATERIAL_PRESETS[matId];
    if (!mat) return true;
    state.project.taste = {
      ...DEFAULT_DESIGN_TASTE,
      ...(state.project.taste ?? {}),
      soundMaterial: mat.id,
      waveform: mat.waveform,
      pitchHz: mat.pitchHz,
      soundTail: mat.soundTail,
    };
    recomputeAndPersist();
    playSfx('ui.press', true);
    render();
    showToast(`UI 사운드 질감을 '${mat.titleKo}'(으)로 변경했습니다.`);
    return true;
  }

  if (btn.dataset.previewSfx) {
    playSfx(btn.dataset.previewSfx, false);
    return true;
  }

  if (btn.dataset.replaySpring) {
    const path = btn.dataset.replaySpring;
    const dot = document.querySelector<HTMLElement>(`[data-spring-dot="${CSS.escape(path)}"]`);
    const sp = state.ds.tokens[path]?.resolvedValue as SpringPhysicsValue | undefined;
    if (dot && sp) {
      const sampled = sampleSpringCurve(sp, 24);
      const isEffects = sp.domain === 'effects' || path.includes('effects');
      dot.getAnimations().forEach((a) => a.cancel());
      if (isEffects) {
        dot.animate(
          [
            { opacity: 0.15, transform: 'translateX(0px) scale(0.95)' },
            { opacity: 1, transform: 'translateX(0px) scale(1)' },
          ],
          { duration: sampled.durationMs, easing: sampled.cssLinear, fill: 'both' }
        );
      } else {
        dot.animate(
          [
            { transform: 'translateX(0px)' },
            { transform: 'translateX(84px)' },
          ],
          { duration: sampled.durationMs, easing: sampled.cssLinear, fill: 'both' }
        );
      }
      playSfx('ui.hover', false);
    }
    return true;
  }

  if (btn.dataset.replayTransition) {
    const path = btn.dataset.replayTransition;
    const stage = document.querySelector<HTMLElement>(`[data-topo-stage="${CSS.escape(path)}"]`);
    const tr = state.ds.tokens[path]?.resolvedValue as MotionTransitionValue | undefined;
    if (stage && tr) {
      const panelA = stage.querySelector<HTMLElement>('.is-out');
      const panelB = stage.querySelector<HTMLElement>('.is-in');
      const spSpatial =
        typeof tr.spatialSpring === 'object'
          ? tr.spatialSpring
          : ((state.ds.tokens['motion.spring.spatialDefault']?.resolvedValue as SpringPhysicsValue | undefined) ?? {
              responseMs: 260,
              dampingRatio: 0.85,
            });
      const spEffects =
        typeof tr.effectsSpring === 'object'
          ? tr.effectsSpring
          : ((state.ds.tokens['motion.spring.effectsDefault']?.resolvedValue as SpringPhysicsValue | undefined) ?? {
              responseMs: 180,
              dampingRatio: 1.0,
              domain: 'effects',
            });
      const spatialCurve = sampleSpringCurve(spSpatial, 20);
      const effectsCurve = sampleSpringCurve(spEffects, 16);
      const outDur = Math.max(120, Math.round(effectsCurve.durationMs * 0.8));
      const inDelay = Math.max(0, Math.round(outDur * (1 - tr.overlapRatio)));
      const travel = Math.min(28, Math.max(0, tr.travelPx));
      const sc = tr.scaleDelta;

      if (panelA && panelB) {
        panelA.getAnimations().forEach((a) => a.cancel());
        panelB.getAnimations().forEach((a) => a.cancel());

        const outTransform =
          tr.topology === 'lateralPeer'
            ? `translateX(-${travel}px)`
            : tr.topology === 'hierarchicalPush'
              ? `translateX(-${Math.round(travel * 0.6)}px) scale(${sc})`
              : tr.topology === 'sharedContainer'
                ? `scale(${sc})`
                : `scale(${sc})`;
        const inFromTransform =
          tr.topology === 'lateralPeer'
            ? `translateX(${travel}px)`
            : tr.topology === 'hierarchicalPush'
              ? `translateX(${travel}px)`
              : tr.topology === 'sharedContainer'
                ? `scale(${sc})`
                : `translateY(${Math.min(18, travel)}px) scale(${sc})`;

        if (tr.layerRelation === 'higherLayerOverlay') {
          panelA.animate(
            [
              { opacity: 1, transform: 'scale(1)' },
              { opacity: 0.45, transform: outTransform },
            ],
            { duration: outDur, easing: effectsCurve.cssLinear, fill: 'both' }
          );
        } else {
          panelA.animate(
            [
              { opacity: 1, transform: 'translateX(0px) scale(1)' },
              { opacity: 0.15, transform: outTransform },
            ],
            { duration: outDur, easing: effectsCurve.cssLinear, fill: 'both' }
          );
        }

        panelB.animate(
          [
            { opacity: 0, transform: inFromTransform },
            { opacity: 1, transform: 'translateX(0px) translateY(0px) scale(1)' },
          ],
          {
            duration: Math.max(160, spatialCurve.durationMs),
            delay: inDelay,
            easing: spatialCurve.cssLinear,
            fill: 'both',
          }
        );
        playSfx(tr.topology === 'overlayModal' ? 'ui.modalOpen' : 'ui.tabSwitch', false);
      }
    }
    return true;
  }

  if (handleMotionPreviewClick(context, btn)) return true;

  if (btn.dataset.replayPhase) {
    const path = btn.dataset.replayPhase;
    const box = document.querySelector<HTMLElement>(`[data-phase-box="${CSS.escape(path)}"]`);
    if (box) {
      const dir = box.dataset.phaseDir === 'out' ? 'out' : 'in';
      const dur = Math.max(40, Number(box.dataset.phaseDur ?? 220));
      const y = Number(box.dataset.phaseY ?? 10);
      const sc = Number(box.dataset.phaseScale ?? 0.96);
      const easing = box.dataset.phaseEase || 'ease-out';
      box.getAnimations().forEach((a) => a.cancel());
      if (dir === 'in') {
        box.animate(
          [
            { opacity: 0, transform: `translateY(${y}px) scale(${sc})` },
            { opacity: 1, transform: 'translateY(0px) scale(1)' },
          ],
          { duration: dur, easing, fill: 'both' }
        );
        playSfx(path.includes('modal') ? 'ui.modalOpen' : 'ui.tabSwitch', false);
      } else {
        const anim = box.animate(
          [
            { opacity: 1, transform: 'translateY(0px) scale(1)' },
            { opacity: 0, transform: `translateY(${y}px) scale(${sc})` },
          ],
          { duration: dur, easing, fill: 'forwards' }
        );
        playSfx(path.includes('modal') ? 'ui.modalClose' : 'ui.cancel', false);
        anim.onfinish = () => {
          window.setTimeout(() => {
            box.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, fill: 'forwards' });
          }, 260);
        };
      }
    }
    return true;
  }

  if (btn.dataset.editToken) {
    state.editingTokenPath = btn.dataset.editToken;
    playSfx('ui.hover', false);
    render();
    return true;
  }

  if (btn.dataset.closeDrawer) {
    state.editingTokenPath = null;
    render();
    return true;
  }

  if (btn.dataset.resetToken) {
    resetTokenOverrides(state.registry, state.project, btn.dataset.resetToken);
    recomputeAndPersist();
    playSfx('ui.press');
    render();
    return true;
  }

  if (btn.dataset.resetAllOverrides) {
    resetTokenOverrides(state.registry, state.project);
    recomputeAndPersist();
    playSfx('ui.press');
    render();
    showToast('개별 토큰 수정값을 초기화했습니다.');
    return true;
  }

  return false;
}
