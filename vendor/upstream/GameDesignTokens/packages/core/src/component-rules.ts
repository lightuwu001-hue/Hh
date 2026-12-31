/**
 * @gdt/core — Component Style Rules
 * Validates `component.style` tokens. Works on raw user JSON, so every field is treated as untrusted.
 */

import {
  COMPONENT_SLOT_TYPES,
  COMPONENT_STATES,
  isTokenRef,
  type ComponentSlotId,
  type ComponentStateId,
  type GdtRegistry,
  type TokenType,
  type ValidationIssue,
} from '@gdt/schema';
import type { ResolvedDesignSystem } from './composer.js';
import { componentSlotDisplay, componentStyleClassName, findClassNameConflict, mergeComponentStyle } from './component-styles.js';
import { checkTokenRef, findScreenNamePrefix, isCoreToken } from './motion-rules.js';
import { hasClipTracks } from './motion-tracks.js';
import { collectTokenRefs } from './tiers.js';
import { describeTokenValueShape, isPlainObject, isTokenValueWellFormed } from './token-value-shape.js';

const COMPONENT_PREFIX = 'component.';

type Tokens = ResolvedDesignSystem['tokens'];

function schemaError(path: string, message: string, agentFixHint: string): ValidationIssue {
  return { rule: 'schema-integrity', severity: 'error', path, message, agentFixHint };
}

/** Issue when `value` is a raw literal, or a reference to a missing or wrong-type token. */
function checkRefOnly(tokens: Tokens, value: unknown, type: TokenType, path: string): ValidationIssue | undefined {
  if (isTokenRef(value)) return checkTokenRef(tokens, value, type, path);
  return {
    rule: 'zero-hardcoded-literal',
    severity: 'error',
    path,
    message: `'${path}'에 토큰 참조가 아닌 값 ${JSON.stringify(value) ?? '(없음)'}이 있습니다.`,
    agentFixHint: `값을 직접 쓰지 말고 ${type} 토큰을 '{token.path}' 형식으로 참조하세요.`,
  };
}

function checkStates(tokens: Tokens, states: unknown, path: string): ValidationIssue[] {
  if (!isPlainObject(states)) {
    return [schemaError(path, `'${path}'가 객체가 아닙니다.`, `{ "normal": { ... }, "focused": { ... } } 형태로 쓰세요.`)];
  }
  const issues: ValidationIssue[] = [];
  for (const [state, slots] of Object.entries(states)) {
    const statePath = `${path}.${state}`;
    if (!(COMPONENT_STATES as readonly string[]).includes(state)) {
      issues.push(schemaError(statePath, `상태 '${state}'는 지원하지 않습니다.`, `${COMPONENT_STATES.join(', ')} 중 하나를 쓰세요.`));
      continue;
    }
    if (!isPlainObject(slots)) {
      issues.push(schemaError(statePath, `'${statePath}'가 객체가 아닙니다.`, `{ "background": "{color.surface.card}" } 형태로 쓰세요.`));
      continue;
    }
    for (const [slot, ref] of Object.entries(slots)) {
      const slotPath = `${statePath}.${slot}`;
      if (!Object.hasOwn(COMPONENT_SLOT_TYPES, slot)) {
        issues.push(
          schemaError(slotPath, `모양 항목 '${slot}'은 지원하지 않습니다.`, `${Object.keys(COMPONENT_SLOT_TYPES).join(', ')} 중 하나를 쓰세요.`)
        );
        continue;
      }
      const issue = checkRefOnly(tokens, ref, COMPONENT_SLOT_TYPES[slot as ComponentSlotId], slotPath);
      if (issue) issues.push(issue);
    }
  }
  return issues;
}

function checkTransition(tokens: Tokens, transition: unknown, path: string): ValidationIssue[] {
  if (!isPlainObject(transition)) {
    return [
      schemaError(
        path,
        `'${path}'가 객체가 아닙니다.`,
        `{ "durationRef": "{motion.duration.fast}", "easingRef": "{motion.easing.smooth}" } 형태로 쓰세요.`
      ),
    ];
  }
  return [
    checkRefOnly(tokens, transition.durationRef, 'duration', `${path}.durationRef`),
    checkRefOnly(tokens, transition.easingRef, 'cubicBezier', `${path}.easingRef`),
  ].filter((i) => i !== undefined);
}

