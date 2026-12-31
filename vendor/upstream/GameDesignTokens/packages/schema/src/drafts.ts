/**
 * @gdt/schema — AI-Native Concept Exploration & 5-Pillar Abbreviated Draft Session Schema
 * Platform-agnostic design data for Stage 01 (Concept -> Tone Branches -> 5-Pillar Cherry-Pick -> Materialize).
 */

import type { DesignPalette } from './taste.js';
import type {
  CoreTokenPillarId,
  GameFrameValue,
  InnerStrokeStyle,
  OklchColorValue,
  OrnamentKind,
  ShapeSilhouette,
  SurfacePatternKind,
} from './tokens.js';

export type ReferenceImageIntent = 'all' | 'color' | 'structure' | 'typography' | 'mood';

export interface ConceptReferenceImage {
  id: string;
  name: string;
  /** Relative path under workspace (e.g. "gdt-workspace/references/ref-1.png") for local CLI / MCP agents */
  workspacePath?: string;
  /** Preview URL (/api/references/... or inline data URL fallback) */
  previewUrl?: string;
  /** Which aspect of this reference image the user wants to borrow */
  intent: ReferenceImageIntent;
  /** Optional short note from the user about this reference */
  note?: string;
  /** Dominant HEX colors sampled from the image */
  extractedHexes?: string[];
  /** Extracted OKLCH dominant colors for direct palette grounding */
  extractedOklch?: OklchColorValue[];
  /** Average perceived luminance (0..1) */
  luminance?: number;
}

export type DraftContainerStyle =
  | 'solid'
  | 'outlined'
  | 'glass'
  | 'beveled'
  | 'hardShadow'
  | 'minimal';

export interface DraftColorPillar {
  palette: DesignPalette;
  semantic?: {
    positive?: OklchColorValue;
    warning?: OklchColorValue;
    danger?: OklchColorValue;
  };
  summaryLabel: string;
}

export interface DraftTypographyPillar {
  displayFamily: string[];
  bodyFamily: string[];
  monoFamily: string[];
  scale: number;
  headingWeight: number;
  summaryLabel: string;
}

export interface DraftShapePillar {
  containerStyle: DraftContainerStyle;
  silhouette: ShapeSilhouette;
  corners: number;
  strokeWidth: number;
  innerStrokeStyle: InnerStrokeStyle;
  ornamentKind: OrnamentKind;
  dividerStyle: GameFrameValue['dividerStyle'];
  bottomLipDepth: number;
  summaryLabel: string;
}

export interface DraftSurfacePillar {
  patternKind: SurfacePatternKind;
  patternOpacity: number;
  glassBlurPx: number;
  sheenIntensity: number;
  depth: number;
  shadowOpacity: number;
  summaryLabel: string;
}

export interface DraftSpacingPillar {
  density: 'compact' | 'balanced' | 'airy';
  spacingScale: number;
  summaryLabel: string;
}

export interface DraftPillars {
  color: DraftColorPillar;
  typography: DraftTypographyPillar;
  shape: DraftShapePillar;
  surface: DraftSurfacePillar;
  spacing: DraftSpacingPillar;
}

export type DraftSourceKind = 'local-engine' | 'ai-cli' | 'mcp-agent';

export interface ConceptDraft {
  id: string;
  title: string;
  branchTag: string;
  rationale: string;
  borrowedTraits: string[];
  source: DraftSourceKind;
  pillars: DraftPillars;
  /** Free-form AI-authored self-contained HTML (+ inline SVG) game UI concept specimen (640x400) */
  previewHtml?: string;
  /** Free-form CSS for the concept specimen (rendered inside a sandboxed iframe) */
  previewCss?: string;
  /** Optional HTTPS webfont stylesheet URLs (e.g. Google Fonts) used by this concept draft */
  fontImports?: string[];
  /** Optional fine-grained token overrides layered on top of materialized 5 pillars */
  tokenOverrides?: Record<string, unknown>;
}

export type DraftPillarSelection = Partial<Record<CoreTokenPillarId, string>>;

export interface DraftFeedbackEntry {
  id: string;
  round: number;
  note: string;
  pinnedDraftIds: string[];
  createdAt: string;
}

export interface UiStyleRegion {
  refIndex?: number;
  label: string;
  /** Normalized 0..1 bounding box coordinates */
  x: number;
  y: number;
  w: number;
  h: number;
}

export type DraftSlotLetter = 'A' | 'B' | 'C' | 'D';

export interface UiStyleVariationBrief {
  label?: string;
  keepInvariants?: string;
  paletteShift?: string;
  geometryAndOrnament?: string;
  surfaceAndDepth?: string;
  layoutAndDensity?: string;
  mustDifferFrom?: string;
}

export interface UiStyleContract {
  sourceSummary?: string;
  designThesis?: string;
  uiPalette?: Record<string, string>;
  frameStack?: {
    borderLayers?: string;
    cornerGeometry?: string;
    cornerOrnament?: string;
    shadowAndBevel?: string;
    dividerStyle?: string;
  };
  materialAndLight?: {
    materiality?: string;
    lightDirection?: string;
    glossOrGradient?: string;
    surfaceTexture?: string;
    transparency?: string;
  };
  componentRecipes?: {
    header?: string;
    tabs?: string;
    primaryButton?: string;
    secondaryButton?: string;
    gauges?: string;
    slots?: string;
    badgeAndCounter?: string;
    typography?: string;
  };
  forbiddenAntiPatterns?: string[];
  observedVsInferred?: {
    observed?: string[];
    inferred?: string[];
  };
  uiRegions?: UiStyleRegion[];
  variationBriefs?: Partial<Record<DraftSlotLetter, UiStyleVariationBrief>>;
}

export interface ConceptDraftSession {
  version: 1;
  updatedAt: string;
  round: number;
  prompt: string;
  references: ConceptReferenceImage[];
  drafts: ConceptDraft[];
  pinnedDraftIds: string[];
  pillarSelection: DraftPillarSelection;
  activeDraftId?: string;
  /** Extracted UI visual grammar contract (colors, border stack, material, component recipes, anti-patterns) */
  styleContract?: UiStyleContract;
  feedbackHistory: DraftFeedbackEntry[];
  aiStatus?: {
    mode: DraftSourceKind;
    pendingRequest?: boolean;
    lastMessage?: string;
  };
}
