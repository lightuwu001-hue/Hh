/**
 * @gdt/core — Motion Authoring Rules
 * Validates track-authored `motion.clip` tokens and the motion token references inside recipes.
 * Works on raw user JSON, so every field is treated as untrusted.
 */

import {
  isTokenNode,
  isTokenRef,
  type GdtRegistry,
  type InterruptPolicyKind,
  type MotionClipValue,
  type MotionUsageNote,
  type PoseTrack,
  type SituationRecipe,
  type TokenType,
  type ValidationIssue,
} from '@gdt/schema';
import type { ResolvedDesignSystem } from './composer.js';
import {
  hasClipTracks,
  resolveClipLiteralScale,
  resolveTrackEase,
  resolveTrackMs,
  scheduleClipTracks,
  TRACK_CHANNELS,
  type ScheduledClipTrack,
} from './motion-tracks.js';
import { resolveRecipeTiming } from './recipe-timing.js';

const CLIP_PREFIX = 'motion.clip.';
/** Two times closer than this are the same moment (token durations are whole ms). */
const TIME_EPSILON_MS = 0.5;
const VALUE_EPSILON = 1e-4;
/** The director never plays a recipe for less than this, so shorter exits can still reappear. */
const MIN_RECIPE_MS = 200;
const HIDDEN_OPACITY = 0.01;

const INTERRUPT_POLICIES: Readonly<Record<InterruptPolicyKind, true>> = {
  retarget: true,
  reverse: true,
  snap: true,
  queue: true,
};

type Tokens = ResolvedDesignSystem['tokens'];

function error(rule: ValidationIssue['rule'], path: string, message: string, agentFixHint: string): ValidationIssue {
  return { rule, severity: 'error', path, message, agentFixHint };
}

function warning(rule: ValidationIssue['rule'], path: string, message: string, agentFixHint: string): ValidationIssue {
  return { rule, severity: 'warning', path, message, agentFixHint };
}

/** Issue when `ref` is not a reference to an existing token of `type`. */
export function checkTokenRef(tokens: Tokens, ref: unknown, type: TokenType, path: string): ValidationIssue | undefined {
  const entry = isTokenRef(ref) ? tokens[ref.slice(1, -1)] : undefined;
  if (entry?.type === type) return undefined;
  const reason = entry
    ? `${entry.type} 타입 토큰 '${String(ref)}'을 참조합니다. ${type} 토큰이 필요합니다.`
    : `유효하지 않은 토큰 참조 '${String(ref)}'을 사용합니다.`;
  return error('reference-resolution', path, `'${path}'가 ${reason}`, `존재하는 ${type} 토큰을 '{token.path}' 형식으로 연결하세요.`);
}

/** Valid fields of an untrusted usage note; anything malformed is left out. */
export function readMotionUsage(usage: unknown): Partial<MotionUsageNote> {
  if (typeof usage !== 'object' || usage === null) return {};
  const { when, avoid, interrupt } = usage as Record<string, unknown>;
  const note: Partial<MotionUsageNote> = {};
  if (typeof when === 'string' && when.trim() !== '') note.when = when;
  if (typeof avoid === 'string' && avoid.trim() !== '') note.avoid = avoid;
  if (typeof interrupt === 'string' && Object.hasOwn(INTERRUPT_POLICIES, interrupt)) {
    note.interrupt = interrupt as InterruptPolicyKind;
  }
  return note;
}

/** A usage note is optional, but a written one must be complete. */
function checkUsage(usage: unknown, path: string): ValidationIssue[] {
  if (usage === undefined) return [];
  if (typeof usage !== 'object' || usage === null || Array.isArray(usage)) {
    return [error('schema-integrity', path, `'${path}'가 객체가 아닙니다.`, `{ when, avoid, interrupt } 형태로 적으세요.`)];
  }
  const valid = readMotionUsage(usage);
  const issues: ValidationIssue[] = [];
  for (const key of ['when', 'avoid'] as const) {
    if (valid[key] === undefined) {
      issues.push(error('schema-integrity', `${path}.${key}`, `'${path}.${key}'가 비어 있거나 글자가 아닙니다.`, `쓰임새를 한 문장으로 적으세요.`));
    }
  }
  if (valid.interrupt === undefined) {
    issues.push(
      error(
        'schema-integrity',
        `${path}.interrupt`,
        `'${path}.interrupt' 값이 없거나 지원하지 않는 값입니다.`,
        `${Object.keys(INTERRUPT_POLICIES).join(', ')} 중 하나를 쓰세요.`
      )
    );
  }
  return issues;
}

