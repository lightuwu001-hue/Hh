/**
 * @gdt/handoff — Choreography section of the implementation guide.
 * Prints recipe timing resolved for the project theme, next to the token names it came from, so the
 * implementer binds tokens instead of copying milliseconds.
 */

import { readMotionUsage, resolveRecipeTiming, type ResolvedDesignSystem } from '@gdt/core';
import type {
  GdtRegistry,
  InterruptPolicyKind,
  MotionClipValue,
  MotionPhaseValue,
  ReducedMotionFallbackKind,
  SituationRecipe,
  StaggerCurveKind,
  TimelineTrack,
  TokenRef,
  TokenType,
} from '@gdt/schema';
import { escapeCell } from './guide-text.js';

const INTERRUPT_LABELS: Record<InterruptPolicyKind, string> = {
  retarget: '지금 모습에서 새 목표로 이어 간다',
  reverse: '지금 모습에서 되돌아간다',
  snap: '끝 모습으로 바로 맞춘다',
  queue: '끝까지 재생한 뒤 다음을 시작한다',
};

const REDUCED_LABELS: Record<ReducedMotionFallbackKind | 'none', string> = {
  static: '움직임 없이 끝 모습만 보여 준다',
  opacityOnly: '이동·크기 변화를 빼고 투명도만 바꾼다',
  borderOnly: '움직임 대신 테두리 강조로 알린다',
  none: '줄이지 않고 그대로 재생한다',
};

const STAGGER_CURVE_LABELS: Partial<Record<StaggerCurveKind, string>> = {
  linear: '일정한 간격',
  easeOut: '뒤로 갈수록 간격이 좁아짐',
};

export interface RecipeTimingSummary {
  totalDurationMs: number;
  tracks: Array<{ id: string; startMs: number; durationMs: number }>;
  stagger?: { stepMs: number; maxTotalMs?: number; curve?: StaggerCurveKind };
}

function tokenPath(ref: TokenRef): string {
  return ref.slice(1, -1);
}

function readToken<T>(ds: ResolvedDesignSystem, ref: TokenRef | undefined, type: TokenType): T | undefined {
  const entry = ref ? ds.tokens[tokenPath(ref)] : undefined;
  return entry?.type === type ? (entry.resolvedValue as T) : undefined;
}

/** Plain-number timing of a recipe under the project theme. */
export function summarizeRecipeTiming(recipe: SituationRecipe, ds: ResolvedDesignSystem): RecipeTimingSummary {
  const tracks = resolveRecipeTiming(recipe, ds).tracks.map(({ id, startMs, durationMs }) => ({ id, startMs, durationMs }));
  const phase = readToken<MotionPhaseValue>(ds, recipe.staggerToken, 'motion.phase');
  return {
    totalDurationMs: tracks.reduce((max, t) => Math.max(max, t.startMs + t.durationMs), 0),
    tracks,
    ...(phase
      ? { stagger: { stepMs: phase.staggerMs, maxTotalMs: phase.maxTotalStaggerMs, curve: phase.staggerCurve } }
      : {}),
  };
}

function interruptText(policy: InterruptPolicyKind): string {
  return `${INTERRUPT_LABELS[policy]} (\`${policy}\`)`;
}

function reducedText(kind: ReducedMotionFallbackKind | 'none'): string {
  return `${REDUCED_LABELS[kind] ?? '-'} (\`${kind}\`)`;
}

/** Where a track's timing and end state come from; empty for tracks authored in plain numbers. */
function describeTrackBinding(track: TimelineTrack): string {
  const parts: string[] = [];
  if (track.kind === 'pose' && track.clipToken) parts.push(`클립 \`${tokenPath(track.clipToken)}\``);
  if (track.durationToken) parts.push(`시간 \`${tokenPath(track.durationToken)}\``);
  if (track.startAfterTrack) parts.push(`\`${track.startAfterTrack}\`이 끝난 뒤 시작`);
  if (track.kind === 'pose' && track.holdEnd) parts.push('끝 모습 유지');
  return parts.map((p) => ` · ${p}`).join('');
}

