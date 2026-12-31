/**
 * @gdt/core — Token Composer, Alias Resolver, and 5 Vibe Macro Engine
 */

import {
  DEFAULT_VIBE_MACROS,
  isTokenNode,
  isTokenRef,
  type CompiledColor,
  type DualEncodedSemanticValue,
  type DurationValue,
  type ErgonomicsProfile,
  type GameFrameValue,
  type GameShapeValue,
  type GameSurfaceValue,
  type GdtRegistry,
  type MotionClipValue,
  type MotionLoopValue,
  type MotionPhaseValue,
  type OklchColorValue,
  type ProjectCompositionSpec,
  type ScriptTypographyProfile,
  type SpringPhysicsValue,
  type SynthPatchSpec,
  type TokenNode,
  type TokenTier,
  type TokenTree,
  type TraumaBudgetValue,
  type VibeMacros,
} from '@gdt/schema';
import { compileOklchColor } from './color.js';
import { bakeComponentStyles, withoutComponentStyle } from './component-styles.js';
import { bakeMotionClipTracks, resolveClipMacroScales, withoutClipTracks } from './motion-tracks.js';
import { resolveTokenTier } from './tiers.js';
import { applyDesignTaste, DEFAULT_DESIGN_TASTE, synthesizeTastePatch } from './taste.js';

export interface FlatTokenEntry {
  path: string;
  type: TokenNode['$type'];
  rawValue: unknown;
  resolvedValue: unknown;
  description?: string;
  /** ref | sys | comp — explicit $tier or inferred from the path */
  tier: TokenTier;
}

export interface ResolvedDesignSystem {
  spec: ProjectCompositionSpec;
  tokens: Record<string, FlatTokenEntry>;
  /** Paths of `tokenOverrides` that can be reset, as listTokenEdits returns them */
  tokenEdits: string[];
  compiledColors: Record<string, CompiledColor>;
  synthPatch: SynthPatchSpec;
  ergonomics: ErgonomicsProfile;
  scriptProfile: ScriptTypographyProfile;
}

function cloneDeep<T>(val: T): T {
  return structuredClone(val);
}

function mergeTokenTrees(target: TokenTree, source?: TokenTree): TokenTree {
  if (!source) return target;
  for (const [key, val] of Object.entries(source)) {
    if (isTokenNode(val)) {
      target[key] = cloneDeep(val);
    } else if (typeof val === 'object' && val !== null) {
      const existing = target[key];
      if (!existing || isTokenNode(existing)) {
        target[key] = {};
      }
      mergeTokenTrees(target[key] as TokenTree, val as TokenTree);
    }
  }
  return target;
}

function flattenTokenTree(tree: TokenTree, prefix = '', out: Record<string, TokenNode> = {}): Record<string, TokenNode> {
  for (const [key, val] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (isTokenNode(val)) {
      out[path] = val;
    } else if (typeof val === 'object' && val !== null) {
      flattenTokenTree(val as TokenTree, path, out);
    }
  }
  return out;
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));