/** Checks the fields written in this token itself, before inheritance. */
function checkOwnFields(tokens: Tokens, raw: Record<string, unknown>, path: string): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (raw.extends !== undefined) {
    const issue = checkRefOnly(tokens, raw.extends, 'component.style', `${path}.extends`);
    if (issue) issues.push(issue);
  }
  if (raw.focusable !== undefined && typeof raw.focusable !== 'boolean') {
    issues.push(schemaError(`${path}.focusable`, `'${path}.focusable'이 true/false가 아닙니다.`, `true 또는 false로 쓰세요.`));
  }
  if (raw.states !== undefined) issues.push(...checkStates(tokens, raw.states, `${path}.states`));
  if (raw.transition !== undefined) issues.push(...checkTransition(tokens, raw.transition, `${path}.transition`));
  return issues;
}

/** Checks that the style is complete once everything inherited through `extends` is counted. */
function checkCompleteness(tokens: Tokens, chain: string[], focusable: boolean, path: string): ValidationIssue[] {
  const raws = chain.map((p) => tokens[p].rawValue).filter(isPlainObject);
  const writes = (state: ComponentStateId) =>
    raws.some((raw) => {
      const slots = isPlainObject(raw.states) ? raw.states[state] : undefined;
      return isPlainObject(slots) && Object.keys(slots).length > 0;
    });
  const issues: ValidationIssue[] = [];
  if (!writes('normal')) {
    issues.push(
      schemaError(`${path}.states.normal`, `부품 '${path}'에 기본 모양(normal)이 없습니다.`, `states.normal에 평소 모양을 적거나 extends로 다른 부품을 이어받으세요.`)
    );
  }
  if (raws.every((raw) => raw.focusable === undefined)) {
    issues.push(
      schemaError(`${path}.focusable`, `부품 '${path}'가 포커스를 받는지 적혀 있지 않습니다.`, `focusable을 true 또는 false로 적으세요.`)
    );
  }
  if (focusable && !writes('focused')) {
    issues.push(
      schemaError(
        `${path}.states.focused`,
        `포커스를 받는 부품 '${path}'에 포커스 모양(focused)이 없어 키보드·패드 사용자가 현재 위치를 알 수 없습니다.`,
        `states.focused에 ringColor와 interaction('{interaction.focused}')을 적거나, 포커스를 받지 않으면 focusable을 false로 바꾸세요.`
      )
    );
  }
  if (raws.every((raw) => raw.transition === undefined)) {
    issues.push(
      schemaError(
        `${path}.transition`,
        `부품 '${path}'에 상태 전환 시간(transition)이 없습니다.`,
        `transition에 durationRef와 easingRef를 토큰 참조로 적으세요.`
      )
    );
  }
  return issues;
}

/** Slots the node mockup would silently ignore, so authors do not wait for a look that never appears. */
function checkHiddenSlots(chain: string[], raw: Record<string, unknown>, path: string): ValidationIssue[] {
  if (!isPlainObject(raw.states)) return [];
  const issues: ValidationIssue[] = [];
  for (const state of COMPONENT_STATES) {
    const slots = raw.states[state];
    if (!isPlainObject(slots)) continue;
    for (const slot of Object.keys(slots)) {
      if (!Object.hasOwn(COMPONENT_SLOT_TYPES, slot)) continue;
      if (componentSlotDisplay(chain, state, slot as ComponentSlotId) !== 'hidden') continue;
      issues.push({
        rule: 'schema-integrity',
        severity: 'warning',
        path: `${path}.states.${state}.${slot}`,
        message: `부품 '${path}'의 ${state} 상태에서 '${slot}' 항목은 노드 목업에 표시되지 않습니다.`,
        agentFixHint: `이 부품이 그리는 다른 항목을 쓰거나 '${slot}'을 지우세요.`,
      });
    }
  }
  return issues;
}