function checkTrackTime(
  tokens: Tokens,
  value: unknown,
  path: string,
  min: { value: number; inclusive: boolean }
): ValidationIssue | undefined {
  if (isTokenRef(value)) {
    const refIssue = checkTokenRef(tokens, value, 'duration', path);
    if (refIssue) return refIssue;
  }
  const ms = resolveTrackMs(value, tokens, 1);
  if (ms !== undefined && (min.inclusive ? ms >= min.value : ms > min.value)) return undefined;
  return error(
    'schema-integrity',
    path,
    `'${path}'의 시간 값이 올바르지 않습니다.`,
    `duration 토큰 참조('{motion.duration.fast}') 또는 { "value": ${min.inclusive ? '0 이상' : '0보다 큰 수'}, "unit": "ms" }를 쓰세요.`
  );
}

/** Checks one authored track in isolation. */
function checkTrack(tokens: Tokens, track: unknown, path: string, isLoop: boolean): ValidationIssue[] {
  if (typeof track !== 'object' || track === null || Array.isArray(track)) {
    return [error('schema-integrity', path, `트랙 '${path}'이 객체가 아닙니다.`, `{ prop, from, to, duration } 형태의 트랙을 작성하세요.`)];
  }
  const t = track as Record<string, unknown>;
  const issues: ValidationIssue[] = [];
  const add = (issue: ValidationIssue | undefined) => {
    if (issue) issues.push(issue);
  };

  if (typeof t.prop !== 'string' || !Object.hasOwn(TRACK_CHANNELS, t.prop)) {
    add(
      error(
        'schema-integrity',
        `${path}.prop`,
        `트랙 속성 '${String(t.prop)}'은 지원하지 않습니다.`,
        `${Object.keys(TRACK_CHANNELS).join(', ')} 중 하나를 쓰세요.`
      )
    );
  }
  for (const key of ['from', 'to'] as const) {
    if (typeof t[key] !== 'number' || !Number.isFinite(t[key])) {
      add(error('schema-integrity', `${path}.${key}`, `트랙 값 '${path}.${key}'이 유한한 숫자가 아닙니다.`, `단위 없는 숫자를 쓰세요.`));
    }
  }

  add(checkTrackTime(tokens, t.duration, `${path}.duration`, { value: 0, inclusive: false }));
  if (t.delay !== undefined) add(checkTrackTime(tokens, t.delay, `${path}.delay`, { value: 0, inclusive: true }));
  if (t.after !== undefined && t.after !== 'previous') {
    add(error('schema-integrity', `${path}.after`, `'${path}.after' 값 '${String(t.after)}'은 지원하지 않습니다.`, `'previous'만 쓸 수 있습니다.`));
  }

  if (isTokenRef(t.ease)) {
    add(checkTokenRef(tokens, t.ease, 'cubicBezier', `${path}.ease`));
  } else if (!resolveTrackEase(t.ease, tokens)) {
    add(
      error('schema-integrity', `${path}.ease`, `'${path}.ease'가 올바른 커브가 아닙니다.`, `cubicBezier 토큰 참조 또는 숫자 4개 배열을 쓰세요.`)
    );
  }

  if (!isLoop && typeof t.duration === 'object' && t.duration !== null) {
    add(
      warning(
        'zero-hardcoded-literal',
        `${path}.duration`,
        `반복하지 않는 클립의 트랙 '${path}'이 시간을 ms 값으로 직접 적어 테마 속도를 따라가지 않습니다.`,
        `'{motion.duration.*}' 토큰을 참조하세요. ms 직접 입력은 맞는 토큰이 없는 루프 클립에만 쓰세요.`
      )
    );
  }
  return issues;
}

