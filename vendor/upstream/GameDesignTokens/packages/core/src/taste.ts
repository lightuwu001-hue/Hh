import {
  DEFAULT_VIBE_MACROS,
  type DesignTaste,
  type DesignPalette,
  type GdtRegistry,
  type OklchColorValue,
  type ProjectCompositionSpec,
  type SoundMaterialId,
  type SynthPatchSpec,
  type TokenNode,
} from '@gdt/schema';
import { compileOklchColor, contrastRatio } from './color.js';
import { DEFAULT_REGISTRY } from './registry/index.js';

export interface SoundMaterialPreset {
  id: SoundMaterialId;
  titleKo: string;
  descKo: string;
  referenceKo: string;
  waveform: SynthPatchSpec['body']['waveform'];
  pitchHz: number;
  soundTail: number;
  transient: SynthPatchSpec['transient'];
  fmRatio: number;
  fmIndex: number;
  pitchStartMultiplier: number;
  pitchSweepMs: number;
  overtoneRatio: number;
  overtoneGain: number;
  lowpassCutoffHz: number;
  resonanceQ: number;
  attackMs: number;
  decayMs: number;
  sustainLevel: number;
  baseReleaseMs: number;
  masterGain: number;
}

export const SOUND_MATERIAL_PRESETS: Record<SoundMaterialId, SoundMaterialPreset> = {
  'soft-tactile': {
    id: 'soft-tactile',
    titleKo: '소프트 택타일',
    descKo: '콘솔 표준의 둥글고 단정한 저중음 톡·클릭 (피로도 최저)',
    referenceKo: 'Switch · 현대 콘솔 UI',
    waveform: 'sine',
    pitchHz: 340,
    soundTail: 0.14,
    transient: { enabled: true, filterType: 'bandpass', cutoffHz: 1350, q: 1.1, gain: 0.24, durationMs: 11 },
    fmRatio: 2.0,
    fmIndex: 0.05,
    pitchStartMultiplier: 1.48,
    pitchSweepMs: 22,
    overtoneRatio: 2.0,
    overtoneGain: 0.08,
    lowpassCutoffHz: 1850,
    resonanceQ: 0.8,
    attackMs: 3.5,
    decayMs: 52,
    sustainLevel: 0.08,
    baseReleaseMs: 42,
    masterGain: 0.62,
  },
  'wood-paper': {
    id: 'wood-paper',
    titleKo: '목재 · 종이',
    descKo: '따뜻한 마림바 공명과 부드러운 양피지 마찰 질감',
    referenceKo: '카드 · 코지 · 클래식 RPG',
    waveform: 'sine',
    pitchHz: 290,
    soundTail: 0.18,
    transient: { enabled: true, filterType: 'bandpass', cutoffHz: 1050, q: 1.0, gain: 0.30, durationMs: 16 },
    fmRatio: 1.5,
    fmIndex: 0.08,
    pitchStartMultiplier: 1.56,
    pitchSweepMs: 26,
    overtoneRatio: 2.0,
    overtoneGain: 0.07,
    lowpassCutoffHz: 1480,
    resonanceQ: 0.9,
    attackMs: 4.0,
    decayMs: 58,
    sustainLevel: 0.07,
    baseReleaseMs: 48,
    masterGain: 0.66,
  },
  'glass-ceramic': {
    id: 'glass-ceramic',
    titleKo: '유리 · 세라믹',
    descKo: '공기감 있는 스윕과 둥근 사인파 배음의 맑은 공명',
    referenceKo: '판타지 · JRPG · 미니멀',
    waveform: 'sine',
    pitchHz: 410,
    soundTail: 0.34,
    transient: { enabled: true, filterType: 'bandpass', cutoffHz: 1850, q: 1.2, gain: 0.18, durationMs: 12 },
    fmRatio: 2.0,
    fmIndex: 0.16,
    pitchStartMultiplier: 1.22,
    pitchSweepMs: 20,
    overtoneRatio: 2.0,
    overtoneGain: 0.14,
    lowpassCutoffHz: 2300,
    resonanceQ: 0.9,
    attackMs: 6.5,
    decayMs: 82,
    sustainLevel: 0.12,
    baseReleaseMs: 70,
    masterGain: 0.58,
  },
  'muted-tech': {
    id: 'muted-tech',
    titleKo: '절제된 테크',
    descKo: '날카로운 비프 대신 둔탁한 기계 스위치와 정밀 펄스',
    referenceKo: '택티컬 · Sci-Fi · HUD',
    waveform: 'triangle',
    pitchHz: 350,
    soundTail: 0.10,
    transient: { enabled: true, filterType: 'bandpass', cutoffHz: 1700, q: 1.4, gain: 0.28, durationMs: 9 },
    fmRatio: 2.0,
    fmIndex: 0.12,
    pitchStartMultiplier: 1.38,
    pitchSweepMs: 18,
    overtoneRatio: 2.0,
    overtoneGain: 0.08,
    lowpassCutoffHz: 1950,
    resonanceQ: 0.85,
    attackMs: 2.5,
    decayMs: 46,
    sustainLevel: 0.06,
    baseReleaseMs: 36,
    masterGain: 0.60,
  },
  'warm-retro': {
    id: 'warm-retro',
    titleKo: '소프트 레트로',
    descKo: '로우패스로 모서리를 둥글게 다듬은 따뜻한 픽셀 칩',
    referenceKo: '인디 · 픽셀 · 아케이드',
    waveform: 'square',
    pitchHz: 370,
    soundTail: 0.12,
    transient: { enabled: true, filterType: 'bandpass', cutoffHz: 1500, q: 1.1, gain: 0.20, durationMs: 8 },
    fmRatio: 2.0,
    fmIndex: 0.04,
    pitchStartMultiplier: 1.44,
    pitchSweepMs: 16,
    overtoneRatio: 2.0,
    overtoneGain: 0.08,
    lowpassCutoffHz: 1620,
    resonanceQ: 0.8,
    attackMs: 2.0,
    decayMs: 48,
    sustainLevel: 0.10,
    baseReleaseMs: 38,
    masterGain: 0.54,
  },
};