/** Applies the 5 Semantic Vibe Macros across resolved values in mathematical proportion */
function applyVibeMacrosToTokens(
  resolved: Record<string, FlatTokenEntry>,
  macros: VibeMacros,
  overriddenPaths?: Set<string>
): void {
  const m = { ...DEFAULT_VIBE_MACROS, ...macros };
  const sharpDelta = (m.sharpness - 0.5) * 2; // -1 (soft) .. +1 (sharp)
  const ornDelta = (m.ornamentDensity - 0.5) * 2; // -1 (minimal) .. +1 (ornate)
  const weightDelta = (m.motionWeight - 0.5) * 2; // -1 (snappy) .. +1 (weighty)
  const juiceDelta = (m.juiceIntensity - 0.5) * 2; // -1 (restrained) .. +1 (explosive)

  for (const [path, entry] of Object.entries(resolved)) {
    if (isTokenRef(entry.rawValue)) continue;
    if (overriddenPaths?.has(path)) continue;
    const val = entry.resolvedValue;
    if (!val || typeof val !== 'object') continue;

    if (entry.type === 'game.shape') {
      const shape = cloneDeep(val as GameShapeValue);
      if (sharpDelta > 0.45 && shape.silhouette === 'rounded') {
        shape.silhouette = 'chamfer';
      } else if (sharpDelta < -0.45 && shape.silhouette === 'chamfer') {
        shape.silhouette = 'rounded';
      }
      const cornerFactor = sharpDelta >= 0 ? lerp(1, 0.65, sharpDelta) : lerp(1, 1.55, -sharpDelta);
      shape.corners = shape.corners.map((c) => Math.max(0, Math.round(c * cornerFactor))) as [
        number,
        number,
        number,
        number,
      ];
      entry.resolvedValue = shape;
    } else if (entry.type === 'game.frame') {
      const frame = cloneDeep(val as GameFrameValue);
      frame.innerStrokeOpacity = clamp(frame.innerStrokeOpacity * (1 + ornDelta * 0.65), 0, 1);
      frame.ornamentSize = Math.max(0, Math.round(frame.ornamentSize * (1 + ornDelta * 0.5)));
      if (ornDelta < -0.65) {
        frame.ornamentKind = 'none';
        frame.innerStrokeStyle = 'none';
      } else if (ornDelta > 0.5 && frame.ornamentKind === 'none') {
        frame.ornamentKind = sharpDelta >= 0 ? 'bracket' : 'diamond';
        if (frame.innerStrokeStyle === 'none') frame.innerStrokeStyle = 'solid';
      }
      frame.bottomLipDepth = Math.max(0, Math.round(frame.bottomLipDepth * (1 + weightDelta * 0.4)));
      entry.resolvedValue = frame;
    } else if (entry.type === 'game.surface') {
      const surface = cloneDeep(val as GameSurfaceValue);
      surface.pattern.opacity = clamp(surface.pattern.opacity * (1 + ornDelta * 0.6), 0, 0.5);
      surface.sheenIntensity = clamp(surface.sheenIntensity * (1 + juiceDelta * 0.55), 0, 1);
      entry.resolvedValue = surface;
    } else if (entry.type === 'duration' && path.startsWith('motion.')) {
      const dur = cloneDeep(val as DurationValue);
      const scale = weightDelta >= 0 ? lerp(1, 1.45, weightDelta) : lerp(1, 0.68, -weightDelta);
      dur.value = Math.max(24, Math.round(dur.value * scale));
      entry.resolvedValue = dur;
    } else if (entry.type === 'motion.spring') {
      const sp = cloneDeep(val as SpringPhysicsValue);
      const isEffects = sp.domain === 'effects' || path.includes('effects');
      const isProductive = sp.scheme === 'productive' || path.endsWith('.productive');
      const respScale = weightDelta >= 0 ? lerp(1, 1.4, weightDelta) : lerp(1, 0.7, -weightDelta);
      const maxResp = isProductive ? 250 : 900;
      sp.responseMs = clamp(Math.round(sp.responseMs * respScale), 60, maxResp);
      if (isEffects) {
        // Effects domain (opacity/color/surface) MUST stay critically damped (zero overshoot)
        sp.domain = 'effects';
        sp.dampingRatio = Math.max(1.0, Number(sp.dampingRatio.toFixed(3)));
        sp.bounce = 0;
      } else {
        const minZeta = isProductive ? 0.78 : 0.42;
        sp.dampingRatio = Number(
          clamp(sp.dampingRatio - juiceDelta * 0.16 + weightDelta * 0.08, minZeta, 1.25).toFixed(3)
        );
        sp.bounce =
          sp.dampingRatio <= 1
            ? Number(Math.max(0, 1 - sp.dampingRatio).toFixed(2))
            : Number(Math.max(-0.35, 1 / sp.dampingRatio - 1).toFixed(2));
      }
      entry.resolvedValue = sp;
    } else if (entry.type === 'motion.phase') {
      const ph = cloneDeep(val as MotionPhaseValue);
      const scale = weightDelta >= 0 ? lerp(1, 1.4, weightDelta) : lerp(1, 0.72, -weightDelta);
      ph.durationMs = Math.max(40, Math.round(ph.durationMs * scale));
      const jScale = juiceDelta >= 0 ? lerp(1, 1.35, juiceDelta) : lerp(1, 0.65, -juiceDelta);
      ph.offsetYPx = Math.round(ph.offsetYPx * jScale);
      entry.resolvedValue = ph;
    } else if (entry.type === 'motion.loop') {
      const lp = cloneDeep(val as MotionLoopValue);
      const scale = weightDelta >= 0 ? lerp(1, 1.3, weightDelta) : lerp(1, 0.78, -weightDelta);
      lp.periodMs = Math.max(360, Math.round(lp.periodMs * scale));
      const ampScale = juiceDelta >= 0 ? lerp(1, 1.35, juiceDelta) : lerp(1, 0.6, -juiceDelta);
      lp.amplitude = clamp(Number((lp.amplitude * ampScale).toFixed(2)), 0.05, 1);
      entry.resolvedValue = lp;
    } else if (entry.type === 'motion.feedback') {
      const fb = cloneDeep(val as { durationMs: number; secondaryDurationMs: number; factor: number; minScale: number });
      const scale = weightDelta >= 0 ? lerp(1, 1.25, weightDelta) : lerp(1, 0.8, -weightDelta);
      fb.durationMs = Math.max(80, Math.round(fb.durationMs * scale));
      fb.secondaryDurationMs = Math.max(60, Math.round(fb.secondaryDurationMs * scale));
      entry.resolvedValue = fb;
    } else if (entry.type === 'motion.inputProfile') {
      const ip = cloneDeep(val as { focusTravelMs: number; motionScale: number });
      const scale = weightDelta >= 0 ? lerp(1, 1.25, weightDelta) : lerp(1, 0.78, -weightDelta);
      if (ip.focusTravelMs > 0) {
        ip.focusTravelMs = Math.max(60, Math.round(ip.focusTravelMs * scale));
      }
      entry.resolvedValue = ip;
    } else if (entry.type === 'motion.clip') {
      const cl = cloneDeep(val as MotionClipValue);
      const { durationScale: scale, juiceScale: jScale } = resolveClipMacroScales(m);
      const minDur = cl.iterations === 0 ? 360 : 60;
      cl.durationMs = Math.max(minDur, Math.round(cl.durationMs * scale));
      if (cl.domain === 'spatial' && Array.isArray(cl.keyframes)) {
        cl.keyframes = cl.keyframes.map((kf) => ({
          ...kf,
          ...(typeof kf.translateX === 'number'
            ? { translateX: Number((kf.translateX * jScale).toFixed(2)) }
            : {}),
          ...(typeof kf.translateY === 'number'
            ? { translateY: Number((kf.translateY * jScale).toFixed(2)) }
            : {}),
          ...(typeof kf.rotateDeg === 'number'
            ? { rotateDeg: Number((kf.rotateDeg * jScale).toFixed(2)) }
            : {}),
        }));
      }
      entry.resolvedValue = cl;
    } else if (entry.type === 'juice.trauma') {
      const tr = cloneDeep(val as TraumaBudgetValue);
      const jScale = juiceDelta >= 0 ? lerp(1, 1.45, juiceDelta) : lerp(1, 0.45, -juiceDelta);
      tr.addTrauma = clamp(Number((tr.addTrauma * jScale).toFixed(3)), 0, 1);
      tr.maxOffsetPx = Math.max(0, Number((tr.maxOffsetPx * jScale).toFixed(1)));
      entry.resolvedValue = tr;
    }
  }
}