/** Checks how tracks that drive the same channel meet: no overlap, no value jump. */
function checkTrackSequence(scheduled: ScheduledClipTrack[], path: string): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const reported = new Set<string>();
  const reportOnce = (kind: string, a: ScheduledClipTrack, b: ScheduledClipTrack, build: () => ValidationIssue) => {
    const key = `${kind}:${a.index}:${b.index}`;
    if (reported.has(key)) return;
    reported.add(key);
    issues.push(build());
  };

  for (const channel of new Set(scheduled.flatMap((t) => t.channels))) {
    const own = scheduled.filter((t) => t.channels.includes(channel));
    for (let i = 1; i < own.length; i++) {
      const next = own[i];
      const trackPath = `${path}.tracks.${next.index}`;
      const overlapping = own.slice(0, i).find((t) => t.endMs - next.startMs > TIME_EPSILON_MS);
      if (overlapping) {
        reportOnce('overlap', overlapping, next, () =>
          error(
            'schema-integrity',
            trackPath,
            `클립 '${path}'의 ${overlapping.index}번(${overlapping.prop})과 ${next.index}번(${next.prop}) 트랙이 같은 속성을 동시에 움직입니다.`,
            `뒤 트랙에 "after": "previous"를 넣어 앞 트랙이 끝난 뒤 시작하게 하세요.`
          )
        );
        continue;
      }
      const prev = own[i - 1];
      if (Math.abs(prev.to - next.from) > VALUE_EPSILON) {
        reportOnce('jump', prev, next, () =>
          error(
            'schema-integrity',
            trackPath,
            `클립 '${path}'의 ${next.prop} 값이 ${prev.to}에서 ${next.from}(으)로 끊어집니다.`,
            `${next.index}번 트랙의 from을 앞 트랙의 to(${prev.to})와 같게 맞추세요.`
          )
        );
      }
    }
  }
  return issues;
}

/** `after: 'previous'` needs an earlier-listed track of the same property to follow. */
function checkAnchors(tracks: unknown[], path: string): ValidationIssue[] {
  const seen = new Set<string>();
  const issues: ValidationIssue[] = [];
  tracks.forEach((track, i) => {
    const t = (typeof track === 'object' && track !== null ? track : {}) as { prop?: unknown; after?: unknown };
    if (typeof t.prop !== 'string' || !Object.hasOwn(TRACK_CHANNELS, t.prop)) return;
    const channels = TRACK_CHANNELS[t.prop as keyof typeof TRACK_CHANNELS];
    if (t.after === 'previous' && !channels.some((c) => seen.has(c))) {
      issues.push(
        error(
          'schema-integrity',
          `${path}.tracks.${i}.after`,
          `클립 '${path}'의 ${i}번 트랙 앞에 이어받을 ${t.prop} 트랙이 없습니다.`,
          `같은 속성의 앞 트랙을 먼저 적거나, 시작을 늦추려면 delay를 쓰세요.`
        )
      );
    }
    for (const c of channels) seen.add(c);
  });
  return issues;
}

function checkClipTracks(ds: ResolvedDesignSystem, path: string, raw: unknown): ValidationIssue[] {
  if (!hasClipTracks(raw)) return [];
  const { tracks, keyframes, iterations } = raw as { tracks: unknown; keyframes?: unknown; iterations?: unknown };
  const issues: ValidationIssue[] = [];
  if (keyframes !== undefined) {
    issues.push(
      error(
        'schema-integrity',
        path,
        `클립 '${path}'에 tracks와 keyframes가 함께 있습니다.`,
        `둘 중 하나만 남기세요. 속성마다 시간이 다르면 tracks를 쓰세요.`
      )
    );
  }
  if (!Array.isArray(tracks) || tracks.length === 0) {
    issues.push(
      error('schema-integrity', `${path}.tracks`, `클립 '${path}'의 tracks가 비어 있거나 배열이 아닙니다.`, `트랙을 1개 이상 적으세요.`)
    );
    return issues;
  }
  tracks.forEach((track, i) => issues.push(...checkTrack(ds.tokens, track, `${path}.tracks.${i}`, iterations === 0)));
  issues.push(...checkAnchors(tracks, path));
  const scheduled = scheduleClipTracks(tracks, ds.tokens, resolveClipLiteralScale(ds.spec, path));
  issues.push(...checkTrackSequence(scheduled, path));
  return issues;
}

function toKebab(id: string): string {
  return id
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
}

export function isCoreToken(registry: GdtRegistry, path: string): boolean {
  let node: unknown = registry.coreTokens;
  for (const segment of path.split('.')) {
    if (typeof node !== 'object' || node === null) return false;
    node = (node as Record<string, unknown>)[segment];
  }
  return isTokenNode(node);
}