export const SOUND_MATERIAL_LIST: SoundMaterialPreset[] = Object.values(SOUND_MATERIAL_PRESETS);

export const DEFAULT_DESIGN_TASTE: DesignTaste = {
  hue: 210,
  chroma: 0.13,
  brightness: 0.24,
  contrast: 0.6,
  silhouette: 'rounded',
  corners: 10,
  ornament: 'none',
  pattern: 'none',
  texture: 0.25,
  depth: 0.35,
  fontFamily: ['system-ui', 'Malgun Gothic', 'sans-serif'],
  typeScale: 1,
  spacing: 1,
  motionSpeed: 1,
  bounce: 0.25,
  motionSteps: 0,
  soundMaterial: 'soft-tactile',
  waveform: 'sine',
  pitchHz: 340,
  soundTail: 0.14,
};

export function createTasteComposition(
  projectName = 'GameUI',
  registry: GdtRegistry = DEFAULT_REGISTRY,
): ProjectCompositionSpec {
  return {
    projectName,
    taste: structuredClone(DEFAULT_DESIGN_TASTE),
    vibeMacros: { ...DEFAULT_VIBE_MACROS },
    ergonomicsProfile: 'desktop-hd',
    localeScript: 'latin',
    colorVisionMode: 'normal',
    semanticHueStripTest: false,
    inputGlyphMode: 'keyboard-mouse',
    selectedScreens: [],
    plannedScreens: [],
    tokenOverrides: {},
  };
}