function renderStagger(recipe: SituationRecipe, timing: RecipeTimingSummary): string[] {
  if (!recipe.staggerToken || !timing.stagger) return [];
  const { stepMs, maxTotalMs, curve } = timing.stagger;
  const parts = [`항목마다 ${stepMs}ms씩 늦게 시작`];
  if (maxTotalMs) parts.push(`전체 시차는 최대 ${maxTotalMs}ms`);
  const curveLabel = curve && STAGGER_CURVE_LABELS[curve];
  if (curveLabel) parts.push(curveLabel);
  return [`  - **여러 항목**: ${parts.join(', ')} (\`${tokenPath(recipe.staggerToken)}\`)`];
}

function renderRecipe(recipe: SituationRecipe, ds: ResolvedDesignSystem): string[] {
  const timing = summarizeRecipeTiming(recipe, ds);
  const lines = [
    `- **\`${recipe.id}\`** ${recipe.name} — 강도 ${recipe.intensity}, 시계 \`${recipe.clockDomain}\`, 총 ${timing.totalDurationMs}ms`,
  ];
  const usage = readMotionUsage(recipe.usage);
  if (usage.when) lines.push(`  - **언제 쓰나**: ${usage.when}`);
  if (usage.avoid) lines.push(`  - **쓰면 안 되는 때**: ${usage.avoid}`);
  if (usage.interrupt) lines.push(`  - **중간에 끊기면**: ${interruptText(usage.interrupt)}`);
  if (recipe.reducedFallback) lines.push(`  - **모션 줄이기**: ${reducedText(recipe.reducedFallback)}`);
  lines.push(...renderStagger(recipe, timing));
  recipe.tracks.forEach((track, i) => {
    const { startMs, durationMs } = timing.tracks[i];
    lines.push(
      `  - ${startMs}~${startMs + durationMs}ms · \`${track.kind}\` · ${track.phase} · ${track.label}${describeTrackBinding(track)}`
    );
  });
  return lines;
}

function renderClipCatalogue(recipes: SituationRecipe[], ds: ResolvedDesignSystem): string[] {
  const refs = new Set<TokenRef>();
  for (const recipe of recipes) {
    for (const track of recipe.tracks) if (track.kind === 'pose' && track.clipToken) refs.add(track.clipToken);
  }
  const rows = [...refs].sort().flatMap((ref) => {
    const clip = readToken<MotionClipValue>(ds, ref, 'motion.clip');
    if (!clip) return [];
    const usage = readMotionUsage(clip.usage);
    const cells = [
      `\`${tokenPath(ref)}\``,
      `${clip.durationMs}ms${clip.iterations === 0 ? ' (반복)' : ''}`,
      usage.when ?? '-',
      usage.avoid ?? '-',
      usage.interrupt ? interruptText(usage.interrupt) : '-',
      reducedText(clip.reducedFallback),
    ];
    return [`| ${cells.map(escapeCell).join(' | ')} |`];
  });
  if (rows.length === 0) return [];
  return [
    '### 쓰인 모션 클립',
    '',
    '같은 클립은 부품 하나로 만들어 함께 씁니다. 키프레임 값은 `tokens.resolved.json`에 있습니다.',
    '',
    '| 클립 | 길이 | 언제 쓰나 | 쓰면 안 되는 때 | 중간에 끊기면 | 모션 줄이기 |',
    '|---|---|---|---|---|---|',
    ...rows,
    '',
  ];
}

/** Section 7 of a screen guide: recipes the screen calls, then the clips they use. */
export function renderChoreographySection(
  registry: GdtRegistry,
  ds: ResolvedDesignSystem,
  recipeIds: string[]
): string[] {
  const lines = ['## 7. 연출', ''];
  if (recipeIds.length === 0) return [...lines, '이 화면이 직접 부르는 연출 레시피가 없습니다.', ''];

  const recipes = recipeIds.map((id) => registry.recipes[id]).filter((r) => r !== undefined);
  for (const recipe of recipes) lines.push(...renderRecipe(recipe, ds));
  lines.push(
    '',
    '전체 트랙 값은 `recipes.bundle.json`에 있습니다. 시간은 이 테마로 계산한 `resolvedTiming`이 기준입니다.',
    '',
    ...renderClipCatalogue(recipes, ds)
  );
  return lines;
}
