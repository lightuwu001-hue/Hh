/**
 * @gdt/core — AI-Native Concept Draft Synthesizer & 5-Pillar Materializer
 * Converts free-form game concepts + reference images + refinement feedback into
 * 4 structurally distinct 5-Pillar abbreviated drafts, and materializes mixed
 * pillar selections cleanly into a ProjectCompositionSpec.
 */

import {
  DEFAULT_VIBE_MACROS,
  type ConceptDraft,
  type ConceptDraftSession,
  type ConceptReferenceImage,
  type CoreTokenPillarId,
  type DesignPalette,
  type DesignTaste,
  type DraftColorPillar,
  type DraftPillars,
  type DraftPillarSelection,
  type DraftShapePillar,
  type DraftSpacingPillar,
  type DraftSurfacePillar,
  type DraftTypographyPillar,
  type OklchColorValue,
  type ProjectCompositionSpec,
  type UiStyleContract,
} from '@gdt/schema';
import { compileOklchColor, contrastRatio } from './color.js';
import { DEFAULT_DESIGN_TASTE } from './taste.js';

export function createEmptyDraftSession(): ConceptDraftSession {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    round: 0,
    prompt: '',
    references: [],
    drafts: [],
    pinnedDraftIds: [],
    pillarSelection: {},
    feedbackHistory: [],
    aiStatus: {
      mode: 'local-engine',
      pendingRequest: false,
      lastMessage: '컨셉 텍스트나 레퍼런스 이미지를 입력해 4가지 톤 분기 시안을 생성하세요.',
    },
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function wrapHue(h: number): number {
  return ((h % 360) + 360) % 360;
}

function buildPaletteFromSeeds(opts: {
  baseHue: number;
  accentHue: number;
  secondaryHue?: number;
  isLight: boolean;
  saturation: number;
  contrastBoost?: number;
  warmthShift?: number;
}): DesignPalette {
  const {
    baseHue,
    accentHue,
    secondaryHue = wrapHue(accentHue + 52),
    isLight,
    saturation,
    contrastBoost = 0,
    warmthShift = 0,
  } = opts;
  const h = wrapHue(baseHue + warmthShift);
  const ah = wrapHue(accentHue + warmthShift * 0.5);
  const sh = wrapHue(secondaryHue + warmthShift * 0.5);
  const neutralC = clamp(saturation * 0.14, 0.005, 0.036);
  const accentC = clamp(saturation, 0.08, 0.25);

  if (isLight) {
    const canvas: OklchColorValue = { l: clamp(0.945 - contrastBoost * 0.02, 0.86, 0.97), c: neutralC * 0.9, h };
    const panel: OklchColorValue = { l: clamp(0.975, 0.92, 0.99), c: neutralC * 0.65, h };
    const card: OklchColorValue = { l: clamp(0.91 - contrastBoost * 0.025, 0.82, 0.95), c: neutralC * 1.15, h };
    const border: OklchColorValue = { l: clamp(0.73 - contrastBoost * 0.12, 0.45, 0.82), c: neutralC * 1.8, h };
    const text: OklchColorValue = { l: 0.17, c: neutralC * 0.7, h };
    const secondaryText: OklchColorValue = { l: 0.4, c: neutralC * 0.9, h };
    const accent: OklchColorValue = { l: clamp(0.52 - contrastBoost * 0.05, 0.38, 0.62), c: accentC, h: ah };
    const secondaryAccent: OklchColorValue = { l: clamp(0.56, 0.42, 0.66), c: accentC * 0.85, h: sh };
    return { canvas, panel, card, border, text, secondaryText, accent, secondaryAccent };
  }

  const canvas: OklchColorValue = { l: clamp(0.145 - contrastBoost * 0.025, 0.09, 0.21), c: neutralC, h };
  const panel: OklchColorValue = { l: clamp(0.205 - contrastBoost * 0.015, 0.14, 0.27), c: neutralC * 1.1, h };
  const card: OklchColorValue = { l: clamp(0.265 + contrastBoost * 0.01, 0.2, 0.34), c: neutralC * 1.25, h };
  const border: OklchColorValue = { l: clamp(0.41 + contrastBoost * 0.12, 0.3, 0.64), c: neutralC * 2.1, h };
  const text: OklchColorValue = { l: 0.955, c: neutralC * 0.35, h };
  const secondaryText: OklchColorValue = { l: 0.74, c: neutralC * 0.75, h };
  const accent: OklchColorValue = { l: clamp(0.72 + contrastBoost * 0.04, 0.6, 0.84), c: accentC, h: ah };
  const secondaryAccent: OklchColorValue = { l: clamp(0.7, 0.58, 0.82), c: accentC * 0.85, h: sh };
  return { canvas, panel, card, border, text, secondaryText, accent, secondaryAccent };
}

function buildPaletteFromReference(ref: ConceptReferenceImage, forceLight?: boolean, contrastBoost = 0): DesignPalette | null {
  const colors = ref.extractedOklch;
  if (!colors || colors.length === 0) return null;

  const sortedByChroma = [...colors].sort((a, b) => b.c - a.c);
  const accentSrc = sortedByChroma[0]!;
  const secSrc = sortedByChroma.find((c) => Math.abs(wrapHue(c.h - accentSrc.h)) > 35) ?? sortedByChroma[1] ?? {
    ...accentSrc,
    h: wrapHue(accentSrc.h + 55),
  };
  const baseSrc = [...colors].sort((a, b) => a.c - b.c)[0] ?? accentSrc;
  const isLight = forceLight ?? ((ref.luminance ?? baseSrc.l) > 0.56);

  const pal = buildPaletteFromSeeds({
    baseHue: baseSrc.h,
    accentHue: accentSrc.h,
    secondaryHue: secSrc.h,
    isLight,
    saturation: clamp(Math.max(accentSrc.c, 0.13), 0.12, 0.24),
    contrastBoost,
  });

  // Ensure text contrast >= 4.5 on panel
  const panelC = compileOklchColor(pal.panel);
  if (contrastRatio(compileOklchColor(pal.text), panelC) < 4.5) {
    pal.text = isLight ? { l: 0.12, c: 0.01, h: baseSrc.h } : { l: 0.97, c: 0.008, h: baseSrc.h };
  }
  return pal;
}

interface PromptSignals {
  archetype: 'mmorpg2d' | 'anime' | 'gothic' | 'scifi' | 'cozy' | 'arcade' | 'eastern' | 'industrial' | 'minimal';
  isLight: boolean;
  explicitLight: boolean;
  baseHue: number;
  accentHue: number;
  secondaryHue: number;
  saturation: number;
  keywords: string[];
  rounder: number;     // -1 sharper .. +1 rounder
  warmer: number;      // -1 cooler .. +1 warmer
  cleaner: number;     // -1 ornate .. +1 minimal
  compact: number;     // -1 airy .. +1 compact
  flatter: number;     // -1 deeper bevel .. +1 flat
  highContrast: number;
}

function analyzeBrief(prompt: string, feedback?: string): PromptSignals {
  const text = `${prompt} ${feedback ?? ''}`.toLowerCase();
  const has = (re: RegExp) => re.test(text);

  let archetype: PromptSignals['archetype'] = 'minimal';
  let isLight = true;
  let explicitLight = false;
  let baseHue = 225;
  let accentHue = 248;
  let secondaryHue = 195;
  let saturation = 0.16;
  const keywords: string[] = [];

  if (has(/메이플|maplestory|라그나로크|트릭스터|테일즈위버|던파|던전앤파이터|엘소드|2d\s*mmorpg|2d\s*rpg|캐주얼\s*rpg/)) {
    archetype = 'mmorpg2d';
    isLight = true;
    baseHue = 220;
    accentHue = 52; // bright Maple orange-amber
    secondaryHue = 215; // crisp sky blue
    saturation = 0.19;
    keywords.push('2D 클래식 · 캐주얼 RPG');
  } else if (has(/블루아카이브|원신|붕괴|명조|니케|서브컬처|애니|미소녀|genshin|blue archive|honkai|anime|gacha/)) {
    archetype = 'anime';
    isLight = true;
    baseHue = 226;
    accentHue = 212;
    secondaryHue = 68;
    saturation = 0.17;
    keywords.push('서브컬처 · 클린 애니');
  } else if (has(/고딕|던전|판타지|다크판타지|중세|양피지|황동|소울|덱빌더|로스트아크|디아블로|마법|gothic|fantasy|medieval|dungeon|brass|parchment|souls|diablo/)) {
    archetype = 'gothic';
    isLight = false;
    baseHue = 38;
    accentHue = 72;
    secondaryHue = 22;
    saturation = 0.15;
    keywords.push('고딕 · 판타지');
  } else if (has(/코지|힐링|농장|퍼즐|캐주얼|귀여운|파스텔|수공예|티켓|종이|스타듀|동물의숲|cozy|casual|cute|pastel|craft|paper|wholesome|cafe|stardew/)) {
    archetype = 'cozy';
    isLight = true;
    baseHue = 78;
    accentHue = 38;
    secondaryHue = 152;
    saturation = 0.16;
    keywords.push('코지 · 수공예');
  } else if (has(/도트|픽셀|레트로|아케이드|팝|만화|카툰|네온팝|페르소나|액션|격투|pixel|retro|arcade|pop|cartoon|persona|8bit|16bit|brawler/)) {
    archetype = 'arcade';
    isLight = false;
    baseHue = 268;
    accentHue = 350;
    secondaryHue = 88;
    saturation = 0.22;
    keywords.push('아케이드 · 팝');
  } else if (has(/동양|무협|수묵|한지|먹|신선|청자|주홍|eastern|wuxia|ink|oriental|scroll|celadon/)) {
    archetype = 'eastern';
    isLight = has(/한지|밝|낮|백자|paper|light/);
    baseHue = 215;
    accentHue = 24;
    secondaryHue = 165;
    saturation = 0.16;
    keywords.push('동양 · 수묵');
  } else if (has(/생존|서바이벌|산업|밀리터리|공포|호러|아포칼립스|폐허|러스트|survival|industrial|horror|military|grunge|rust/)) {
    archetype = 'industrial';
    isLight = false;
    baseHue = 85;
    accentHue = 55;
    secondaryHue = 28;
    saturation = 0.15;
    keywords.push('서바이벌 · 인더스트리얼');
  } else if (has(/사이버|sf|네온|택티컬|발로란트|오버워치|우주|메카|홀로그램|fps|cyber|scifi|sci-fi|tactical|valorant|mecha|neon|hud/)) {
    archetype = 'scifi';
    isLight = false;
    baseHue = 232;
    accentHue = 198;
    secondaryHue = 315;
    saturation = 0.19;
    keywords.push('SF · 택티컬');
  } else {
    archetype = 'minimal';
    isLight = !has(/다크|어두운|밤|dark|night/);
    baseHue = 230;
    accentHue = 248;
    secondaryHue = 175;
    saturation = 0.15;
    keywords.push('모던 · 클린');
  }

  // Explicit light/dark override
  if (has(/밝은|라이트|화이트|낮|설원|양피지|종이|light|bright|daylight|white|cream/)) {
    isLight = true;
    explicitLight = true;
  }
  if (has(/어두운|다크|심연|밤|네온|블랙|dark|abyss|noir|night|obsidian/)) {
    isLight = false;
    explicitLight = true;
  }

  // Explicit color hue hints
  if (has(/빨강|붉은|크림슨|루비|피|crimson|red|scarlet/)) accentHue = 22;
  else if (has(/주황|오렌지|앰버|호박|황동|골드|금색|gold|amber|orange|brass/)) accentHue = 72;
  else if (has(/초록|에메랄드|포레스트|민트|독|emerald|green|mint|forest/)) accentHue = 152;
  else if (has(/청록|시안|아이스|빙결|사이언|cyan|ice|teal|aqua/)) accentHue = 205;
  else if (has(/파랑|블루|코발트|사파이어|blue|cobalt|sapphire/)) accentHue = 255;
  else if (has(/보라|퍼플|아케인|마법|바이올렛|purple|violet|arcane|magenta/)) accentHue = 302;
  else if (has(/핑크|분홍|로즈|네온핑크|pink|rose|hotpink/)) accentHue = 350;

  // Refinement & structural modifiers (especially from user feedback!)
  const rounder = (has(/둥글|부드럽|소프트|말랑|pill|round|soft/) ? 1 : 0)
    - (has(/각지|날카롭|샤프|챔퍼|직각|sharp|angular|chamfer|crisp/) ? 1 : 0);
  const warmer = (has(/따뜻|웜|황동|우드|종이|warm|amber|wood/) ? 1 : 0)
    - (has(/차갑|쿨|메탈|빙결|냉철|cold|cool|steel|icy/) ? 1 : 0);
  const cleaner = (has(/깔끔|심플|단순|미니멀|절제|clean|simple|minimal/) ? 1 : 0)
    - (has(/장식|화려|문양|고풍|필리그리|ornate|crafted|rich|filigree/) ? 1 : 0);
  const compact = (has(/촘촘|컴팩트|밀도|정보량|hud|compact|dense|tight/) ? 1 : 0)
    - (has(/여유|넓게|시원|에어리|airy|spacious|relaxed/) ? 1 : 0);
  const flatter = (has(/플랫|평면|선 중심|와이어|flat|wireframe|hairline/) ? 1 : 0)
    - (has(/입체|두툼|베벨|섀도우|3d|bevel|tactile|thick/) ? 1 : 0);
  const highContrast = has(/고대비|선명|강하게|또렷|contrast|vivid|punchy/) ? 1 : 0;

  return {
    archetype,
    isLight,
    explicitLight,
    baseHue,
    accentHue,
    secondaryHue,
    saturation,
    keywords,
    rounder,
    warmer,
    cleaner,
    compact,
    flatter,
    highContrast,
  };
}

function pickFontSet(kind: 'serif' | 'tactical' | 'geometric' | 'rounded' | 'pixel' | 'eastern'): DraftTypographyPillar {
  switch (kind) {
    case 'serif':
      return {
        displayFamily: ['Georgia', 'Batang', 'Noto Serif KR', 'serif'],
        bodyFamily: ['Pretendard', 'Malgun Gothic', 'system-ui', 'sans-serif'],
        monoFamily: ['JetBrains Mono', 'Consolas', 'monospace'],
        scale: 1.04,
        headingWeight: 700,
        summaryLabel: '명조 디스플레이 + 단정 고딕',
      };
    case 'tactical':
      return {
        displayFamily: ['Bahnschrift', 'Oswald', 'Pretendard', 'sans-serif'],
        bodyFamily: ['Pretendard', 'Segoe UI', 'Malgun Gothic', 'sans-serif'],
        monoFamily: ['JetBrains Mono', 'Cascadia Mono', 'Consolas', 'monospace'],
        scale: 0.98,
        headingWeight: 800,
        summaryLabel: '응축 택티컬 + 고정폭 수치',
      };
    case 'rounded':
      return {
        displayFamily: ['Trebuchet MS', 'Jua', 'Pretendard', 'sans-serif'],
        bodyFamily: ['Pretendard', 'Malgun Gothic', 'system-ui', 'sans-serif'],
        monoFamily: ['Cascadia Mono', 'Consolas', 'monospace'],
        scale: 1.05,
        headingWeight: 800,
        summaryLabel: '부드러운 라운드 + 친근 고딕',
      };
    case 'pixel':
      return {
        displayFamily: ['Consolas', 'Courier New', 'DungGeunMo', 'monospace'],
        bodyFamily: ['Pretendard', 'Malgun Gothic', 'sans-serif'],
        monoFamily: ['Consolas', 'Courier New', 'monospace'],
        scale: 0.96,
        headingWeight: 800,
        summaryLabel: '아케이드 모노 + 선명 산스',
      };
    case 'eastern':
      return {
        displayFamily: ['Batang', 'Gungsuh', 'Noto Serif KR', 'serif'],
        bodyFamily: ['Pretendard', 'Malgun Gothic', 'sans-serif'],
        monoFamily: ['JetBrains Mono', 'Consolas', 'monospace'],
        scale: 1.03,
        headingWeight: 700,
        summaryLabel: '동양 세리프 + 현대 고딕',
      };
    default:
      return {
        displayFamily: ['Inter', 'Pretendard', 'Segoe UI', 'sans-serif'],
        bodyFamily: ['Pretendard', 'Inter', 'Malgun Gothic', 'sans-serif'],
        monoFamily: ['JetBrains Mono', 'Consolas', 'monospace'],
        scale: 1.0,
        headingWeight: 700,
        summaryLabel: '모던 지오메트릭 산스',
      };
  }
}

function adjustShape(base: DraftShapePillar, sig: PromptSignals): DraftShapePillar {
  const next = { ...base };
  if (sig.rounder > 0) {
    next.silhouette = 'rounded';
    next.corners = clamp(next.corners + 8, 10, 22);
  } else if (sig.rounder < 0) {
    next.silhouette = next.silhouette === 'rect' ? 'rect' : 'chamfer';
    next.corners = clamp(next.corners - 4, 0, 10);
  }
  if (sig.cleaner > 0) {
    next.ornamentKind = 'none';
    next.innerStrokeStyle = 'none';
  }
  if (sig.flatter > 0) {
    next.bottomLipDepth = 0;
  } else if (sig.flatter < 0) {
    next.bottomLipDepth = clamp(next.bottomLipDepth + 3, 4, 8);
  }
  return next;
}

function adjustSpacing(base: DraftSpacingPillar, sig: PromptSignals): DraftSpacingPillar {
  if (sig.compact > 0) {
    return { density: 'compact', spacingScale: 0.84, summaryLabel: '촘촘한 정보 밀도 (0.84x)' };
  }
  if (sig.compact < 0) {
    return { density: 'airy', spacingScale: 1.18, summaryLabel: '여유로운 여백 리듬 (1.18x)' };
  }
  return base;
}

export function synthesizeConceptDrafts(input: {
  prompt: string;
  references: ConceptReferenceImage[];
  feedback?: string;
  pinnedDrafts?: ConceptDraft[];
  round: number;
}): ConceptDraft[] {
  const { prompt, references, feedback, pinnedDrafts = [], round } = input;
  const sig = analyzeBrief(prompt, feedback);
  const colorRef = references.find(
    (r) => (r.intent === 'color' || r.intent === 'all' || r.intent === 'mood') && (r.extractedOklch?.length ?? 0) > 0
  );
  const structRef = references.find((r) => r.intent === 'structure' || r.intent === 'all');

  const warmthShift = sig.warmer * 16 + ((round % 3) * 5);
  const contrastBoost = sig.highContrast * 0.65;

  const refPalettePrimary = colorRef
    ? buildPaletteFromReference(colorRef, sig.explicitLight ? sig.isLight : undefined, contrastBoost)
    : null;
  const refPaletteAlt = colorRef
    ? buildPaletteFromReference(colorRef, !(sig.explicitLight ? sig.isLight : (colorRef.luminance ?? 0.3) > 0.56), contrastBoost)
    : null;

  const baseColorA: DesignPalette = refPalettePrimary ?? buildPaletteFromSeeds({
    baseHue: sig.baseHue,
    accentHue: sig.accentHue,
    secondaryHue: sig.secondaryHue,
    isLight: sig.isLight,
    saturation: sig.saturation,
    contrastBoost,
    warmthShift,
  });

  const baseColorB: DesignPalette = buildPaletteFromSeeds({
    baseHue: wrapHue((refPalettePrimary?.canvas.h ?? sig.baseHue) + 18),
    accentHue: wrapHue((refPalettePrimary?.accent.h ?? sig.accentHue) + 12),
    secondaryHue: wrapHue((refPalettePrimary?.secondaryAccent.h ?? sig.secondaryHue) - 18),
    isLight: sig.isLight,
    saturation: clamp(sig.saturation + 0.03, 0.12, 0.24),
    contrastBoost: Math.max(contrastBoost, 0.55),
    warmthShift: warmthShift - 10,
  });

  const baseColorC: DesignPalette = buildPaletteFromSeeds({
    baseHue: wrapHue((refPalettePrimary?.canvas.h ?? sig.baseHue) - 14),
    accentHue: wrapHue((refPalettePrimary?.accent.h ?? sig.accentHue) + 34),
    secondaryHue: wrapHue((refPalettePrimary?.secondaryAccent.h ?? sig.secondaryHue) + 28),
    isLight: sig.archetype === 'cozy' || sig.archetype === 'minimal' ? true : sig.isLight,
    saturation: clamp(sig.saturation * 0.88, 0.1, 0.2),
    contrastBoost: contrastBoost * 0.5,
    warmthShift: warmthShift + 8,
  });

  const baseColorD: DesignPalette = refPaletteAlt ?? buildPaletteFromSeeds({
    baseHue: wrapHue(sig.baseHue - 24),
    accentHue: wrapHue(sig.accentHue + 145),
    secondaryHue: sig.accentHue,
    isLight: !sig.isLight,
    saturation: clamp(sig.saturation + 0.04, 0.14, 0.24),
    contrastBoost: 0.45,
    warmthShift,
  });

  const coreFontKind =
    sig.archetype === 'gothic' ? 'serif'
      : sig.archetype === 'eastern' ? 'eastern'
        : sig.archetype === 'cozy' || sig.archetype === 'mmorpg2d' ? 'rounded'
          : sig.archetype === 'arcade' ? 'pixel'
            : sig.archetype === 'minimal' || sig.archetype === 'anime' ? 'geometric'
              : 'tactical';

  const isFriendlySoft =
    sig.archetype === 'mmorpg2d' ||
    sig.archetype === 'cozy' ||
    sig.archetype === 'anime' ||
    sig.archetype === 'minimal';

  const coreShapeA: DraftShapePillar = adjustShape(
    sig.archetype === 'mmorpg2d'
      ? {
          containerStyle: 'beveled',
          silhouette: 'rounded',
          corners: 14,
          strokeWidth: 2,
          innerStrokeStyle: 'solid',
          ornamentKind: 'none',
          dividerStyle: 'line',
          bottomLipDepth: 4,
          summaryLabel: '둥근 2D 윈도우 · 광택 입체 버튼',
        }
      : sig.archetype === 'anime'
        ? {
            containerStyle: 'solid',
            silhouette: 'rounded',
            corners: 12,
            strokeWidth: 1.5,
            innerStrokeStyle: 'none',
            ornamentKind: 'none',
            dividerStyle: 'line',
            bottomLipDepth: 2,
            summaryLabel: '클린 라운드 · 산뜻한 서브컬처 창',
          }
        : sig.archetype === 'gothic'
          ? {
              containerStyle: 'beveled',
              silhouette: 'chamfer',
              corners: 8,
              strokeWidth: 1.5,
              innerStrokeStyle: 'double',
              ornamentKind: 'filigree',
              dividerStyle: 'ornateCrest',
              bottomLipDepth: 5,
              summaryLabel: '챔퍼 · 이중선 · 필리그리 베벨',
            }
          : sig.archetype === 'cozy'
            ? {
                containerStyle: 'beveled',
                silhouette: 'rounded',
                corners: 16,
                strokeWidth: 1.5,
                innerStrokeStyle: 'stitch',
                ornamentKind: 'tack',
                dividerStyle: 'perforated',
                bottomLipDepth: 4,
                summaryLabel: '라운드 · 스티치 · 따뜻한 베벨',
              }
            : sig.archetype === 'arcade'
              ? {
                  containerStyle: 'hardShadow',
                  silhouette: 'skew',
                  corners: 6,
                  strokeWidth: 2.5,
                  innerStrokeStyle: 'none',
                  ornamentKind: 'stepped',
                  dividerStyle: 'techTick',
                  bottomLipDepth: 6,
                  summaryLabel: '기울기 · 굵은 외곽 · 하드 섀도우',
                }
              : sig.archetype === 'eastern'
                ? {
                    containerStyle: 'solid',
                    silhouette: 'notch',
                    corners: 6,
                    strokeWidth: 1.5,
                    innerStrokeStyle: 'double',
                    ornamentKind: 'diamond',
                    dividerStyle: 'diamondRule',
                    bottomLipDepth: 2,
                    summaryLabel: '노치 · 먹선 이중 테두리',
                  }
                : sig.archetype === 'minimal'
                  ? {
                      containerStyle: 'minimal',
                      silhouette: 'rounded',
                      corners: 12,
                      strokeWidth: 1,
                      innerStrokeStyle: 'none',
                      ornamentKind: 'none',
                      dividerStyle: 'line',
                      bottomLipDepth: 0,
                      summaryLabel: '소프트 라운드 · 무장식 플랫',
                    }
                  : {
                      containerStyle: 'beveled',
                      silhouette: 'chamfer',
                      corners: 10,
                      strokeWidth: 1.5,
                      innerStrokeStyle: 'solid',
                      ornamentKind: 'bracket',
                      dividerStyle: 'techTick',
                      bottomLipDepth: 3,
                      summaryLabel: '챔퍼 · 브래킷 전술 프레임',
                    },
    sig
  );

  const wireShapeB: DraftShapePillar = adjustShape(
    isFriendlySoft
      ? {
          containerStyle: 'solid',
          silhouette: 'rounded',
          corners: 10,
          strokeWidth: 1.5,
          innerStrokeStyle: 'none',
          ornamentKind: 'none',
          dividerStyle: 'line',
          bottomLipDepth: 2,
          summaryLabel: '정돈된 라운드 · 고시인성 경계선',
        }
      : {
          containerStyle: 'outlined',
          silhouette: 'rect',
          corners: 2,
          strokeWidth: 1.5,
          innerStrokeStyle: 'dashed',
          ornamentKind: 'crosshair',
          dividerStyle: 'techTick',
          bottomLipDepth: 0,
          summaryLabel: '선 중심 · 헤어라인 · 무베벨',
        },
    sig
  );

  const glassShapeC: DraftShapePillar = adjustShape(
    {
      containerStyle: 'glass',
      silhouette: 'rounded',
      corners: 14,
      strokeWidth: 1,
      innerStrokeStyle: 'none',
      ornamentKind: 'none',
      dividerStyle: 'line',
      bottomLipDepth: 1,
      summaryLabel: '소프트 라운드 · 반투명 레이어',
    },
    sig
  );

  const boldShapeD: DraftShapePillar = adjustShape(
    sig.archetype === 'gothic' || sig.archetype === 'eastern'
      ? {
          containerStyle: 'beveled',
          silhouette: 'octagon',
          corners: 10,
          strokeWidth: 2,
          innerStrokeStyle: 'double',
          ornamentKind: 'rune',
          dividerStyle: 'diamondRule',
          bottomLipDepth: 6,
          summaryLabel: '팔각 장식 · 룬 코너 · 깊은 입체',
        }
      : isFriendlySoft
        ? {
            containerStyle: 'beveled',
            silhouette: 'rounded',
            corners: 14,
            strokeWidth: 2,
            innerStrokeStyle: 'solid',
            ornamentKind: 'none',
            dividerStyle: 'line',
            bottomLipDepth: 5,
            summaryLabel: '명도 반전 · 입체 라운드 창',
          }
        : {
            containerStyle: 'hardShadow',
            silhouette: 'rounded',
            corners: 10,
            strokeWidth: 2.5,
            innerStrokeStyle: 'solid',
            ornamentKind: 'bracket',
            dividerStyle: 'perforated',
            bottomLipDepth: 6,
            summaryLabel: '굵은 아웃라인 · 하드 섀도우',
          },
    sig
  );

  const pinnedHint = pinnedDrafts.length > 0 ? `핀 고정안(${pinnedDrafts[0]!.title.split('.')[0]}) 방향 반영` : null;
  const refTraitColor = colorRef ? `레퍼런스 '${colorRef.name}' 색감·명도 추출` : null;
  const refTraitStruct = structRef ? `레퍼런스 '${structRef.name}' 구조 의도 참고` : null;
  const fbTrait = feedback?.trim() ? `피드백 반영: "${feedback.trim().slice(0, 26)}"` : null;
  const baseTraits = [refTraitColor, refTraitStruct, pinnedHint, fbTrait].filter((x): x is string => Boolean(x));

  const idPrefix = `r${round}`;

  const draftA: ConceptDraft = {
    id: `${idPrefix}-core`,
    title: 'A. 컨셉 충실 · 기준안',
    branchTag: `${sig.keywords[0] ?? '기본'} · 정석`,
    rationale: '요청한 게임·컨셉의 실제 색감, 모서리, 입체감을 가장 충실하게 담아낸 기준안입니다.',
    borrowedTraits: baseTraits.length ? baseTraits : ['프롬프트 핵심 톤 직역', '균형 잡힌 표면 위계'],
    source: 'local-engine',
    pillars: {
      color: {
        palette: baseColorA,
        summaryLabel: sig.isLight ? '밝은 바탕 · 산뜻한 강조' : '깊은 다크 · 집중 강조',
      },
      typography: pickFontSet(coreFontKind),
      shape: coreShapeA,
      surface: {
        patternKind:
          sig.archetype === 'gothic'
            ? 'arcaneGrid'
            : sig.archetype === 'cozy'
              ? 'linen'
              : sig.archetype === 'scifi'
                ? 'diagonalHatch'
                : 'none',
        patternOpacity: sig.cleaner > 0 || isFriendlySoft ? 0 : 0.08,
        glassBlurPx: 0,
        sheenIntensity: sig.archetype === 'mmorpg2d' ? 0.42 : sig.flatter > 0 ? 0.08 : 0.24,
        depth: sig.flatter > 0 ? 0.15 : 0.45,
        shadowOpacity: isFriendlySoft ? 0.26 : 0.42,
        summaryLabel: sig.archetype === 'mmorpg2d' ? '글로시 광택 · 탱글한 입체감' : '균형 질감 · 중간 입체감',
      },
      spacing: adjustSpacing({ density: 'balanced', spacingScale: 1.0, summaryLabel: '표준 리듬 (1.0x)' }, sig),
    },
  };

  const draftB: ConceptDraft = {
    id: `${idPrefix}-wire`,
    title: isFriendlySoft ? 'B. 깔끔 · 컴팩트 변주' : 'B. 선 중심 · 고시인성',
    branchTag: isFriendlySoft ? '클린 · 정보 밀도' : '와이어 · 전술 정보 밀도',
    rationale: isFriendlySoft
      ? '같은 분위기를 유지하면서 불필요한 장식을 줄이고 정보 밀도와 경계 가독성을 높인 변주입니다.'
      : '장식과 그림자를 덜어내고 얇은 경계선·명확한 대비·촘촘한 수치 위계에 집중한 분기입니다.',
    borrowedTraits: [...baseTraits.slice(0, 1), '또렷한 경계 대비', '촘촘한 정보 밀도'],
    source: 'local-engine',
    pillars: {
      color: {
        palette: baseColorB,
        summaryLabel: '고대비 경계 · 또렷한 강조',
      },
      typography: pickFontSet(isFriendlySoft ? 'geometric' : sig.archetype === 'arcade' ? 'pixel' : 'tactical'),
      shape: wireShapeB,
      surface: {
        patternKind: isFriendlySoft ? 'none' : 'scanline',
        patternOpacity: sig.cleaner > 0 || isFriendlySoft ? 0 : 0.06,
        glassBlurPx: 0,
        sheenIntensity: isFriendlySoft ? 0.16 : 0.04,
        depth: 0.15,
        shadowOpacity: 0.18,
        summaryLabel: isFriendlySoft ? '클린 플랫 표면' : '플랫 표면 · 미세 스캔라인',
      },
      spacing: adjustSpacing({ density: 'compact', spacingScale: 0.88, summaryLabel: '촘촘한 정보 밀도 (0.88x)' }, sig),
    },
  };

  const draftC: ConceptDraft = {
    id: `${idPrefix}-glass`,
    title: 'C. 반투명 · 여유 레이어',
    branchTag: '글래스 · 모던 여백',
    rationale: '게임 배경이 비치는 반투명 표면과 넉넉한 여백, 부드러운 모서리로 현대적인 인상을 주는 분기입니다.',
    borrowedTraits: [...baseTraits.slice(0, 1), '반투명 글래스 블러', '여유로운 카드 여백'],
    source: 'local-engine',
    pillars: {
      color: {
        palette: baseColorC,
        summaryLabel: '부드러운 채도 · 레이어 분리',
      },
      typography: pickFontSet('geometric'),
      shape: glassShapeC,
      surface: {
        patternKind: 'none',
        patternOpacity: 0,
        glassBlurPx: 14,
        sheenIntensity: 0.36,
        depth: 0.32,
        shadowOpacity: 0.28,
        summaryLabel: '글래스 블러 14px · 상단 광택',
      },
      spacing: adjustSpacing({ density: 'airy', spacingScale: 1.16, summaryLabel: '여유로운 여백 (1.16x)' }, sig),
    },
  };

  const draftD: ConceptDraft = {
    id: `${idPrefix}-bold`,
    title: sig.isLight ? 'D. 다크 반전 · 강렬 개성' : 'D. 라이트 반전 · 강렬 개성',
    branchTag: '명도 반전 · 굵은 실루엣',
    rationale: '명도 톤을 과감히 반전하고 굵은 외곽선·하드 베벨로 실루엣 존재감을 극대화한 탐색 분기입니다.',
    borrowedTraits: [...baseTraits.slice(0, 1), '명도 반전 팔레트', '굵은 아웃라인 · 깊은 베벨'],
    source: 'local-engine',
    pillars: {
      color: {
        palette: baseColorD,
        summaryLabel: sig.isLight ? '다크 반전 · 강한 액센트' : '밝은 반전 · 잉크 대비',
      },
      typography: pickFontSet(sig.archetype === 'gothic' || sig.archetype === 'eastern' ? 'serif' : 'rounded'),
      shape: boldShapeD,
      surface: {
        patternKind: sig.archetype === 'arcade' ? 'halftone' : 'noise',
        patternOpacity: 0.12,
        glassBlurPx: 0,
        sheenIntensity: 0.2,
        depth: 0.68,
        shadowOpacity: 0.58,
        summaryLabel: '깊은 입체감 · 강한 그림자',
      },
      spacing: adjustSpacing({ density: 'balanced', spacingScale: 1.04, summaryLabel: '탄탄한 블록 리듬 (1.04x)' }, sig),
    },
  };

  const drafts = [draftA, draftB, draftC, draftD];
  return drafts.map((d, idx) => ({
    ...d,
    ...buildOfflineSpecimen(d, sig.archetype, idx),
  }));
}

function buildOfflineSpecimen(
  draft: ConceptDraft,
  archetype: PromptSignals['archetype'],
  variantIdx: number
): Pick<ConceptDraft, 'previewHtml' | 'previewCss' | 'fontImports'> {
  const pal = draft.pillars.color.palette;
  const hex = (c: OklchColorValue) => compileOklchColor(c).hex;
  const canvas = hex(pal.canvas);
  const panel = hex(pal.panel);
  const card = hex(pal.card);
  const border = hex(pal.border);
  const text = hex(pal.text);
  const sub = hex(pal.secondaryText);
  const accent = hex(pal.accent);
  const sec = hex(pal.secondaryAccent);
  const pos = compileOklchColor(draft.pillars.color.semantic?.positive ?? { l: 0.64, c: 0.16, h: 148 }).hex;
  const warn = compileOklchColor(draft.pillars.color.semantic?.warning ?? { l: 0.74, c: 0.16, h: 76 }).hex;
  const danger = compileOklchColor(draft.pillars.color.semantic?.danger ?? { l: 0.58, c: 0.2, h: 24 }).hex;

  const isLight = pal.panel.l > 0.56;
  const onAccent = pal.accent.l > 0.72 ? '#18181b' : '#ffffff';
  const r = Math.min(20, Math.max(2, draft.pillars.shape.corners));
  const sw = draft.pillars.shape.strokeWidth;
  const lip = draft.pillars.shape.bottomLipDepth;
  const style = draft.pillars.shape.containerStyle;
  const sheen = draft.pillars.surface.sheenIntensity;
  const isSkew = draft.pillars.shape.silhouette === 'skew';
  const isChamfer = draft.pillars.shape.silhouette === 'chamfer' || draft.pillars.shape.silhouette === 'octagon';

  const fontUrl =
    archetype === 'mmorpg2d' || archetype === 'cozy'
      ? 'https://fonts.googleapis.com/css2?family=Jua&family=Noto+Sans+KR:wght@500;700;800&display=swap'
      : archetype === 'gothic' || archetype === 'eastern'
        ? 'https://fonts.googleapis.com/css2?family=Gowun+Batang:wght@700&family=Noto+Sans+KR:wght@400;600;700&display=swap'
        : archetype === 'scifi' || archetype === 'arcade'
          ? 'https://fonts.googleapis.com/css2?family=Black+Han+Sans&family=Noto+Sans+KR:wght@500;700&display=swap'
          : 'https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@500;700;800&display=swap';

  const displayFont =
    archetype === 'mmorpg2d' || archetype === 'cozy'
      ? "'Jua', 'Noto Sans KR', sans-serif"
      : archetype === 'gothic' || archetype === 'eastern'
        ? "'Gowun Batang', serif"
        : archetype === 'scifi' || archetype === 'arcade'
          ? "'Black Han Sans', 'Noto Sans KR', sans-serif"
          : "'Noto Sans KR', sans-serif";

  const cp = {
    win: '타이틀 헤더 · 컴포넌트 견본',
    tabs: ['탭 01', '탭 02', '탭 03'] as [string, string, string],
    unit: '카드 타이틀',
    lv: 'LV. 10',
    statA: '게이지 A',
    statB: '게이지 B',
    items: ['슬롯 01', '슬롯 02', '슬롯 03', '슬롯 04'] as [string, string, string, string],
    cta: '확인',
    subCta: '취소',
    currency: '12,400',
  };

  const headerBg =
    archetype === 'mmorpg2d' && variantIdx === 0
      ? `linear-gradient(180deg, ${sec} 0%, ${border} 100%)`
      : archetype === 'mmorpg2d' && variantIdx === 1
        ? `linear-gradient(180deg, ${accent} 0%, ${border} 100%)`
        : style === 'glass'
          ? `linear-gradient(90deg, ${accent}33 0%, ${sec}22 100%)`
          : `linear-gradient(180deg, ${accent} 0%, ${border} 140%)`;

  const headerInk = style === 'glass' ? text : onAccent;
  const clipCss = isChamfer
    ? `clip-path: polygon(${Math.max(8, r)}px 0, 100% 0, 100% calc(100% - ${Math.max(8, r)}px), calc(100% - ${Math.max(8, r)}px) 100%, 0 100%, 0 ${Math.max(8, r)}px);`
    : `border-radius: ${r}px;`;

  const winShadow =
    style === 'hardShadow'
      ? `box-shadow: 6px 6px 0 ${border};`
      : style === 'beveled'
        ? `box-shadow: inset 0 2px 0 rgba(255,255,255,${Math.min(0.65, 0.25 + sheen).toFixed(2)}), 0 ${Math.max(3, lip)}px 0 ${border}88, 0 16px 32px rgba(0,0,0,${isLight ? '0.18' : '0.45'});`
        : `box-shadow: 0 14px 32px rgba(0,0,0,${isLight ? '0.14' : '0.42'});`;

  const btnGloss =
    sheen > 0.14
      ? `background-image: linear-gradient(180deg, rgba(255,255,255,${Math.min(0.45, sheen * 0.95).toFixed(2)}) 0%, rgba(255,255,255,0) 52%);`
      : '';

  const previewCss = `
    .stage {
      width: 640px; height: 400px; padding: 18px 22px;
      background: radial-gradient(circle at 18% 15%, ${accent}28 0%, transparent 45%),
                  radial-gradient(circle at 86% 85%, ${sec}26 0%, transparent 50%),
                  ${canvas};
      display: flex; align-items: center; justify-content: center;
      font-family: 'Noto Sans KR', 'Malgun Gothic', sans-serif; color: ${text};
    }
    .win {
      width: 100%; height: 100%; background: ${panel};
      border: ${Math.max(1.5, sw)}px solid ${border}; ${clipCss} ${winShadow}
      display: flex; flex-direction: column; overflow: hidden; position: relative;
    }
    .win-head {
      padding: 10px 14px; background: ${headerBg}; color: ${headerInk};
      display: flex; align-items: center; justify-content: space-between;
      border-bottom: ${Math.max(1, sw)}px solid ${border}88;
      box-shadow: inset 0 1px 0 rgba(255,255,255,0.35);
    }
    .win-title {
      display: flex; align-items: center; gap: 8px;
      font-family: ${displayFont}; font-size: 16px; font-weight: 800; letter-spacing: 0.01em;
    }
    .win-right { display: flex; align-items: center; gap: 8px; }
    .pill-cur {
      font-size: 11px; font-weight: 700; padding: 3px 9px; border-radius: 999px;
      background: rgba(0,0,0,${isLight ? '0.16' : '0.32'}); color: ${headerInk};
      border: 1px solid rgba(255,255,255,0.22);
    }
    .x-btn {
      width: 22px; height: 22px; border-radius: ${Math.min(11, Math.max(4, r))}px;
      background: rgba(255,255,255,0.22); border: 1px solid rgba(255,255,255,0.35);
      display: grid; place-items: center;
    }
    .tabs {
      display: flex; gap: 6px; padding: 10px 14px 0;
      border-bottom: 1px solid ${border}44; background: ${card}55;
    }
    .tab {
      padding: 6px 14px; font-size: 12px; font-weight: 700;
      border-radius: ${Math.min(10, r)}px ${Math.min(10, r)}px 0 0;
      color: ${sub}; background: transparent; border: 1px solid transparent; border-bottom: none;
      ${isSkew ? 'transform: skewX(-8deg);' : ''}
    }
    .tab.active {
      background: ${panel}; color: ${accent}; border-color: ${border}88;
      box-shadow: inset 0 2px 0 ${accent};
    }
    .body {
      flex: 1; padding: 12px 14px; display: grid; grid-template-columns: 1.15fr 1fr; gap: 12px; min-height: 0;
    }
    .col { display: flex; flex-direction: column; gap: 9px; min-height: 0; }
    .profile {
      background: ${card}; border: 1px solid ${border}77; border-radius: ${Math.max(4, r - 2)}px;
      padding: 10px 11px; display: flex; align-items: center; gap: 10px;
    }
    .avatar {
      width: 44px; height: 44px; border-radius: ${Math.min(22, r)}px;
      background: linear-gradient(135deg, ${accent} 0%, ${sec} 100%);
      border: 2px solid ${border}; display: grid; place-items: center; flex-shrink: 0;
      box-shadow: inset 0 2px 0 rgba(255,255,255,0.4);
    }
    .p-meta { flex: 1; min-width: 0; }
    .p-meta strong { display: block; font-family: ${displayFont}; font-size: 14px; color: ${text}; }
    .p-meta small { display: inline-block; margin-top: 2px; font-size: 10.5px; font-weight: 700; color: ${sec}; }
    .bars {
      background: ${card}; border: 1px solid ${border}66; border-radius: ${Math.max(4, r - 2)}px;
      padding: 10px 11px; display: flex; flex-direction: column; gap: 8px;
    }
    .bar-row { display: flex; flex-direction: column; gap: 4px; }
    .bar-lbl { display: flex; justify-content: space-between; font-size: 11px; font-weight: 700; color: ${sub}; }
    .bar-lbl b { color: ${text}; }
    .track {
      height: 11px; border-radius: 999px; background: ${canvas};
      border: 1px solid ${border}88; overflow: hidden; padding: 1px;
    }
    .fill {
      height: 100%; border-radius: 999px;
      box-shadow: inset 0 2px 0 rgba(255,255,255,0.38);
    }
    .slots-box {
      flex: 1; background: ${card}; border: 1px solid ${border}66; border-radius: ${Math.max(4, r - 2)}px;
      padding: 10px; display: flex; flex-direction: column; gap: 8px;
    }
    .slots-title { font-size: 11px; font-weight: 800; color: ${sub}; display: flex; justify-content: space-between; }
    .slots { display: grid; grid-template-columns: repeat(2, 1fr); gap: 7px; flex: 1; }
    .slot {
      background: ${panel}; border: 1.5px solid ${border}77; border-radius: ${Math.max(4, r - 3)}px;
      padding: 7px 8px; display: flex; align-items: center; gap: 7px;
      box-shadow: inset 0 1px 3px rgba(0,0,0,${isLight ? '0.07' : '0.28'});
    }
    .slot.sel { border-color: ${accent}; box-shadow: 0 0 0 2px ${accent}33; }
    .s-ico {
      width: 28px; height: 28px; border-radius: ${Math.max(4, r - 4)}px; flex-shrink: 0;
      background: linear-gradient(135deg, ${accent}2a, ${sec}2a);
      border: 1px solid ${border}66; display: grid; place-items: center;
    }
    .slot span { font-size: 11px; font-weight: 700; color: ${text}; line-height: 1.2; }
    .foot {
      padding: 10px 14px; border-top: 1px solid ${border}55; background: ${card}66;
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
    }
    .badges { display: flex; gap: 6px; }
    .bdg {
      font-size: 10px; font-weight: 700; padding: 3px 7px; border-radius: 999px;
      display: inline-flex; align-items: center; gap: 4px; background: ${panel}; border: 1px solid ${border}55;
    }
    .bdg i { width: 6px; height: 6px; border-radius: 50%; display: inline-block; }
    .btns { display: flex; gap: 8px; }
    .btn-sec {
      padding: 7px 14px; font-size: 12px; font-weight: 700; border-radius: ${Math.max(4, r - 2)}px;
      background: ${panel}; color: ${text}; border: ${Math.max(1, sw)}px solid ${border};
      ${isSkew ? 'transform: skewX(-8deg);' : ''}
    }
    .btn-pri {
      padding: 7px 18px; font-size: 12px; font-weight: 800; border-radius: ${Math.max(4, r - 2)}px;
      background-color: ${accent}; color: ${onAccent}; ${btnGloss}
      border: ${Math.max(1, sw)}px solid ${border};
      box-shadow: inset 0 1px 0 rgba(255,255,255,0.45), 0 ${Math.max(2, Math.min(4, lip))}px 0 ${border}99;
      ${isSkew ? 'transform: skewX(-8deg);' : ''}
    }
  `;

  const previewHtml = `
    <div class="stage">
      <div class="win">
        <div class="win-head">
          <div class="win-title">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M8 1.5L10.2 5.7L14.8 6.4L11.4 9.6L12.2 14.2L8 12L3.8 14.2L4.6 9.6L1.2 6.4L5.8 5.7L8 1.5Z" fill="currentColor" opacity="0.92"/></svg>
            <span>${cp.win}</span>
          </div>
          <div class="win-right">
            <span class="pill-cur">${cp.currency}</span>
            <span class="x-btn"><svg width="10" height="10" viewBox="0 0 10 10"><path d="M2 2L8 8M8 2L2 8" stroke="${headerInk}" stroke-width="1.8" stroke-linecap="round"/></svg></span>
          </div>
        </div>
        <div class="tabs">
          <div class="tab active">${cp.tabs[0]}</div>
          <div class="tab">${cp.tabs[1]}</div>
          <div class="tab">${cp.tabs[2]}</div>
        </div>
        <div class="body">
          <div class="col">
            <div class="profile">
              <div class="avatar">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="8.5" r="4" fill="#fff" opacity="0.95"/><path d="M5 20c0-3.8 3.1-6.5 7-6.5s7 2.7 7 6.5" fill="#fff" opacity="0.88"/></svg>
              </div>
              <div class="p-meta">
                <strong>${cp.unit}</strong>
                <small>${cp.lv} · ${draft.branchTag}</small>
              </div>
            </div>
            <div class="bars">
              <div class="bar-row">
                <div class="bar-lbl"><span>${cp.statA}</span><b>1,280 / 1,500</b></div>
                <div class="track"><div class="fill" style="width:85%;background:linear-gradient(90deg,${danger},${accent});"></div></div>
              </div>
              <div class="bar-row">
                <div class="bar-lbl"><span>${cp.statB}</span><b>78.4%</b></div>
                <div class="track"><div class="fill" style="width:78%;background:linear-gradient(90deg,${sec},${pos});"></div></div>
              </div>
            </div>
          </div>
          <div class="slots-box">
            <div class="slots-title"><span>장착 슬롯</span><span style="color:${accent};">4 / 16</span></div>
            <div class="slots">
              ${cp.items
                .map(
                  (name, i) => `
                  <div class="slot ${i === 0 ? 'sel' : ''}">
                    <div class="s-ico">
                      <svg width="15" height="15" viewBox="0 0 16 16" fill="none"><rect x="3" y="3" width="10" height="10" rx="2.5" fill="${i === 0 ? accent : sec}" opacity="0.85"/></svg>
                    </div>
                    <span>${name}</span>
                  </div>`
                )
                .join('')}
            </div>
          </div>
        </div>
        <div class="foot">
          <div class="badges">
            <span class="bdg" style="color:${pos};"><i style="background:${pos};"></i>안전</span>
            <span class="bdg" style="color:${warn};"><i style="background:${warn};"></i>강화 +7</span>
          </div>
          <div class="btns">
            <span class="btn-sec">${cp.subCta}</span>
            <span class="btn-pri">${cp.cta}</span>
          </div>
        </div>
      </div>
    </div>
  `;

  return { previewHtml, previewCss, fontImports: [fontUrl] };
}

export function resolveMixedDraftPillars(
  drafts: ConceptDraft[],
  pillarSelection: DraftPillarSelection
): DraftPillars | null {
  if (drafts.length === 0) return null;
  const fallback = drafts[0]!;
  const byId = new Map(drafts.map((d) => [d.id, d]));
  const pick = (pillar: CoreTokenPillarId): ConceptDraft => {
    const id = pillarSelection[pillar];
    return (id && byId.get(id)) || fallback;
  };
  return {
    color: structuredClone(pick('color').pillars.color),
    typography: structuredClone(pick('typography').pillars.typography),
    shape: structuredClone(pick('shape').pillars.shape),
    surface: structuredClone(pick('surface').pillars.surface),
    spacing: structuredClone(pick('spacing').pillars.spacing),
  };
}

export function pillarsToDesignTaste(pillars: DraftPillars, baseTaste?: DesignTaste): DesignTaste {
  const base = baseTaste ?? DEFAULT_DESIGN_TASTE;
  const pal = pillars.color.palette;
  return {
    ...structuredClone(base),
    palette: structuredClone(pal),
    semanticPalette: pillars.color.semantic ? structuredClone(pillars.color.semantic) : undefined,
    hue: pal.accent.h,
    secondaryHue: pal.secondaryAccent.h,
    chroma: pal.accent.c,
    brightness: pal.canvas.l,
    silhouette: pillars.shape.silhouette,
    corners: pillars.shape.corners,
    ornament: pillars.shape.ornamentKind,
    strokeWidth: pillars.shape.strokeWidth,
    innerStrokeStyle: pillars.shape.innerStrokeStyle,
    dividerStyle: pillars.shape.dividerStyle,
    bottomLipDepth: pillars.shape.bottomLipDepth,
    pattern: pillars.surface.patternKind,
    texture: clamp(pillars.surface.patternOpacity / 0.28, 0, 1),
    depth: pillars.surface.depth,
    glassBlurPx: pillars.surface.glassBlurPx,
    sheenIntensity: pillars.surface.sheenIntensity,
    shadowOpacity: pillars.surface.shadowOpacity,
    fontFamily: [...pillars.typography.bodyFamily],
    displayFontFamily: [...pillars.typography.displayFamily],
    monoFontFamily: [...pillars.typography.monoFamily],
    headingWeight: pillars.typography.headingWeight,
    typeScale: pillars.typography.scale,
    spacing: pillars.spacing.spacingScale,
  };
}

export function draftToProjectSpec(
  baseProject: ProjectCompositionSpec,
  draft: ConceptDraft
): ProjectCompositionSpec {
  const { authoredDesign, ...rest } = baseProject;
  return {
    ...rest,
    taste: pillarsToDesignTaste(draft.pillars, baseProject.taste),
    vibeMacros: { ...DEFAULT_VIBE_MACROS },
    tokenOverrides: { ...(draft.tokenOverrides ?? {}) },
  };
}

export function materializeDraftSelectionToProject(
  baseProject: ProjectCompositionSpec,
  drafts: ConceptDraft[],
  pillarSelection: DraftPillarSelection,
  conceptPrompt?: string,
  styleContract?: UiStyleContract
): ProjectCompositionSpec {
  const mixed = resolveMixedDraftPillars(drafts, pillarSelection);
  if (!mixed) return baseProject;

  const mergedOverrides: Record<string, unknown> = {};
  const byId = new Map(drafts.map((d) => [d.id, d]));
  const usedIds = new Set(Object.values(pillarSelection).filter((id): id is string => Boolean(id)));
  for (const id of usedIds) {
    const d = byId.get(id);
    if (d?.tokenOverrides) Object.assign(mergedOverrides, d.tokenOverrides);
  }

  const primaryId = pillarSelection.shape ?? pillarSelection.color ?? drafts[0]?.id;
  const primaryDraft = (primaryId && byId.get(primaryId)) || drafts[0];
  const conceptStyleReference =
    primaryDraft?.previewHtml && primaryDraft?.previewCss
      ? {
          draftId: primaryDraft.id,
          title: primaryDraft.title,
          branchTag: primaryDraft.branchTag,
          rationale: primaryDraft.rationale,
          ...(conceptPrompt ? { prompt: conceptPrompt } : {}),
          previewHtml: primaryDraft.previewHtml,
          previewCss: primaryDraft.previewCss,
          ...(primaryDraft.fontImports ? { fontImports: primaryDraft.fontImports } : {}),
          ...(styleContract ? { styleContract } : {}),
        }
      : baseProject.conceptStyleReference;

  const { authoredDesign, ...rest } = baseProject;
  return {
    ...rest,
    taste: pillarsToDesignTaste(mixed, baseProject.taste),
    vibeMacros: { ...DEFAULT_VIBE_MACROS },
    ...(conceptStyleReference ? { conceptStyleReference } : {}),
    tokenOverrides: mergedOverrides,
  };
}
