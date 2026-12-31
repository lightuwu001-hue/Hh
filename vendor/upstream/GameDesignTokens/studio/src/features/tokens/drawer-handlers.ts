import { setTokenOverride } from '@gdt/core';
import { bounceToDampingRatio, dampingRatioToBounce } from '@gdt/director';
import type {
  CubicBezierValue,
  DimensionValue,
  DualEncodedSemanticValue,
  GameElevationValue,
  GameFrameValue,
  GameHudContrastValue,
  GameInteractionStateValue,
  GameScrimValue,
  GameShapeValue,
  GameSurfaceValue,
  InnerStrokeStyle,
  InterruptPolicyKind,
  LayerRelationKind,
  LoopWaveformKind,
  MotionAccessibilityTier,
  MotionAccessibilityValue,
  MotionClipTrigger,
  MotionClipValue,
  MotionFeedbackValue,
  MotionInputProfileValue,
  MotionLoopValue,
  MotionPhaseValue,
  MotionSchemeKind,
  MotionTransitionValue,
  OklchColorValue,
  OrnamentKind,
  ReducedMotionFallbackKind,
  ShapeSilhouette,
  SpringDomainKind,
  SpringPhysicsValue,
  StaggerCurveKind,
  SteppedMotionValue,
  SurfacePatternKind,
  TraumaBudgetValue,
} from '@gdt/schema';
import { hexToOklch, parseFontFamilies } from '../../shared/token-style.js';
import type { StudioContext } from '../../app/context.js';