/** Id of the registered screen that a shared token's own name starts with, if any. */
export function findScreenNamePrefix(registry: GdtRegistry, tokenName: string): string | undefined {
  const name = toKebab(tokenName);
  return Object.keys(registry.screens).find((id) => {
    const screen = toKebab(id);
    return screen !== '' && (name === screen || name.startsWith(`${screen}-`));
  });
}

/** Clips are shared vocabulary; naming one after a screen hides it from every other screen. */
function checkClipName(registry: GdtRegistry, path: string): ValidationIssue | undefined {
  if (!path.startsWith(CLIP_PREFIX) || isCoreToken(registry, path)) return undefined;
  const screenId = findScreenNamePrefix(registry, path.slice(CLIP_PREFIX.length));
  if (!screenId) return undefined;
  return warning(
    'token-naming',
    path,
    `클립 '${path}'의 이름이 화면 ID '${screenId}'로 시작합니다. 다른 화면에서 다시 쓰기 어려워집니다.`,
    `화면 이름 대신 쓰임새로 이름을 지으세요 (예: motion.clip.enter.rise, motion.clip.emphasis.bump).`
  );
}

/** True when following `startAfterTrack` from `startId` comes back to a visited track. */
function hasFollowCycle(recipe: SituationRecipe, startId: string): boolean {
  const visited = new Set<string>();
  let id: string | undefined = startId;
  while (id !== undefined) {
    if (visited.has(id)) return true;
    visited.add(id);
    id = recipe.tracks.find((t) => t.id === id)?.startAfterTrack;
  }
  return false;
}

/** A pose needs keyframes of its own or a clip that plays through once. */
function checkPoseSource(tokens: Tokens, track: PoseTrack, path: string): ValidationIssue | undefined {
  if (track.clipToken === undefined) {
    if (Array.isArray(track.keyframes) && track.keyframes.length > 0) return undefined;
    return error(
      'schema-integrity',
      `${path}.keyframes`,
      `pose 트랙 '${track.id}'에 키프레임이 없어 아무 움직임도 나오지 않습니다.`,
      `keyframes를 적거나 clipToken으로 motion.clip 토큰을 연결하세요.`
    );
  }
  const clip = isTokenRef(track.clipToken) ? tokens[track.clipToken.slice(1, -1)] : undefined;
  if (clip?.type !== 'motion.clip' || (clip.resolvedValue as MotionClipValue).iterations !== 0) return undefined;
  return warning(
    'schema-integrity',
    `${path}.clipToken`,
    `트랙 '${track.id}'이 반복 클립 '${track.clipToken}'을 쓰지만 레시피에서는 한 번만 재생됩니다.`,
    `한 번 재생하는 클립으로 바꾸거나, 반복은 레시피 대신 대상에 클립을 직접 적용하세요.`
  );
}

/** Opacity of a resolved pose track at `ms` within the track; the director also interpolates it linearly. */
function poseOpacityAt(track: PoseTrack, ms: number): number {
  const kfs = Array.isArray(track.keyframes) ? track.keyframes : [];
  if (kfs.length === 0) return 1;
  const at = track.durationMs > 0 ? Math.min(1, ms / track.durationMs) : 1;
  const nextIndex = kfs.findIndex((kf) => kf.at >= at);
  const next = kfs[nextIndex < 0 ? kfs.length - 1 : nextIndex];
  const prev = nextIndex > 0 ? kfs[nextIndex - 1] : next;
  const t = next.at > prev.at ? Math.min(1, (at - prev.at) / (next.at - prev.at)) : 1;
  return (prev.opacity ?? 1) + ((next.opacity ?? 1) - (prev.opacity ?? 1)) * t;
}