function applyAudioWarmthMacro(patch: SynthPatchSpec, audioWarmth: number): SynthPatchSpec {
  const out = cloneDeep(patch);
  const wDelta = (audioWarmth - 0.5) * 2; // -1 (cold/crisp) .. +1 (warm/organic)
  out.body.baseHz = Math.round(clamp(out.body.baseHz * (wDelta >= 0 ? lerp(1, 0.78, wDelta) : lerp(1, 1.22, -wDelta)), 180, 2400));
  out.tail.lowpassCutoffHz = Math.round(
    clamp(out.tail.lowpassCutoffHz * (wDelta >= 0 ? lerp(1, 0.65, wDelta) : lerp(1, 1.4, -wDelta)), 800, 14000)
  );
  out.adsr.attackMs = Number(
    clamp(out.adsr.attackMs * (wDelta >= 0 ? lerp(1, 1.6, wDelta) : lerp(1, 0.6, -wDelta)), 1, 60).toFixed(1)
  );
  return out;
}

/** Lays flat path -> value deltas (e.g. {"color.accent.primary": {l: 0.7, c: 0.18, h: 30}}) over the tokens below */
function applyTokenLayer(flatNodes: Record<string, TokenNode>, layer: Record<string, unknown> = {}): void {
  for (const [path, value] of Object.entries(layer)) {
    if (flatNodes[path]) {
      flatNodes[path] = isTokenNode(value)
        ? { ...flatNodes[path], ...cloneDeep(value) }
        : { ...flatNodes[path], $value: cloneDeep(value) as never };
    } else if (isTokenNode(value)) {
      flatNodes[path] = cloneDeep(value);
    }
  }
}

