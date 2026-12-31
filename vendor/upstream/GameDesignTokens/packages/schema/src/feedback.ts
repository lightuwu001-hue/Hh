/**
 * @gdt/schema — Spatiotemporal Feedback Loop (v3) & 10-Rule Validator Report Schemas
 * Supports Pin + Region Box + Timeline Span [t0..t1] + Non-visual Track Picker +
 * Proposed Slider Deltas + Needs-Review Before/After Replay Approval.
 */

import type { ChoreographyPhase } from './recipes.js';
import type { FixtureVariantKind } from './screens.js';
import type { VibeMacros } from './taste.js';

export type FeedbackStatus = 'open' | 'needs_review' | 'resolved';
export type FeedbackPriority = 'must' | 'nice';
/**
 * Defect class from the acceptance criteria (see @gdt/core `ACCEPTANCE_CRITERIA`):
 * the first four are failures; 'tolerance' marks a difference that is allowed and should not cost fix time.
 */
export type FeedbackDefectClass =
  | 'text-break'
  | 'layout-break'
  | 'aesthetic-loss'
  | 'missing-or-malfunction'
  | 'tolerance';
export type FeedbackScope = 'node' | 'region' | 'timeline_span' | 'screen' | 'global_tokens';

export interface FeedbackSpatialTarget {
  kind: 'point' | 'box';
  /** Coordinates in reference logical stage space */
  x: number;
  y: number;
  width?: number;
  height?: number;
  hitNodeIds: string[];
  primaryNodeKind?: string;
  primaryNodePath?: string;
  /** Deterministic CSS selector for sub-elements without an explicit data-node-id (AI-only metadata) */
  cssSelector?: string;
  /** HTML/SVG tag name of the picked leaf element (e.g. svg, span, button, img) */
  elementTag?: string;
  /** Concise computed style snapshot (font size, color, box size) for accurate AI revisions */
  computedStyleHint?: string;
}

export interface FeedbackTemporalTarget {
  frozenAtMs: number;
  rangeStartMs?: number;
  rangeEndMs?: number;
  totalDurationMs: number;
  seed: number;
  recipeId?: string;
  phase?: ChoreographyPhase;
  selectedTrackId?: string;
  activeTracksAtMoment: Array<{
    trackId: string;
    label: string;
    kind: string;
    phase: ChoreographyPhase;
  }>;
}

export interface FeedbackProposedDelta {
  vibeMacroDeltas?: Partial<VibeMacros>;
  tokenOverrides?: Record<string, unknown>;
  note?: string;
}

export interface FeedbackSnapshot {
  capturedAt: string;
  vibeMacros: VibeMacros;
  relevantTokenValues: Record<string, unknown>;
  /** Optional lightweight cropped SVG/Canvas data URL for multimodal AI inspection */
  cropDataUrl?: string;
  /** Workspace-relative PNG of the target, e.g. 'ui-feedback-pictures/<itemId>-before.png' */
  picturePath?: string;
}

export interface FeedbackResolution {
  resolvedBy: 'agent' | 'human';
  resolvedAt: string;
  summary: string;
  modifiedPaths: string[];
}

export interface FeedbackItem {
  id: string;
  no: number;
  status: FeedbackStatus;
  priority: FeedbackPriority;
  scope: FeedbackScope;
  /** Optional acceptance-criteria class of the reported defect */
  defectClass?: FeedbackDefectClass;
  screenId: string;
  screenName: string;
  actId: string;
  actLabel: string;
  fixtureVariant: FixtureVariantKind;
  spatial: FeedbackSpatialTarget;
  temporal?: FeedbackTemporalTarget;
  /** Automatically traced token paths bound to the selected widget/track */
  boundTokenPaths: string[];
  comment: string;
  proposedDelta?: FeedbackProposedDelta;
  beforeSnapshot: FeedbackSnapshot;
  afterSnapshot?: FeedbackSnapshot;
  resolution?: FeedbackResolution;
  createdAt: string;
  updatedAt: string;
}

export interface FeedbackDocument {
  version: '1.0';
  projectName: string;
  items: FeedbackItem[];
}

export type ValidationRuleId =
  | 'schema-integrity'
  | 'zero-hardcoded-literal'
  | 'reference-resolution'
  | 'perceptual-contrast'
  | 'cvd-dual-encoding'
  | 'ergonomics-floor'
  | 'sensory-hierarchy'
  | 'capability-fallback'
  | 'focus-reachability'
  | 'localization-overflow'
  | 'motion-safety'
  | 'css-motion-binding'
  | 'token-tier-direction'
  | 'token-naming'
  | 'behavior-contract';

export interface ValidationIssue {
  rule: ValidationRuleId;
  severity: 'error' | 'warning';
  path: string;
  message: string;
  /** Direct actionable instruction so AI coding agents can self-correct in 1 turn */
  agentFixHint: string;
}

export interface ValidationReport {
  valid: boolean;
  errorCount: number;
  warningCount: number;
  stats: {
    tokenCount: number;
    recipeCount: number;
    screenCount: number;
    checkedContrastPairs: number;
    checkedCvdPairs: number;
  };
  issues: ValidationIssue[];
}