export const DESIGN_PALETTE_TOKEN_PATHS = {
  canvas: 'color.surface.canvas',
  panel: 'color.surface.panel',
  card: 'color.surface.card',
  border: 'color.border.default',
  text: 'color.text.primary',
  secondaryText: 'color.text.secondary',
  accent: 'color.accent.primary',
  secondaryAccent: 'color.accent.secondary',
} satisfies Record<keyof DesignPalette, string>;

export function paletteAccentText(palette: DesignPalette): OklchColorValue {
  const accent = compileOklchColor(palette.accent);
  if (contrastRatio(compileOklchColor(palette.text), accent) >= 4.5) return palette.text;
  const white = { l: 1, c: 0, h: 0 };
  return contrastRatio(compileOklchColor(white), accent) >= 4.5 ? white : { l: 0, c: 0, h: 0 };
}

function assignColor(nodes: Record<string, TokenNode>, path: string, value: OklchColorValue): void {
  nodes[path] = { ...nodes[path], $type: 'color', $value: { ...value } };
}

function applyPaletteColors(nodes: Record<string, TokenNode>, palette: DesignPalette, depth: number): void {
  for (const role of Object.keys(DESIGN_PALETTE_TOKEN_PATHS) as Array<keyof DesignPalette>) {
    assignColor(nodes, DESIGN_PALETTE_TOKEN_PATHS[role], palette[role]);
  }
  const derived = {
    'color.surface.panelGlass': { ...palette.panel, alpha: 0.92 - depth * 0.28 },
    'color.surface.elevated': palette.card,
    'color.surface.inset': palette.canvas,
    'color.border.subtle': { ...palette.border, alpha: 0.55 },
    'color.border.focus': palette.accent,
    'color.text.muted': palette.secondaryText,
    'color.text.onAccent': paletteAccentText(palette),
  };
  for (const [path, value] of Object.entries(derived)) assignColor(nodes, path, value);
}

function applyGeneratedColors(nodes: Record<string, TokenNode>, taste: DesignTaste): void {
  const { hue, brightness, chroma, contrast, depth } = taste;
  const secHue = taste.secondaryHue ?? (hue + 65) % 360;
  const light = brightness >= 0.57;
  const direction = light ? -1 : 1;
  const surfaceRange = Math.min(1, 0.2 + Math.abs(brightness - 0.57) * 5);
  const boundedLightness = (l: number) => Math.max(0.035, Math.min(0.985, l));
  const setColor = (path: string, l: number, c: number, h = hue, alpha = 1) => {
    assignColor(nodes, path, { l: boundedLightness(l), c, h, alpha });
  };

  for (const [role, shift] of Object.entries({
    canvas: 0, panel: 0.035, panelGlass: 0.04, card: 0.075,
    elevated: 0.12, inset: -0.035,
  })) {
    const l = brightness + direction * shift * surfaceRange;
    const fillLightness = light ? Math.max(0.58, l) : Math.min(0.55, l);
    setColor(`color.surface.${role}`, role === 'canvas' ? brightness : fillLightness, chroma * 0.16, hue,
      role === 'panelGlass' ? 0.92 - depth * 0.28 : 1);
  }

  for (const [role, l] of Object.entries(light
    ? { primary: 0.09, secondary: 0.16, muted: 0.23 }
    : { primary: 0.98, secondary: 0.94, muted: 0.89 })) {
    setColor(`color.text.${role}`, l, chroma * 0.08);
  }
  const accentLightness = light ? 0.42 - contrast * 0.1 : 0.68 + contrast * 0.16;
  setColor('color.accent.primary', accentLightness, chroma);
  setColor('color.accent.secondary', accentLightness, chroma * 0.88, secHue);
  setColor('color.border.focus', accentLightness, chroma);
  setColor('color.border.default', brightness + direction * (0.15 + contrast * 0.18), chroma * 0.38);
  setColor('color.border.subtle', brightness + direction * (0.08 + contrast * 0.08), chroma * 0.28);
  setColor('color.text.onAccent', light ? 0.98 : 0.09, chroma * 0.08);
}