/** The tokens `tokenOverrides` lie on */
function readBaseNodes(registry: GdtRegistry, spec: ProjectCompositionSpec): Record<string, TokenNode> {
  const foundation: TokenTree = {};
  mergeTokenTrees(foundation, registry.coreTokens);
  const flatNodes = flattenTokenTree(foundation);
  applyDesignTaste(flatNodes, { ...DEFAULT_DESIGN_TASTE, ...spec.taste });

  applyTokenLayer(flatNodes, spec.authoredDesign?.tokens);
  return flatNodes;
}

/** All layers laid over each other, with references left as written. Unlike composing, it cannot fail on one. */
export function readTokenNodes(registry: GdtRegistry, spec: ProjectCompositionSpec): Record<string, TokenNode> {
  const nodes = readBaseNodes(registry, spec);
  applyTokenLayer(nodes, spec.tokenOverrides);
  return nodes;
}

function editsOver(base: Record<string, TokenNode>, overrides: Record<string, unknown> = {}): string[] {
  return Object.keys(overrides).filter((path) => Object.hasOwn(base, path) || !isTokenNode(overrides[path]));
}

/** Paths of `tokenOverrides` that change a token lying below. A whole node on a path of its own defines a token instead. */
export function listTokenEdits(registry: GdtRegistry, spec: ProjectCompositionSpec): string[] {
  return editsOver(readBaseNodes(registry, spec), spec.tokenOverrides);
}