/** Without `holdEnd` a faded-out target snaps back to visible while longer tracks still play. */
function checkHiddenEnds(ds: ResolvedDesignSystem, recipe: SituationRecipe, owner: string): ValidationIssue[] {
  const { tracks } = resolveRecipeTiming(recipe, ds);
  const endOf = (t: { startMs: number; durationMs: number }) => t.startMs + t.durationMs;
  const recipeEndMs = tracks.reduce((max, t) => Math.max(max, endOf(t)), MIN_RECIPE_MS);
  const poses = tracks.filter((t): t is PoseTrack => t.kind === 'pose');

  return poses.flatMap((track) => {
    const endMs = endOf(track);
    if (track.holdEnd || recipeEndMs - endMs <= TIME_EPSILON_MS) return [];
    if (poseOpacityAt(track, track.durationMs) > HIDDEN_OPACITY) return [];
    // Another pose may keep the target hidden from here on, such as an entrance starting at 0
    const staysHidden = poses.some((other) => {
      if (other === track || other.startMs > endMs + TIME_EPSILON_MS) return false;
      const plays = endOf(other) > endMs + TIME_EPSILON_MS;
      return (plays || other.holdEnd) && poseOpacityAt(other, Math.max(0, endMs - other.startMs)) <= HIDDEN_OPACITY;
    });
    if (staysHidden) return [];
    return [
      warning(
        'schema-integrity',
        `${owner}.${track.id}.holdEnd`,
        `트랙 '${track.id}'은 투명하게 끝나지만 레시피가 끝나기 전에 풀려서, 사라진 대상이 다시 보입니다.`,
        `이 pose 트랙에 "holdEnd": true를 넣어 끝 모습을 유지하세요.`
      ),
    ];
  });
}

function checkRecipe(ds: ResolvedDesignSystem, recipeId: string, recipe: SituationRecipe): ValidationIssue[] {
  const { tokens } = ds;
  const owner = `recipes.${recipeId}`;
  const issues: ValidationIssue[] = [];
  const checkRef = (ref: unknown, type: TokenType, path: string) => {
    if (ref === undefined) return;
    const issue = checkTokenRef(tokens, ref, type, path);
    if (issue) issues.push(issue);
  };

  issues.push(...checkUsage(recipe.usage, `${owner}.usage`));
  checkRef(recipe.staggerToken, 'motion.phase', `${owner}.staggerToken`);
  const ids = recipe.tracks.map((t) => t.id);
  for (const id of new Set(ids.filter((id, i) => ids.indexOf(id) !== i))) {
    issues.push(
      error(
        'schema-integrity',
        `${owner}.${id}`,
        `레시피 '${recipeId}'에 id가 '${id}'인 트랙이 여러 개 있습니다.`,
        `트랙마다 다른 id를 쓰세요. startAfterTrack이 id로 트랙을 찾습니다.`
      )
    );
  }
  for (const track of recipe.tracks) {
    const path = `${owner}.${track.id}`;
    checkRef(track.durationToken, 'duration', `${path}.durationToken`);
    if (track.kind === 'pose') {
      checkRef(track.clipToken, 'motion.clip', `${path}.clipToken`);
      const poseIssue = checkPoseSource(tokens, track, path);
      if (poseIssue) issues.push(poseIssue);
    }

    const followed = track.startAfterTrack;
    if (followed === undefined) continue;
    if (!recipe.tracks.some((t) => t.id === followed)) {
      issues.push(
        error(
          'reference-resolution',
          `${path}.startAfterTrack`,
          `트랙 '${track.id}'이 레시피에 없는 트랙 '${followed}'을 따라갑니다.`,
          `같은 레시피 안의 트랙 id를 쓰세요.`
        )
      );
    } else if (hasFollowCycle(recipe, track.id)) {
      issues.push(
        error(
          'reference-resolution',
          `${path}.startAfterTrack`,
          `트랙 '${track.id}'의 startAfterTrack이 순환합니다.`,
          `순환 고리에 있는 트랙 하나에서 startAfterTrack을 지우고 startMs로 시작 시점을 정하세요.`
        )
      );
    }
  }
  issues.push(...checkHiddenEnds(ds, recipe, owner));
  return issues;
}

/** Runs every motion authoring rule over the composed tokens and registered recipes. */
export function checkMotionRules(registry: GdtRegistry, ds: ResolvedDesignSystem): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  for (const [path, entry] of Object.entries(ds.tokens)) {
    if (entry.type !== 'motion.clip') continue;
    issues.push(...checkClipTracks(ds, path, entry.rawValue));
    if (typeof entry.rawValue === 'object' && entry.rawValue !== null) {
      issues.push(...checkUsage((entry.rawValue as { usage?: unknown }).usage, `${path}.usage`));
    }
    const nameIssue = checkClipName(registry, path);
    if (nameIssue) issues.push(nameIssue);
  }
  for (const [recipeId, recipe] of Object.entries(registry.recipes)) {
    issues.push(...checkRecipe(ds, recipeId, recipe));
  }
  return issues;
}