export function applyDesignTaste(nodes: Record<string, TokenNode>, taste: DesignTaste): void {
  const { palette, depth } = taste;
  if (palette) applyPaletteColors(nodes, palette, depth);
  else applyGeneratedColors(nodes, taste);

  if (taste.semanticPalette) {
    if (taste.semanticPalette.positive) assignColor(nodes, 'color.accent.positive', taste.semanticPalette.positive);
    if (taste.semanticPalette.warning) assignColor(nodes, 'color.accent.warning', taste.semanticPalette.warning);
    if (taste.semanticPalette.danger) assignColor(nodes, 'color.accent.danger', taste.semanticPalette.danger);
  }

  for (const [path, node] of Object.entries(nodes)) {
    const value = node.$value;
    if (typeof value !== 'object' || value === null) continue;
    if (node.$type === 'game.shape' && 'corners' in value) {
      const corner = taste.silhouette === 'rect' ? 0 : Math.round(taste.corners * (path === 'shape.badge' ? 0.55 : 1));
      Object.assign(value, {
        silhouette: taste.silhouette, corners: [corner, corner, corner, corner],
        skewDeg: taste.silhouette === 'skew' ? -8 : undefined,
      });
    } else if (node.$type === 'game.frame' && 'ornamentKind' in value) {
      const lipBase = taste.bottomLipDepth !== undefined
        ? taste.bottomLipDepth
        : Math.round(depth * (path === 'frame.button' ? 7 : 9));
      const strokeBase = taste.strokeWidth !== undefined ? taste.strokeWidth : value.strokeWidth;
      Object.assign(value, {
        strokeWidth: path === 'frame.input' ? Math.max(1, strokeBase) : strokeBase,
        innerStrokeStyle: taste.innerStrokeStyle ?? value.innerStrokeStyle,
        dividerStyle: taste.dividerStyle ?? value.dividerStyle,
        ornamentKind: taste.ornament,
        ornamentSize: taste.ornament === 'none' ? 0 : value.ornamentSize || 8,
        bottomLipDepth: path === 'frame.input' ? 0 : path === 'frame.button' ? Math.min(lipBase, 7) : lipBase,
      });
    } else if (node.$type === 'game.surface' && 'glassBlurPx' in value && path.startsWith('surface.')) {
      const sheenBase = taste.sheenIntensity !== undefined ? taste.sheenIntensity : depth * 0.7;
      const blurBase = taste.glassBlurPx !== undefined ? taste.glassBlurPx : Math.round(depth * 16);
      if (path === 'surface.panel') {
        Object.assign(value.pattern, { kind: taste.pattern, opacity: taste.texture * 0.28 });
        value.sheenIntensity = sheenBase;
        value.glassBlurPx = blurBase;
      } else if (path === 'surface.panelGlass') {
        Object.assign(value.pattern, { kind: taste.pattern, opacity: taste.texture * 0.14 });
        value.sheenIntensity = Math.min(1, 0.12 + sheenBase * 0.9);
        value.glassBlurPx = Math.max(8, blurBase > 0 ? blurBase + 4 : Math.round(6 + depth * 18));
      } else if (path === 'surface.inset') {
        value.sheenIntensity = Math.min(0.25, depth * 0.08);
        value.glassBlurPx = 0;
      } else {
        Object.assign(value.pattern, {
          kind: taste.pattern,
          opacity: taste.pattern === 'none' ? 0 : taste.texture * 0.16,
        });
        value.sheenIntensity = sheenBase * 0.8;
        value.glassBlurPx = 0;
      }
    } else if (node.$type === 'dimension' && 'unit' in value && 'value' in value) {
      if (path.startsWith('typography.size.')) value.value = Math.round(value.value * taste.typeScale);
      if (path.startsWith('spacing.')) value.value = Math.round(value.value * taste.spacing);
      if (path === 'material.bevel.depth') {
        value.value = taste.bottomLipDepth !== undefined ? taste.bottomLipDepth : Math.round(depth * 8);
      }
      if (path === 'material.stroke.default' && taste.strokeWidth !== undefined) {
        value.value = taste.strokeWidth;
      }
      if (path === 'material.stroke.strong' && taste.strokeWidth !== undefined) {
        value.value = Math.max(1.5, Number((taste.strokeWidth * 1.5).toFixed(1)));
      }
    } else if (node.$type === 'duration' && 'unit' in value && 'value' in value && path.startsWith('motion.')) {
      value.value = Math.round(value.value / taste.motionSpeed);
    } else if (node.$type === 'motion.spring' && 'responseMs' in value) {
      const isEffects = value.domain === 'effects' || path.includes('effects');
      const isProductive = value.scheme === 'productive' || path.endsWith('.productive');
      const speed = Math.max(0.45, taste.motionSpeed);
      value.responseMs = Math.max(60, Math.round(value.responseMs / speed));
      if (isEffects) {
        value.domain = 'effects';
        value.dampingRatio = Math.max(1.0, value.dampingRatio);
        value.bounce = 0;
      } else if (isProductive) {
        value.responseMs = Math.min(240, value.responseMs);
        value.dampingRatio = Number(Math.max(0.82, Math.min(1.15, value.dampingRatio + (0.25 - taste.bounce) * 0.2)).toFixed(3));
        value.bounce = value.dampingRatio <= 1 ? Number(Math.max(0, 1 - value.dampingRatio).toFixed(2)) : 0;
      } else {
        value.dampingRatio = Number(Math.max(0.38, Math.min(1.18, 1.08 - taste.bounce * 0.62)).toFixed(3));
        value.bounce = value.dampingRatio <= 1 ? Number(Math.max(0, 1 - value.dampingRatio).toFixed(2)) : Number(Math.max(-0.35, 1 / value.dampingRatio - 1).toFixed(2));
      }
    } else if (node.$type === 'motion.stepped' && 'pixelSnap' in value) {
      value.scaleSteps = taste.motionSteps;
      value.pixelSnap = taste.motionSteps > 0 ? 2 : 0;
    } else if (node.$type === 'game.elevation' && 'offsetY' in value) {
      const shadowScale = taste.shadowOpacity !== undefined
        ? Math.max(0.15, Math.min(1.6, taste.shadowOpacity / 0.42))
        : Math.max(0.4, Math.min(1.4, 0.55 + depth * 0.9));
      if (value.opacity > 0) {
        value.opacity = Number(Math.max(0.08, Math.min(0.88, value.opacity * shadowScale)).toFixed(2));
      }
      if (taste.silhouette === 'rect' && taste.motionSteps > 0 && value.offsetY > 0) {
        value.hardEdge = true;
        value.blurPx = 0;
      }
    } else if (node.$type === 'game.scrim' && 'dimOpacity' in value) {
      if (taste.glassBlurPx === 0) {
        value.blurPx = Math.min(value.blurPx, 2);
      } else if (taste.glassBlurPx !== undefined && taste.glassBlurPx > 12) {
        value.blurPx = Math.min(24, Math.round(value.blurPx * 1.25));
      }
    } else if (node.$type === 'motion.phase' && 'easing' in value) {
      value.durationMs = Math.max(50, Math.round(value.durationMs / Math.max(0.4, taste.motionSpeed)));
      if (path.startsWith('motion.in.') && Array.isArray(value.easing) && value.easing.length === 4) {
        if (path === 'motion.in.modal') {
          value.easing = [0.22, Number((1.0 + taste.bounce * 0.36).toFixed(2)), 0.36, 1.0];
        }
      }
    } else if (node.$type === 'motion.loop' && 'periodMs' in value) {
      value.periodMs = Math.max(400, Math.round(value.periodMs / Math.max(0.4, taste.motionSpeed)));
      if (taste.motionSteps > 0) {
        value.waveform = 'stepped';
      }
    }
  }

  if (taste.shadowOpacity !== undefined && nodes['material.shadow.opacity']) {
    nodes['material.shadow.opacity'] = {
      ...nodes['material.shadow.opacity'],
      $type: 'number',
      $value: Number(Math.max(0, Math.min(1, taste.shadowOpacity)).toFixed(2)),
    };
  }

  if (taste.headingWeight !== undefined && nodes['typography.weight.bold']) {
    nodes['typography.weight.bold'] = {
      ...nodes['typography.weight.bold'],
      $type: 'fontWeight',
      $value: taste.headingWeight,
    };
  }

  nodes['typography.family.display'] = {
    ...nodes['typography.family.display'],
    $type: 'fontFamily',
    $value: [...(taste.displayFontFamily ?? taste.fontFamily)],
  };
  nodes['typography.family.ui'] = {
    ...nodes['typography.family.ui'],
    $type: 'fontFamily',
    $value: [...taste.fontFamily],
  };
  if (taste.monoFontFamily && nodes['typography.family.mono']) {
    nodes['typography.family.mono'] = {
      ...nodes['typography.family.mono'],
      $type: 'fontFamily',
      $value: [...taste.monoFontFamily],
    };
  }
}