/** Composes all layers, resolves {alias} references with cycle detection, and compiles perceptual colors */
export function composeDesignSystem(
  registry: GdtRegistry,
  spec: ProjectCompositionSpec
): ResolvedDesignSystem {
  const flatNodes = readBaseNodes(registry, spec);
  const tokenEdits = editsOver(flatNodes, spec.tokenOverrides);
  applyTokenLayer(flatNodes, spec.tokenOverrides);

  const resolved: Record<string, FlatTokenEntry> = {};
  const visiting = new Set<string>();

  function resolveValue(val: unknown, originPath: string): unknown {
    if (isTokenRef(val)) {
      const refPath = val.slice(1, -1);
      if (visiting.has(refPath)) {
        throw new Error(`Circular token reference detected: ${[...visiting, refPath].join(' -> ')}`);
      }
      const target = flatNodes[refPath];
      if (!target) {
        throw new Error(`Unresolved token reference '${val}' in '${originPath}'`);
      }
      visiting.add(refPath);
      const out = resolveValue(withoutComponentStyle(target.$type, withoutClipTracks(target.$value)), refPath);
      visiting.delete(refPath);
      return out;
    }
    if (Array.isArray(val)) {
      return val.map((item) => resolveValue(item, originPath));
    }
    if (typeof val === 'object' && val !== null) {
      const obj: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(val)) {
        obj[k] = resolveValue(v, originPath);
      }
      return obj;
    }
    return val;
  }

  for (const [path, node] of Object.entries(flatNodes)) {
    visiting.clear();
    visiting.add(path);
    resolved[path] = {
      path,
      type: node.$type,
      rawValue: node.$value,
      resolvedValue: resolveValue(withoutComponentStyle(node.$type, withoutClipTracks(node.$value)), path),
      description: node.$description,
      tier: resolveTokenTier(path, node.$tier),
    };
  }

  applyVibeMacrosToTokens(
    resolved,
    spec.vibeMacros,
    new Set(Object.keys(spec.tokenOverrides ?? {}))
  );

  const ergonomics =
    registry.ergonomicsProfiles[spec.ergonomicsProfile] ??
    Object.values(registry.ergonomicsProfiles)[0];
  const scriptProfile =
    registry.scriptProfiles[spec.localeScript] ?? Object.values(registry.scriptProfiles)[0];

  // Apply Ergonomics & Script typography safeguards to typography/sizing dimensions
  for (const [path, entry] of Object.entries(resolved)) {
    if (isTokenRef(entry.rawValue)) continue;
    if (entry.type === 'dimension' && typeof entry.resolvedValue === 'object' && entry.resolvedValue !== null) {
      const dim = cloneDeep(entry.resolvedValue as { value: number; unit: 'px' | 'rem' | '%' });
      if (dim.unit === 'px' && path.startsWith('typography.size.')) {
        const scaled = dim.value * ergonomics.textScaleMultiplier + scriptProfile.minFontPxOffset;
        dim.value = Math.max(ergonomics.minFontPx, Math.round(scaled));
        entry.resolvedValue = dim;
      } else if (dim.unit === 'px' && path.startsWith('sizing.control.')) {
        const scaled = dim.value * ergonomics.uiScaleMultiplier;
        dim.value = Math.max(ergonomics.minHitTargetPx, Math.round(scaled));
        entry.resolvedValue = dim;
      }
    }
  }

  // Propagate post-scaled values through direct {alias} tokens
  const resolvePostScaled = (val: unknown): unknown => {
    if (isTokenRef(val)) {
      const refEntry = resolved[val.slice(1, -1)];
      if (!refEntry) return val;
      return isTokenRef(refEntry.rawValue) ? resolvePostScaled(refEntry.rawValue) : cloneDeep(refEntry.resolvedValue);
    }
    if (Array.isArray(val)) return val.map(resolvePostScaled);
    if (typeof val === 'object' && val !== null) {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(val)) out[k] = resolvePostScaled(v);
      return out;
    }
    return val;
  };

  for (const entry of Object.values(resolved)) {
    if (isTokenRef(entry.rawValue)) {
      entry.resolvedValue = resolvePostScaled(entry.rawValue);
    } else if (
      (entry.type === 'motion.transition' ||
        entry.type === 'motion.inputProfile' ||
        entry.type === 'motion.clip') &&
      entry.rawValue &&
      typeof entry.rawValue === 'object' &&
      entry.resolvedValue &&
      typeof entry.resolvedValue === 'object'
    ) {
      const rawObj = entry.rawValue as Record<string, unknown>;
      const resObj = entry.resolvedValue as Record<string, unknown>;
      for (const [k, v] of Object.entries(rawObj)) {
        if (isTokenRef(v)) {
          resObj[k] = resolvePostScaled(v);
        }
      }
      if (
        entry.type === 'motion.clip' &&
        !spec.tokenOverrides?.[entry.path] &&
        resObj.durationRef &&
        typeof resObj.durationRef === 'object' &&
        'value' in (resObj.durationRef as Record<string, unknown>) &&
        typeof (resObj.durationRef as { value?: unknown }).value === 'number'
      ) {
        const refMs = Math.round((resObj.durationRef as { value: number }).value);
        if (refMs >= 40) resObj.durationMs = refMs;
      }
    }
  }
  bakeMotionClipTracks(resolved, spec);
  bakeComponentStyles(resolved);

  // Compile all colors & semantic.dual colors through perceptual OKLCH + CVD pipeline
  const compiledColors: Record<string, CompiledColor> = {};
  const isSemanticPath = (p: string) => p.startsWith('semantic.');

  for (const [path, entry] of Object.entries(resolved)) {
    if (entry.type === 'color') {
      const oklch = entry.resolvedValue as OklchColorValue;
      const strip = spec.semanticHueStripTest && isSemanticPath(path);
      compiledColors[path] = compileOklchColor(oklch, spec.colorVisionMode, strip);
    } else if (entry.type === 'semantic.dual') {
      const dual = entry.resolvedValue as DualEncodedSemanticValue;
      if (typeof dual.color === 'object' && dual.color !== null && 'l' in dual.color) {
        compiledColors[path] = compileOklchColor(
          dual.color,
          spec.colorVisionMode,
          spec.semanticHueStripTest
        );
      }
    }
  }

  const rawPatch = synthesizeTastePatch({
    ...DEFAULT_DESIGN_TASTE,
    ...spec.taste,
    soundMaterial: spec.taste?.soundMaterial,
  });
  const synthPatch = applyAudioWarmthMacro(rawPatch, spec.vibeMacros.audioWarmth);

  return {
    spec: cloneDeep(spec),
    tokens: resolved,
    tokenEdits,
    compiledColors,
    synthPatch,
    ergonomics,
    scriptProfile,
  };
}