export function handleTokenDrawerInput(
  context: StudioContext,
  el: HTMLInputElement | HTMLSelectElement, isLiveInput: boolean
): void {
  const { state, recomputeAndPersist, render } = context;
  if (el.dataset.tokColorHex || el.dataset.tokColorText) {
    const path = (el.dataset.tokColorHex ?? el.dataset.tokColorText)!;
    const rawHex = el.value.trim();
    if (!/^#?[0-9a-fA-F]{6}$/.test(rawHex)) return;
    const normalized = rawHex.startsWith('#') ? rawHex : `#${rawHex}`;
    const entry = state.ds.tokens[path];
    if (!entry) return;
    const curAlpha = state.ds.compiledColors[path]?.oklch.alpha ?? 1;
    const curHdr = state.ds.compiledColors[path]?.oklch.hdrMultiplier;
    const nextOklch = hexToOklch(normalized, curAlpha, curHdr);

    if (entry.type === 'semantic.dual') {
      const curDual = structuredClone(entry.resolvedValue as DualEncodedSemanticValue);
      curDual.color = nextOklch;
      setTokenOverride(state.project, path, curDual);
    } else {
      setTokenOverride(state.project, path, nextOklch);
    }
    recomputeAndPersist();
    if (!isLiveInput) render();
    return;
  }

  if (el.dataset.tokOklch) {
    const path = el.dataset.tokOklch;
    const ch = el.dataset.ch as 'l' | 'c' | 'h' | 'alpha' | 'hdrMultiplier';
    const entry = state.ds.tokens[path];
    if (!entry) return;
    const baseOklch: OklchColorValue = structuredClone(
      entry.type === 'semantic.dual'
        ? ((entry.resolvedValue as DualEncodedSemanticValue).color as OklchColorValue)
        : (entry.resolvedValue as OklchColorValue)
    );
    baseOklch[ch] = Number(el.value);

    if (entry.type === 'semantic.dual') {
      const curDual = structuredClone(entry.resolvedValue as DualEncodedSemanticValue);
      curDual.color = baseOklch;
      setTokenOverride(state.project, path, curDual);
    } else {
      setTokenOverride(state.project, path, baseOklch);
    }
    recomputeAndPersist();
    if (!isLiveInput) render();
    return;
  }

  if (el.dataset.tokDual && !isLiveInput) {
    const path = el.dataset.tokDual;
    const dprop = el.dataset.dprop as 'badgeShape' | 'pattern';
    const entry = state.ds.tokens[path];
    if (!entry || entry.type !== 'semantic.dual') return;
    const curDual = structuredClone(entry.resolvedValue as DualEncodedSemanticValue);
    if (dprop === 'badgeShape') {
      curDual.badgeShape = el.value as DualEncodedSemanticValue['badgeShape'];
    } else {
      curDual.pattern = el.value as DualEncodedSemanticValue['pattern'];
    }
    setTokenOverride(state.project, path, curDual);
    recomputeAndPersist();
    render();
    return;
  }

  if (el.dataset.tokSurface) {
    const path = el.dataset.tokSurface;
    const sfprop = el.dataset.sfprop;
    const entry = state.ds.tokens[path];
    const cur = structuredClone(entry?.resolvedValue as GameSurfaceValue);
    if (!cur) return;
    const rawSf = entry?.rawValue as GameSurfaceValue | undefined;
    if (rawSf && typeof rawSf === 'object') {
      if (typeof rawSf.fill === 'string') cur.fill = rawSf.fill;
      if (typeof rawSf.fallbackFill === 'string') cur.fallbackFill = rawSf.fallbackFill;
    }
    if (sfprop === 'kind') cur.pattern.kind = el.value as SurfacePatternKind;
    else if (sfprop === 'spacingPx') cur.pattern.spacingPx = Number(el.value);
    else if (sfprop === 'opacity') cur.pattern.opacity = Number(el.value);
    else if (sfprop === 'glassBlurPx') cur.glassBlurPx = Number(el.value);
    else if (sfprop === 'sheenIntensity') cur.sheenIntensity = Number(el.value);

    setTokenOverride(state.project, path, cur);
    recomputeAndPersist();
    if (!isLiveInput) render();
    return;
  }

  if (el.dataset.tokHud) {
    const path = el.dataset.tokHud;
    const hprop = el.dataset.hprop as 'textHaloWidthPx' | 'backplateOpacity';
    const cur = structuredClone(state.ds.tokens[path]?.resolvedValue as GameHudContrastValue);
    if (!cur) return;
    cur[hprop] = Number(el.value);
    setTokenOverride(state.project, path, cur);
    recomputeAndPersist();
    if (!isLiveInput) render();
    return;
  }

  if (el.dataset.tokShapeSil && !isLiveInput) {
    const path = el.dataset.tokShapeSil;
    const cur = structuredClone(state.ds.tokens[path]?.resolvedValue as GameShapeValue);
    if (!cur) return;
    cur.silhouette = el.value as ShapeSilhouette;
    setTokenOverride(state.project, path, cur);
    recomputeAndPersist();
    render();
    return;
  }

  if (el.dataset.tokShapeCorner) {
    const path = el.dataset.tokShapeCorner;
    const cur = structuredClone(state.ds.tokens[path]?.resolvedValue as GameShapeValue);
    if (!cur) return;
    const r = Number(el.value);
    cur.corners = [r, r, r, r];
    setTokenOverride(state.project, path, cur);
    recomputeAndPersist();
    if (!isLiveInput) render();
    return;
  }

  if (el.dataset.tokShapeSkew) {
    const path = el.dataset.tokShapeSkew;
    const cur = structuredClone(state.ds.tokens[path]?.resolvedValue as GameShapeValue);
    if (!cur) return;
    cur.skewDeg = Number(el.value);
    setTokenOverride(state.project, path, cur);
    recomputeAndPersist();
    if (!isLiveInput) render();
    return;
  }

  if (el.dataset.tokFrame) {
    const path = el.dataset.tokFrame;
    const fprop = el.dataset.fprop!;
    const cur = structuredClone(state.ds.tokens[path]?.resolvedValue as GameFrameValue);
    if (!cur) return;
    if (fprop === 'strokeWidth' || fprop === 'bottomLipDepth') {
      cur[fprop] = Number(el.value);
    } else if (fprop === 'innerStrokeStyle') {
      cur.innerStrokeStyle = el.value as InnerStrokeStyle;
    } else if (fprop === 'ornamentKind') {
      cur.ornamentKind = el.value as OrnamentKind;
    } else if (fprop === 'dividerStyle') {
      cur.dividerStyle = el.value as GameFrameValue['dividerStyle'];
    }
    setTokenOverride(state.project, path, cur);
    recomputeAndPersist();
    if (!isLiveInput) render();
    return;
  }

  if (el.dataset.tokSpring) {
    const path = el.dataset.tokSpring;
    const sprop = el.dataset.sprop!;
    const cur = structuredClone(state.ds.tokens[path]?.resolvedValue as SpringPhysicsValue);
    if (!cur) return;
    if (sprop === 'domain') {
      cur.domain = el.value as SpringDomainKind;
      if (cur.domain === 'effects') {
        cur.dampingRatio = Math.max(1.0, cur.dampingRatio);
        cur.bounce = 0;
      } else if (cur.bounce === undefined) {
        cur.bounce = Number(dampingRatioToBounce(cur.dampingRatio).toFixed(2));
      }
    } else if (sprop === 'scheme') {
      cur.scheme = el.value as MotionSchemeKind;
    } else if (sprop === 'responseMs') {
      cur.responseMs = Number(el.value);
    } else if (sprop === 'bounce') {
      const b = cur.domain === 'effects' ? 0 : Number(el.value);
      cur.bounce = b;
      cur.dampingRatio = Number(bounceToDampingRatio(b).toFixed(3));
    } else if (sprop === 'dampingRatio') {
      let z = Number(el.value);
      if (cur.domain === 'effects') z = Math.max(1.0, z);
      cur.dampingRatio = z;
      cur.bounce = cur.domain === 'effects' ? 0 : Number(dampingRatioToBounce(z).toFixed(2));
    }
    setTokenOverride(state.project, path, cur);
    recomputeAndPersist();
    if (!isLiveInput || sprop === 'domain' || sprop === 'scheme') render();
    return;
  }

  if (el.dataset.tokBezier) {
    const path = el.dataset.tokBezier;
    const bidx = Number(el.dataset.bidx ?? 0);
    const cur = structuredClone(state.ds.tokens[path]?.resolvedValue as CubicBezierValue);
    if (!cur) return;
    cur[bidx] = Number(el.value);
    setTokenOverride(state.project, path, cur);
    recomputeAndPersist();
    if (!isLiveInput) render();
    return;
  }

  if (el.dataset.tokStepped) {
    const path = el.dataset.tokStepped;
    const stprop = el.dataset.stprop as 'pixelSnap' | 'scaleSteps';
    const cur = structuredClone(state.ds.tokens[path]?.resolvedValue as SteppedMotionValue);
    if (!cur) return;
    cur[stprop] = Number(el.value);
    setTokenOverride(state.project, path, cur);
    recomputeAndPersist();
    if (!isLiveInput) render();
    return;
  }

  if (el.dataset.tokTrauma) {
    const path = el.dataset.tokTrauma;
    const trprop = el.dataset.trprop as
      | 'addTrauma'
      | 'maxOffsetPx'
      | 'maxAngleDeg'
      | 'frequencyHz';
    const cur = structuredClone(state.ds.tokens[path]?.resolvedValue as TraumaBudgetValue);
    if (!cur) return;
    cur[trprop] = Number(el.value);
    setTokenOverride(state.project, path, cur);
    recomputeAndPersist();
    if (!isLiveInput) render();
    return;
  }

  if (el.dataset.tokElev) {
    const path = el.dataset.tokElev;
    const eprop = el.dataset.eprop!;
    const cur = structuredClone(state.ds.tokens[path]?.resolvedValue as GameElevationValue);
    if (!cur) return;
    if (eprop === 'hardEdge') {
      cur.hardEdge = el.value === 'true';
    } else if (eprop === 'offsetY' || eprop === 'blurPx' || eprop === 'spreadPx' || eprop === 'opacity') {
      cur[eprop] = Number(el.value);
    }
    setTokenOverride(state.project, path, cur);
    recomputeAndPersist();
    if (!isLiveInput || eprop === 'hardEdge') render();
    return;
  }

  if (el.dataset.tokScrim) {
    const path = el.dataset.tokScrim;
    const scprop = el.dataset.scprop as 'dimOpacity' | 'blurPx';
    const cur = structuredClone(state.ds.tokens[path]?.resolvedValue as GameScrimValue);
    if (!cur) return;
    cur[scprop] = Number(el.value);
    setTokenOverride(state.project, path, cur);
    recomputeAndPersist();
    if (!isLiveInput) render();
    return;
  }

  if (el.dataset.tokInteract) {
    const path = el.dataset.tokInteract;
    const iprop = el.dataset.iprop as keyof GameInteractionStateValue;
    const cur = structuredClone(state.ds.tokens[path]?.resolvedValue as GameInteractionStateValue);
    if (!cur) return;
    cur[iprop] = Number(el.value);
    setTokenOverride(state.project, path, cur);
    recomputeAndPersist();
    if (!isLiveInput) render();
    return;
  }

  if (el.dataset.tokPhase) {
    const path = el.dataset.tokPhase;
    const pprop = el.dataset.pprop!;
    const cur = structuredClone(state.ds.tokens[path]?.resolvedValue as MotionPhaseValue);
    if (!cur) return;
    if (pprop === 'staggerCurve') {
      cur.staggerCurve = el.value as StaggerCurveKind;
    } else if (
      pprop === 'durationMs' ||
      pprop === 'offsetYPx' ||
      pprop === 'scaleFrom' ||
      pprop === 'staggerMs' ||
      pprop === 'maxTotalStaggerMs'
    ) {
      cur[pprop] = Number(el.value);
    }
    setTokenOverride(state.project, path, cur);
    recomputeAndPersist();
    if (!isLiveInput || pprop === 'staggerCurve') render();
    return;
  }

  if (el.dataset.tokLoop) {
    const path = el.dataset.tokLoop;
    const lprop = el.dataset.lprop!;
    const cur = structuredClone(state.ds.tokens[path]?.resolvedValue as MotionLoopValue);
    if (!cur) return;
    if (lprop === 'waveform') {
      cur.waveform = el.value as LoopWaveformKind;
    } else if (lprop === 'reducedMotionFallback') {
      cur.reducedMotionFallback = el.value as ReducedMotionFallbackKind;
    } else if (lprop === 'periodMs' || lprop === 'restIntervalMs' || lprop === 'amplitude' || lprop === 'phaseOffsetMs') {
      cur[lprop] = Number(el.value);
    }
    setTokenOverride(state.project, path, cur);
    recomputeAndPersist();
    if (!isLiveInput || lprop === 'waveform' || lprop === 'reducedMotionFallback') render();
    return;
  }

  if (el.dataset.tokTransition) {
    const path = el.dataset.tokTransition;
    const trprop = el.dataset.trprop!;
    const entry = state.ds.tokens[path];
    const cur = structuredClone(entry?.resolvedValue as MotionTransitionValue);
    if (!cur) return;
    const rawTr = entry?.rawValue as MotionTransitionValue | undefined;
    if (rawTr && typeof rawTr === 'object') {
      if (typeof rawTr.spatialSpring === 'string') cur.spatialSpring = rawTr.spatialSpring;
      if (typeof rawTr.effectsSpring === 'string') cur.effectsSpring = rawTr.effectsSpring;
    }
    if (trprop === 'layerRelation') {
      cur.layerRelation = el.value as LayerRelationKind;
    } else if (trprop === 'interruptPolicy') {
      cur.interruptPolicy = el.value as InterruptPolicyKind;
    } else if (trprop === 'allowMidFlightInput') {
      cur.allowMidFlightInput = el.value === 'true';
    } else if (
      trprop === 'overlapRatio' ||
      trprop === 'travelPx' ||
      trprop === 'scaleDelta' ||
      trprop === 'exitTimeRatio'
    ) {
      cur[trprop] = Number(el.value);
    }
    setTokenOverride(state.project, path, cur);
    recomputeAndPersist();
    if (
      !isLiveInput ||
      trprop === 'layerRelation' ||
      trprop === 'interruptPolicy' ||
      trprop === 'allowMidFlightInput'
    ) {
      render();
    }
    return;
  }

  if (el.dataset.tokFeedback) {
    const path = el.dataset.tokFeedback;
    const fbprop = el.dataset.fbprop as
      | 'durationMs'
      | 'secondaryDurationMs'
      | 'factor'
      | 'minScale'
      | 'maxUpdateHz';
    const cur = structuredClone(state.ds.tokens[path]?.resolvedValue as MotionFeedbackValue);
    if (!cur) return;
    cur[fbprop] = Number(el.value);
    setTokenOverride(state.project, path, cur);
    recomputeAndPersist();
    if (!isLiveInput) render();
    return;
  }

  if (el.dataset.tokInputprof) {
    const path = el.dataset.tokInputprof;
    const ipprop = el.dataset.ipprop as
      | 'motionScale'
      | 'hoverWeight'
      | 'focusTravelMs'
      | 'pressScaleWeight';
    const entry = state.ds.tokens[path];
    const cur = structuredClone(entry?.resolvedValue as MotionInputProfileValue);
    if (!cur) return;
    const rawIp = entry?.rawValue as MotionInputProfileValue | undefined;
    if (rawIp && typeof rawIp === 'object' && typeof rawIp.focusTravelSpring === 'string') {
      cur.focusTravelSpring = rawIp.focusTravelSpring;
    }
    cur[ipprop] = Number(el.value);
    setTokenOverride(state.project, path, cur);
    recomputeAndPersist();
    if (!isLiveInput) render();
    return;
  }

  if (el.dataset.tokA11y) {
    const path = el.dataset.tokA11y;
    const aprop = el.dataset.aprop!;
    const cur = structuredClone(state.ds.tokens[path]?.resolvedValue as MotionAccessibilityValue);
    if (!cur) return;
    if (aprop === 'defaultTier') {
      cur.defaultTier = el.value as MotionAccessibilityTier;
    } else if (aprop === 'pauseAutonomousLoops') {
      cur.pauseAutonomousLoops = el.value === 'true';
    } else if (
      aprop === 'reducedMotionScale' ||
      aprop === 'reducedCrossfadeMs' ||
      aprop === 'maxFlashHz' ||
      aprop === 'maxTotalStaggerMs' ||
      aprop === 'maxProductiveDurationMs'
    ) {
      cur[aprop] = Number(el.value);
    }
    setTokenOverride(state.project, path, cur);
    recomputeAndPersist();
    if (!isLiveInput || aprop === 'defaultTier' || aprop === 'pauseAutonomousLoops') render();
    return;
  }

  if (el.dataset.tokClip) {
    const path = el.dataset.tokClip;
    const clprop = el.dataset.clprop!;
    const raw = state.ds.tokens[path]?.rawValue;
    const cur = structuredClone(state.ds.tokens[path]?.resolvedValue as MotionClipValue);
    if (!cur) return;
    if (raw && typeof raw === 'object') {
      const r = raw as Record<string, unknown>;
      if (typeof r.durationRef === 'string') cur.durationRef = r.durationRef as MotionClipValue['durationRef'];
      if (typeof r.easingRef === 'string') cur.easingRef = r.easingRef as MotionClipValue['easingRef'];
    }
    if (clprop === 'trigger') {
      cur.trigger = el.value as MotionClipTrigger;
    } else if (clprop === 'domain') {
      cur.domain = el.value as SpringDomainKind;
    } else if (clprop === 'reducedFallback') {
      cur.reducedFallback = el.value as MotionClipValue['reducedFallback'];
    } else if (clprop === 'durationMs' || clprop === 'iterations' || clprop === 'restIntervalMs') {
      cur[clprop] = Number(el.value);
    } else if (clprop === 'keyframesJson' && !isLiveInput) {
      try {
        const parsed = JSON.parse(el.value);
        if (Array.isArray(parsed) && parsed.length >= 2) {
          cur.keyframes = parsed;
        }
      } catch {
        return;
      }
    }
    setTokenOverride(state.project, path, cur);
    recomputeAndPersist();
    if (!isLiveInput || clprop === 'trigger' || clprop === 'domain' || clprop === 'reducedFallback') render();
    return;
  }

  if (el.dataset.tokDim) {
    const path = el.dataset.tokDim;
    const unit = (el.dataset.unit ?? 'px') as DimensionValue['unit'];
    setTokenOverride(state.project, path, { value: Number(el.value), unit });
    recomputeAndPersist();
    if (!isLiveInput) render();
    return;
  }

  if (el.dataset.tokDur) {
    const path = el.dataset.tokDur;
    setTokenOverride(state.project, path, { value: Number(el.value), unit: 'ms' });
    recomputeAndPersist();
    if (!isLiveInput) render();
    return;
  }

  if (el.dataset.tokNum) {
    const path = el.dataset.tokNum;
    setTokenOverride(state.project, path, Number(el.value));
    recomputeAndPersist();
    if (!isLiveInput) render();
    return;
  }

  if (el.dataset.tokFw) {
    const path = el.dataset.tokFw;
    setTokenOverride(state.project, path, Number(el.value));
    recomputeAndPersist();
    if (!isLiveInput) render();
    return;
  }

  if (el.dataset.tokFont && !isLiveInput) {
    const path = el.dataset.tokFont;
    const stack = parseFontFamilies(el.value);
    if (!stack.length) {
      render();
      return;
    }
    setTokenOverride(state.project, path, stack);
    recomputeAndPersist();
    render();
  }
}