export function resolveSoundMaterialId(taste: DesignTaste): SoundMaterialId {
  if (taste.soundMaterial && taste.soundMaterial in SOUND_MATERIAL_PRESETS) {
    return taste.soundMaterial;
  }
  if (taste.waveform === 'square' || taste.waveform === 'sawtooth') return 'warm-retro';
  if (taste.waveform === 'sine' && taste.soundTail >= 0.32) return 'glass-ceramic';
  if (taste.waveform === 'sine' && taste.pitchHz <= 380) return 'wood-paper';
  return 'soft-tactile';
}

export function synthesizeTastePatch(taste: DesignTaste): SynthPatchSpec {
  const materialId = resolveSoundMaterialId(taste);
  const preset = SOUND_MATERIAL_PRESETS[materialId];
  // Legacy projects saved without soundMaterial often had harsh 540Hz+ defaults; normalize into warm pocket.
  const rawPitch = Number.isFinite(taste.pitchHz) ? taste.pitchHz : preset.pitchHz;
  const baseHz = taste.soundMaterial
    ? Math.round(Math.max(180, Math.min(520, rawPitch)))
    : Math.round(Math.max(210, Math.min(440, rawPitch > 460 ? preset.pitchHz : rawPitch)));
  const tail = Number.isFinite(taste.soundTail)
    ? Math.max(0, Math.min(1, taste.soundTail))
    : preset.soundTail;
  const waveform = taste.soundMaterial ? taste.waveform : preset.waveform;

  return {
    id: `project-synth-${materialId}`,
    name: preset.titleKo,
    description: preset.descKo,
    transient: { ...preset.transient },
    body: {
      waveform,
      baseHz,
      fmRatio: preset.fmRatio,
      fmIndex: preset.fmIndex,
      pitchStartMultiplier: preset.pitchStartMultiplier,
      pitchSweepMs: preset.pitchSweepMs,
      overtoneRatio: preset.overtoneRatio,
      overtoneGain: preset.overtoneGain,
    },
    tail: {
      lowpassCutoffHz: preset.lowpassCutoffHz,
      resonanceQ: preset.resonanceQ,
      delayMs: Math.round(18 + tail * 56),
      delayFeedbackGain: Number((tail * 0.18).toFixed(3)),
    },
    adsr: {
      attackMs: preset.attackMs,
      decayMs: preset.decayMs,
      sustainLevel: preset.sustainLevel,
      releaseMs: Math.round(preset.baseReleaseMs + tail * 150),
      masterGain: preset.masterGain,
    },
  };
}