/** Every style must own its class name: a shared one would let one part restyle another. */
function checkClassName(registry: GdtRegistry, path: string, stylePaths: string[]): ValidationIssue | undefined {
  if (isCoreToken(registry, path)) return undefined;
  const conflict = findClassNameConflict(path, stylePaths);
  if (conflict === undefined) return undefined;
  const className = componentStyleClassName(path);
  return {
    rule: 'token-naming',
    severity: 'error',
    path,
    message:
      conflict === path
        ? `부품 '${path}'의 이름에 글자나 숫자가 없어 CSS 클래스를 만들 수 없습니다.`
        : `부품 '${path}'의 CSS 클래스 '.${className}'가 '${conflict}'가 쓰는 클래스와 겹칩니다.`,
    agentFixHint: `다른 부품과 겹치지 않고 '-label', '-fill'로 끝나지 않는 이름을 쓰세요 (예: component.rewardCard).`,
  };
}

/** Reports each malformed value once, on the token that holds it rather than the ones that refer to it. */
function checkTokenValues(tokens: Tokens): ValidationIssue[] {
  const isUsable = (p: string) =>
    Object.hasOwn(tokens, p) && isTokenValueWellFormed(tokens[p].type, tokens[p].resolvedValue);
  return Object.keys(tokens)
    .filter((p) => !isUsable(p) && [...collectTokenRefs(tokens[p].rawValue)].every(isUsable))
    // Track-authored clips have their own rules, which name the exact track
    .filter((p) => !hasClipTracks(tokens[p].rawValue))
    .map((p) =>
      schemaError(
        p,
        `토큰 '${p}'의 값이 ${tokens[p].type} 형식에 맞지 않아 목업과 CSS에서 이 토큰을 건너뜁니다.`,
        `다음 형식으로 쓰세요: ${describeTokenValueShape(tokens[p].type)}`
      )
    );
}

/** Component styles are shared vocabulary; naming one after a screen hides it from every other screen. */
function checkComponentName(registry: GdtRegistry, path: string): ValidationIssue | undefined {
  if (isCoreToken(registry, path)) return undefined;
  const name = path.startsWith(COMPONENT_PREFIX) ? path.slice(COMPONENT_PREFIX.length) : path;
  const screenId = findScreenNamePrefix(registry, name);
  if (!screenId) return undefined;
  return {
    rule: 'token-naming',
    severity: 'warning',
    path,
    message: `부품 '${path}'의 이름이 화면 ID '${screenId}'로 시작합니다. 다른 화면에서 다시 쓰기 어려워집니다.`,
    agentFixHint: `화면 이름 대신 부품의 쓰임새로 이름을 지으세요 (예: component.buttonDanger).`,
  };
}

function checkStyle(tokens: Tokens, path: string): ValidationIssue[] {
  const raw = tokens[path].rawValue;
  if (isTokenRef(raw)) {
    const issue = checkTokenRef(tokens, raw, 'component.style', path);
    return issue ? [issue] : [];
  }
  if (!isPlainObject(raw)) {
    return [schemaError(path, `부품 '${path}'의 값이 객체가 아닙니다.`, `{ focusable, states, transition } 형태로 쓰세요.`)];
  }
  const issues = checkOwnFields(tokens, raw, path);
  const merged = mergeComponentStyle(tokens, path);
  if (!merged) return issues;
  if (merged.cyclic) {
    issues.push({
      rule: 'reference-resolution',
      severity: 'error',
      path: `${path}.extends`,
      message: `부품 '${path}'의 extends가 순환합니다: ${merged.chain.join(' → ')}.`,
      agentFixHint: `고리에 있는 부품 하나에서 extends를 지우고 모양을 직접 적으세요.`,
    });
  }
  issues.push(...checkHiddenSlots(merged.chain, raw, path));
  // A broken `extends` already explains whatever it failed to provide
  const inheritsCleanly = !merged.cyclic && !issues.some((i) => i.path === `${path}.extends`);
  if (inheritsCleanly) issues.push(...checkCompleteness(tokens, merged.chain, merged.focusable, path));
  return issues;
}

/** Runs every component style rule over the composed tokens. */
export function checkComponentRules(registry: GdtRegistry, ds: ResolvedDesignSystem): ValidationIssue[] {
  const stylePaths = Object.keys(ds.tokens).filter((p) => ds.tokens[p].type === 'component.style');
  const issues = checkTokenValues(ds.tokens);
  for (const path of stylePaths) {
    issues.push(...checkStyle(ds.tokens, path));
    for (const issue of [checkClassName(registry, path, stylePaths), checkComponentName(registry, path)]) {
      if (issue) issues.push(issue);
    }
  }
  return issues;
}
