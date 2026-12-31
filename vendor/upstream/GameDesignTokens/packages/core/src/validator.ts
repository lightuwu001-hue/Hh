/**
 * @gdt/core — Strict Guardrail Validator
 * Enforces zero hardcoded literals, perceptual contrast, 4-mode CVD dual-encoding,
 * sensory hierarchy non-inversion, ergonomics floors, blur budget, focus graph, overflow policies,
 * token tier direction & meaningful names, and screen behavior contracts.
 */

import {
  isTokenRef,
  type ColorVisionMode,
  type DualEncodedSemanticValue,
  type GameSurfaceValue,
  type GdtRegistry,
  type MotionAccessibilityValue,
  type MotionClipValue,
  type MotionLoopValue,
  type MotionPhaseValue,
  type OklchColorValue,
  type ProjectCompositionSpec,
  type ScreenNode,
  type ScreenSpec,
  type SpringPhysicsValue,
  type TraumaBudgetValue,
  type ValidationIssue,
  type ValidationReport,
} from '@gdt/schema';
import { compileOklchColor, contrastRatio, perceptualDistanceOk } from './color.js';
import { checkComponentRules } from './component-rules.js';
import { composeDesignSystem, type ResolvedDesignSystem } from './composer.js';
import { auditCustomCssMotion } from './css-motion-bridge.js';
import { isTextBearingNode } from './maturity.js';
import { checkMotionRules } from './motion-rules.js';
import { collectTokenRefs, findValueNamedSegment, isTierReferenceAllowed } from './tiers.js';

const RAW_LITERAL_PATTERN =
  /(#[0-9a-fA-F]{3,8}\b|\brgba?\s*\(|\bhsl\s*\(|\boklch\s*\(|\b\d+(\.\d+)?(px|rem|ms|s)\b)/;

const BEHAVIOR_CHECK_KEYS = ['hoverFocusSplit', 'valueCommit', 'disabledFocusable', 'focusRestore'] as const;

export function validateProject(
  registry: GdtRegistry,
  spec: ProjectCompositionSpec
): ValidationReport {
  const issues: ValidationIssue[] = [];
  let ds: ResolvedDesignSystem;

  // Rule 1 & 3: Schema & Reference Resolution
  try {
    ds = composeDesignSystem(registry, spec);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      valid: false,
      errorCount: 1,
      warningCount: 0,
      stats: {
        tokenCount: 0,
        recipeCount: Object.keys(registry.recipes).length,
        screenCount: spec.selectedScreens.length,
        checkedContrastPairs: 0,
        checkedCvdPairs: 0,
      },
      issues: [
        {
          rule: 'reference-resolution',
          severity: 'error',
          path: 'composition',
          message: msg,
          agentFixHint:
            '누락된 토큰 참조({path.to.token})를 존재하는 토큰 경로로 수정하거나 순환 참조 고리를 끊으세요.',
        },
      ],
    };
  }

  // Rule 4: Perceptual Contrast & HUD Readability Guarantee
  let checkedContrastPairs = 0;
  const contrastPairs: Array<[string, string, number]> = [
    ['color.text.primary', 'color.surface.panel', 4.5],
    ['color.text.secondary', 'color.surface.panel', 3.0],
    ['color.text.onAccent', 'color.accent.primary', 3.5],
  ];
  for (const [fgPath, bgPath, minRatio] of contrastPairs) {
    const fg = ds.compiledColors[fgPath];
    const bg = ds.compiledColors[bgPath];
    if (fg && bg) {
      checkedContrastPairs++;
      const ratio = contrastRatio(fg, bg);
      if (ratio < minRatio) {
        issues.push({
          rule: 'perceptual-contrast',
          severity: 'error',
          path: `${fgPath} vs ${bgPath}`,
          message: `명도 대비율이 ${ratio.toFixed(2)}:1로 최소 기준(${minRatio}:1) 미달입니다.`,
          agentFixHint: `OKLCH의 명도(l) 차이를 벌려 '${fgPath}'와 '${bgPath}'의 대비율을 ${minRatio}:1 이상으로 확보하세요.`,
        });
      }
    }
  }

  if (!ds.tokens['hud.readability']) {
    issues.push({
      rule: 'perceptual-contrast',
      severity: 'warning',
      path: 'hud.readability',
      message: '3D 게임 배경 위 가독성을 보장하는 hud.readability(game.hudContrast) 토큰이 없습니다.',
      agentFixHint: 'hud.readability 토큰에 backplateOpacity 및 textHaloWidthPx를 정의하세요.',
    });
  }

  // Rule 5: CVD Simulation & Dual-Encoding Contract
  let checkedCvdPairs = 0;
  const dualGroups = new Map<string, Array<{ path: string; val: DualEncodedSemanticValue }>>();
  for (const [path, entry] of Object.entries(ds.tokens)) {
    if (entry.type === 'semantic.dual') {
      const val = entry.resolvedValue as DualEncodedSemanticValue;
      if (!val.iconId || !val.badgeShape) {
        issues.push({
          rule: 'cvd-dual-encoding',
          severity: 'error',
          path,
          message: `이중 부호화 위반: '${path}'에 색상 외 식별 수단(iconId 또는 badgeShape)이 누락되었습니다.`,
          agentFixHint: `색을 보지 못해도 의미를 구분할 수 있도록 '${path}'에 고유한 iconId, pattern, badgeShape를 지정하세요.`,
        });
      }
      const groupPrefix = path.split('.').slice(0, -1).join('.');
      const list = dualGroups.get(groupPrefix) ?? [];
      list.push({ path, val });
      dualGroups.set(groupPrefix, list);
    }
  }

  const cvdModes: ColorVisionMode[] = ['protanopia', 'deuteranopia', 'tritanopia'];
  for (const [group, entries] of dualGroups.entries()) {
    for (let i = 0; i < entries.length; i++) {
      for (let j = i + 1; j < entries.length; j++) {
        const a = entries[i];
        const b = entries[j];
        if (
          typeof a.val.color === 'object' &&
          a.val.color !== null &&
          'l' in a.val.color &&
          typeof b.val.color === 'object' &&
          b.val.color !== null &&
          'l' in b.val.color
        ) {
          for (const mode of cvdModes) {
            checkedCvdPairs++;
            const ca = compileOklchColor(a.val.color as OklchColorValue, mode);
            const cb = compileOklchColor(b.val.color as OklchColorValue, mode);
            const dist = perceptualDistanceOk(ca, cb);
            const sameGlyphAndShape =
              a.val.iconId === b.val.iconId && a.val.badgeShape === b.val.badgeShape;
            if (dist < 0.045 && sameGlyphAndShape) {
              issues.push({
                rule: 'cvd-dual-encoding',
                severity: 'error',
                path: `${group} (${a.path}, ${b.path})`,
                message: `${mode} 색각 이상 시 '${a.path}'와 '${b.path}'의 색 거리(ΔE_OK=${dist.toFixed(3)})가 겹치며 아이콘/형태도 동일합니다.`,
                agentFixHint: `두 항목의 OKLCH 명도(l) 차이를 넓히거나 서로 다른 iconId / badgeShape를 부여하세요.`,
              });
            }
          }
        }
      }
    }
  }

  // Rule 6: Ergonomics Floor Check
  for (const [path, entry] of Object.entries(ds.tokens)) {
    if (entry.type === 'dimension' && path.startsWith('typography.size.')) {
      const dim = entry.resolvedValue as { value: number; unit: string };
      if (dim.unit === 'px' && dim.value < ds.ergonomics.minFontPx) {
        issues.push({
          rule: 'ergonomics-floor',
          severity: 'error',
          path,
          message: `폰트 크기(${dim.value}px)가 '${ds.ergonomics.name}' 최소 가독 기준(${ds.ergonomics.minFontPx}px)보다 작습니다.`,
          agentFixHint: `'${path}' 값을 최소 ${ds.ergonomics.minFontPx}px 이상으로 올리세요.`,
        });
      }
    }
  }

  // Rule 7: Sensory Hierarchy Non-Inversion (Audio Tiers 1..5 & Trauma Recipes 1..5)
  const bounds = registry.audioRules.tierGainBounds;
  for (let t = 1; t < 5; t++) {
    const cur = bounds[t as 1 | 2 | 3 | 4];
    const next = bounds[(t + 1) as 2 | 3 | 4 | 5];
    if (cur[1] > next[0] + 1e-6) {
      issues.push({
        rule: 'sensory-hierarchy',
        severity: 'error',
        path: `audioRules.tierGainBounds.${t}->${t + 1}`,
        message: `사운드 위계 역전/중첩: Tier ${t} 상한(${cur[1]})이 Tier ${t + 1} 하한(${next[0]})을 침범합니다.`,
        agentFixHint: `하위 티어 사운드가 상위 티어 연출을 덮지 않도록 tierGainBounds 경계를 단조 증가하게 유지하세요.`,
      });
    }
  }

  for (const [evId, ev] of Object.entries(registry.soundEvents)) {
    const [minG, maxG] = bounds[ev.tier];
    if (ev.gain < minG - 1e-6 || ev.gain > maxG + 1e-6) {
      issues.push({
        rule: 'sensory-hierarchy',
        severity: 'error',
        path: `soundEvents.${evId}`,
        message: `사운드 이벤트 '${evId}'(Tier ${ev.tier})의 음량(${ev.gain})이 허용 범위 [${minG}, ${maxG}]를 벗어났습니다.`,
        agentFixHint: `'${evId}.gain' 값을 ${minG}~${maxG} 사이로 조정하거나 이벤트의 tier를 변경하세요.`,
      });
    }
  }

  const maxTraumaByIntensity = new Map<number, number>();
  for (const [recId, rec] of Object.entries(registry.recipes)) {
    for (const trk of rec.tracks) {
      if (trk.kind === 'trauma') {
        const refPath = trk.traumaToken.slice(1, -1);
        const traumaEntry = ds.tokens[refPath]?.resolvedValue as TraumaBudgetValue | undefined;
        if (!traumaEntry) {
          issues.push({
            rule: 'reference-resolution',
            severity: 'error',
            path: `recipes.${recId}.${trk.id}`,
            message: `존재하지 않는 트라우마 토큰 '${trk.traumaToken}'을 참조합니다.`,
            agentFixHint: `유효한 juice.trauma 토큰 경로를 연결하세요.`,
          });
        } else {
          const prev = maxTraumaByIntensity.get(rec.intensity) ?? 0;
          maxTraumaByIntensity.set(rec.intensity, Math.max(prev, traumaEntry.addTrauma));
          if (rec.intensity <= 2 && (trk.hitstopDurationMs ?? 0) > 0) {
            issues.push({
              rule: 'sensory-hierarchy',
              severity: 'warning',
              path: `recipes.${recId}.${trk.id}`,
              message: `저강도(Tier ${rec.intensity}) 일상 UI 연출에 히트스톱(${trk.hitstopDurationMs}ms)이 포함되어 조작감을 해칠 수 있습니다.`,
              agentFixHint: `히트스톱은 Tier 4(Dramatic) 이상의 전투/결정적 순간에만 사용하세요.`,
            });
          }
        }
      }
    }
  }

  // Rule 8: Surface Capability & Fallback Check
  for (const [path, entry] of Object.entries(ds.tokens)) {
    if (entry.type === 'game.surface') {
      const surf = entry.resolvedValue as GameSurfaceValue;
      if (surf.glassBlurPx > 0 && !surf.fallbackFill) {
        issues.push({
          rule: 'capability-fallback',
          severity: 'error',
          path,
          message: `배경 블러(${surf.glassBlurPx}px)를 사용하는 표면 토큰 '${path}'에 저사양/엔진 폴백(fallbackFill)이 없습니다.`,
          agentFixHint: `'${path}'에 불투명도가 높은 반투명 색상 토큰을 fallbackFill로 지정하세요.`,
        });
      }
    }
  }

  // Rule 12: Token Tier Direction & Meaningful Names (ref -> sys -> comp)
  for (const [path, entry] of Object.entries(ds.tokens)) {
    const segment = findValueNamedSegment(path, entry.tier);
    if (segment) {
      issues.push({
        rule: 'token-naming',
        severity: 'warning',
        path,
        message: `토큰 '${path}'의 이름 구간 '${segment}'이 의미 대신 값을 담고 있습니다. 값이 바뀌면 이름이 거짓말이 됩니다.`,
        agentFixHint: `'${path}'를 쓰임새를 나타내는 이름(예: spacing.panelGap, sizing.card.portrait)으로 바꾸고 참조하는 곳을 함께 고치세요. 원시 팔레트 값이면 'ref.' 아래로 옮기세요.`,
      });
    }
    for (const target of collectTokenRefs(entry.rawValue)) {
      const targetEntry = ds.tokens[target];
      if (targetEntry && !isTierReferenceAllowed(entry.tier, targetEntry.tier)) {
        issues.push({
          rule: 'token-tier-direction',
          severity: 'warning',
          path,
          message: `${entry.tier} 토큰 '${path}'이 상위 계층 ${targetEntry.tier} 토큰 '${target}'을 참조합니다. 참조는 comp → sys → ref 방향으로만 흘러야 합니다.`,
          agentFixHint: `'${target}'이 가리키는 값을 sys(또는 ref) 토큰으로 내리고 '${path}'와 '${target}'이 모두 그것을 참조하게 하세요.`,
        });
      }
    }
  }

  // Rules 2, 8(blur budget), 9(focus graph), 10(localization overflow) across selected screens & compounds
  const checkNodeTree = (rootOwner: string, root: ScreenNode) => {
    const allIds = new Set<string>();
    const focusables: ScreenNode[] = [];
    let blurSurfaceCount = 0;

    const collect = (node: ScreenNode, parent?: ScreenNode) => {
      if (allIds.has(node.id)) {
        issues.push({
          rule: 'schema-integrity',
          severity: 'error',
          path: `${rootOwner}.${node.id}`,
          message: `화면 내 중복된 노드 ID '${node.id}'가 존재합니다.`,
          agentFixHint: `피드백 핀과 포커스 이동이 정확히 동작하도록 화면 내 모든 노드 ID를 고유하게 지정하세요.`,
        });
      }
      allIds.add(node.id);
      if (node.interaction?.focusable) focusables.push(node);

      // Rule 2: Zero Hardcoded Literal Enforcement
      for (const [slotName, tokenRef] of Object.entries(node.styleTokens ?? {})) {
        if (!isTokenRef(tokenRef)) {
          issues.push({
            rule: 'zero-hardcoded-literal',
            severity: 'error',
            path: `${rootOwner}.${node.id}.styleTokens.${slotName}`,
            message: `하드코딩 리터럴 금지 위반: '${String(tokenRef)}' 대신 '{token.path}' 형식의 토큰 참조만 허용됩니다.`,
            agentFixHint: `원시 값을 직접 쓰지 말고 기존 시맨틱 토큰 참조('{...}')로 바꾸거나 ProjectCompositionSpec.tokenOverrides에 토큰을 등록하세요.`,
          });
        } else {
          const targetPath = tokenRef.slice(1, -1);
          const tokenEntry = ds.tokens[targetPath];
          if (!tokenEntry) {
            issues.push({
              rule: 'reference-resolution',
              severity: 'error',
              path: `${rootOwner}.${node.id}.styleTokens.${slotName}`,
              message: `노드 '${node.id}'가 정의되지 않은 토큰 '${tokenRef}'을 참조합니다.`,
              agentFixHint: `'gdt list tokens'로 확인한 유효한 토큰 경로를 바인딩하세요.`,
            });
          } else {
            if (tokenEntry.type === 'game.surface') {
              const s = tokenEntry.resolvedValue as GameSurfaceValue;
              if (s.glassBlurPx > 0) blurSurfaceCount++;
            }
            if (tokenEntry.tier === 'ref') {
              issues.push({
                rule: 'token-tier-direction',
                severity: 'warning',
                path: `${rootOwner}.${node.id}.styleTokens.${slotName}`,
                message: `노드 '${node.id}'가 원시값(ref) 토큰 '${tokenRef}'을 직접 바인딩합니다. 테마·모드가 바뀌어도 이 자리는 따라가지 않습니다.`,
                agentFixHint: `이 쓰임새를 뜻하는 sys 역할 토큰(예: color.text.primary) 또는 comp 부품 토큰을 바인딩하세요. 없으면 ref를 참조하는 sys 토큰을 새로 만드세요.`,
              });
            }
          }
        }
      }

      for (const [propKey, propVal] of Object.entries(node.props ?? {})) {
        if (
          typeof propVal === 'string' &&
          propKey !== 'label' &&
          propKey !== 'text' &&
          propKey !== 'subtitle' &&
          RAW_LITERAL_PATTERN.test(propVal)
        ) {
          issues.push({
            rule: 'zero-hardcoded-literal',
            severity: 'error',
            path: `${rootOwner}.${node.id}.props.${propKey}`,
            message: `속성 '${propKey}'에 하드코딩된 색상/단위 리터럴('${propVal}')이 감지되었습니다.`,
            agentFixHint: `시각/시간 수치는 styleTokens에 토큰 참조('{...}')로 바인딩하세요.`,
          });
        }
      }

      // Rule 10: Localization Overflow Policy Check (prevent text breakage up front, never patch afterwards)
      if (isTextBearingNode(node)) {
        if (!node.overflowPolicy) {
          issues.push({
            rule: 'localization-overflow',
            severity: 'error',
            path: `${rootOwner}.${node.id}`,
            message: `텍스트 표시 노드 '${node.id}'(${node.kind})에 overflowPolicy가 없습니다. 긴 번역·최대값에서 글자가 상자를 뚫거나 잘립니다.`,
            agentFixHint: `디자인 의도에 맞게 overflowPolicy('wrap' | 'ellipsis' | 'marquee' | 'autoShrink')를 지정하세요. 여러 줄 글은 'wrap', 목업에 원래 말줄임이 있는 곳만 'ellipsis'.`,
          });
        }
        if (
          node.overflowPolicy === 'wrap' &&
          node.layout?.sizeRule?.mode === 'fixed' &&
          parent?.layout?.direction === 'vertical'
        ) {
          issues.push({
            rule: 'localization-overflow',
            severity: 'warning',
            path: `${rootOwner}.${node.id}.layout.sizeRule`,
            message: `줄바꿈('wrap') 텍스트 노드 '${node.id}'의 높이가 고정('fixed')되어 있어 줄이 늘면 글자가 상자를 뚫습니다.`,
            agentFixHint: `글자를 담는 상자는 고정 높이 대신 'auto'(내용만큼)로 두고, 목록이라면 부모를 ScrollView로 감싸세요.`,
          });
        }
      }

      node.children?.forEach((child) => collect(child, node));
    };

    collect(root);

    if (blurSurfaceCount > 2) {
      issues.push({
        rule: 'capability-fallback',
        severity: 'warning',
        path: rootOwner,
        message: `한 화면에 배경 블러 표면이 ${blurSurfaceCount}회 사용되었습니다. 과도한 중첩 블러는 프레임 드랍을 유발합니다.`,
        agentFixHint: `최상위 컨테이너에만 블러 표면을 쓰고 하위 카드는 일반 반투명 표면(surface.card) 토큰을 사용하세요.`,
      });
    }

    // Rule 9: Focus Navigation Graph Integrity
    for (const fNode of focusables) {
      const nav = fNode.interaction?.nav;
      if (nav) {
        for (const [dir, targetId] of Object.entries(nav)) {
          if (targetId && !allIds.has(targetId)) {
            issues.push({
              rule: 'focus-reachability',
              severity: 'error',
              path: `${rootOwner}.${fNode.id}.interaction.nav.${dir}`,
              message: `패드 포커스 이동 대상 '${targetId}' 노드가 화면에 존재하지 않습니다.`,
              agentFixHint: `존재하는 포커스 가능 노드의 ID로 수정하거나 자동 공간 내비게이션에 맡기도록 속성을 제거하세요.`,
            });
          }
        }
      }
    }
    return { allIds, focusables };
  };

  // Rule 13: Behavior Contract — what the mockup does that its markup does not say
  const checkBehaviorContract = (scrId: string, scr: ScreenSpec, allIds: Set<string>, focusables: ScreenNode[]) => {
    const owner = `screens.${scrId}`;
    const freeForm = Boolean(scr.customHtml?.trim() || scr.customJs?.trim());
    const contract = scr.behavior;
    if (!contract) {
      issues.push({
        rule: 'behavior-contract',
        severity: 'warning',
        path: `${owner}.behavior`,
        message: freeForm
          ? `자유 목업(customHtml/customJs) 화면 '${scrId}'에 행동 계약이 없습니다. 포커스·확정·복귀 동작이 스크립트와 브라우저 안에만 있어 구현 가이드에서 빠집니다.`
          : `화면 '${scrId}'에 행동 계약(behavior)이 없습니다. 구현 가이드에 "행동 정보 없음"으로 표시됩니다.`,
        agentFixHint: `behavior.checks(hoverFocusSplit·valueCommit·disabledFocusable·focusRestore)와 behavior.rules(입력 → 조건 → 결과 → 소리·알림 → 포커스)를 작성하세요. 목업 스크립트의 핸들러·가드·취소·복귀 분기를 그대로 옮겨 적습니다.`,
      });
      return;
    }

    for (const key of BEHAVIOR_CHECK_KEYS) {
      if (contract.checks?.[key] === undefined) {
        issues.push({
          rule: 'behavior-contract',
          severity: 'warning',
          path: `${owner}.behavior.checks.${key}`,
          message: `행동 계약의 필수 확인 항목 '${key}'가 비어 있습니다.`,
          agentFixHint: `목업에서 실제 동작을 확인해 '${key}' 값을 채우세요. 해당 컨트롤이 없으면 'notApplicable'을 쓰세요(hoverFocusSplit·focusRestore 제외).`,
        });
      }
    }
    if (!contract.rules || contract.rules.length === 0) {
      issues.push({
        rule: 'behavior-contract',
        severity: 'warning',
        path: `${owner}.behavior.rules`,
        message: `화면 '${scrId}'의 행동표(behavior.rules)가 비어 있습니다.`,
        agentFixHint: `확정·취소·방향 입력과 조건 분기(잠김·부족·실패)마다 한 줄씩 적으세요.`,
      });
    }

    for (const rule of contract.rules ?? []) {
      const sound = rule.feedback?.soundEventId;
      if (sound && !registry.soundEvents[sound]) {
        issues.push({
          rule: 'reference-resolution',
          severity: 'error',
          path: `${owner}.behavior.rules.${rule.id}.feedback.soundEventId`,
          message: `행동 '${rule.id}'가 존재하지 않는 사운드 이벤트 '${sound}'를 가리킵니다.`,
          agentFixHint: `'gdt list sounds'로 확인한 사운드 이벤트 ID를 쓰세요.`,
        });
      }
      const recipe = rule.feedback?.recipeId;
      if (recipe && !registry.recipes[recipe]) {
        issues.push({
          rule: 'reference-resolution',
          severity: 'error',
          path: `${owner}.behavior.rules.${rule.id}.feedback.recipeId`,
          message: `행동 '${rule.id}'가 존재하지 않는 레시피 '${recipe}'를 가리킵니다.`,
          agentFixHint: `'gdt list recipes'로 확인한 레시피 ID를 쓰세요.`,
        });
      }
    }
    for (const control of contract.controls ?? []) {
      const tokenRef = control.holdDurationToken;
      if (tokenRef !== undefined && (!isTokenRef(tokenRef) || !ds.tokens[tokenRef.slice(1, -1)])) {
        issues.push({
          rule: 'reference-resolution',
          severity: 'error',
          path: `${owner}.behavior.controls.${control.target}.holdDurationToken`,
          message: `컨트롤 '${control.target}'의 holdDurationToken '${String(tokenRef)}'이 유효한 토큰 참조가 아닙니다.`,
          agentFixHint: `'{motion.duration.deliberate}'처럼 존재하는 duration 토큰을 참조하세요.`,
        });
      }
    }

    // Node-tree screens: targets must exist, and every focusable node should appear in the contract
    if (!freeForm) {
      const mentioned = new Set<string>([
        ...(contract.rules ?? []).map((r) => r.target),
        ...(contract.controls ?? []).map((c) => c.target),
      ]);
      if (contract.initialFocus) mentioned.add(contract.initialFocus);
      for (const target of mentioned) {
        if (!allIds.has(target)) {
          issues.push({
            rule: 'behavior-contract',
            severity: 'warning',
            path: `${owner}.behavior`,
            message: `행동 계약이 화면에 없는 노드 '${target}'를 대상으로 합니다.`,
            agentFixHint: `대상을 화면의 실제 노드 ID로 바꾸세요.`,
          });
        }
      }
      const uncovered = focusables.filter((f) => !mentioned.has(f.id)).map((f) => f.id);
      if (uncovered.length > 0) {
        issues.push({
          rule: 'behavior-contract',
          severity: 'warning',
          path: `${owner}.behavior.rules`,
          message: `포커스를 받는 노드 ${uncovered.map((id) => `'${id}'`).join(', ')}의 동작이 행동 계약에 없습니다.`,
          agentFixHint: `각 노드의 확정·취소·방향 입력 결과를 behavior.rules에 한 줄 이상 적으세요.`,
        });
      }
    }
  };

  for (const [compId, comp] of Object.entries(registry.compounds)) {
    checkNodeTree(`compounds.${compId}`, comp.root);
  }
  for (const scrId of spec.selectedScreens) {
    const scr = registry.screens[scrId];
    if (scr) {
      const { allIds, focusables } = checkNodeTree(`screens.${scrId}`, scr.root);
      checkBehaviorContract(scrId, scr, allIds, focusables);
      if (scr.customCss && scr.customCss.trim().length > 0) {
        const cssAudit = auditCustomCssMotion(scr.customCss, ds, `screens.${scrId}.customCss`);
        issues.push(...cssAudit.issues);
      }
    }
  }

  // Rule 11: Motion Safety & UX Governance (XAG 117/118, Spatial/Effects, Stagger Budget, Asymmetry)
  const motionAudit = auditMotionSafety(ds);
  issues.push(...motionAudit.issues);

  // Rule 13: Track-authored clips & recipe motion references
  issues.push(...checkMotionRules(registry, ds));

  // Rule 14: Component styles
  issues.push(...checkComponentRules(registry, ds));

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;

  return {
    valid: errorCount === 0,
    errorCount,
    warningCount,
    stats: {
      tokenCount: Object.keys(ds.tokens).length,
      recipeCount: Object.keys(registry.recipes).length,
      screenCount: spec.selectedScreens.length,
      checkedContrastPairs,
      checkedCvdPairs,
    },
    issues,
  };
}

export interface MotionSafetyCheckItem {
  id:
    | 'flash-cap'
    | 'effects-zero-overshoot'
    | 'stagger-budget'
    | 'asymmetric-exit'
    | 'loop-reduced-fallback'
    | 'productive-latency';
  label: string;
  standard: string;
  status: 'pass' | 'warning' | 'error';
  detail: string;
  targetPath: string;
}

export interface MotionSafetyAuditReport {
  passed: boolean;
  errorCount: number;
  warningCount: number;
  checks: MotionSafetyCheckItem[];
  issues: ValidationIssue[];
}

const VALID_REDUCED_FALLBACKS = new Set(['static', 'opacityOnly', 'borderOnly']);

/**
 * Engine-agnostic mathematical audit of UX motion safety & ergonomics rules:
 *  - XAG 118 / WCAG 2.3.1: Flash frequency <= maxFlashHz (3.0 Hz)
 *  - Spatial vs Effects: Effects springs strictly critically damped (>= 1.0, zero overshoot)
 *  - Stagger Budget: Entrance total stagger <= maxTotalStaggerMs (500ms) & zero exit stagger
 *  - In/Out Asymmetry: Exit duration <= matching Entrance duration
 *  - XAG 117: Autonomous loops declare explicit reducedMotionFallback
 *  - Frequency Restraint: Productive springs stay within maxProductiveDurationMs
 */
export function auditMotionSafety(ds: ResolvedDesignSystem): MotionSafetyAuditReport {
  const issues: ValidationIssue[] = [];
  const policy = (ds.tokens['motion.accessibility.policy']?.resolvedValue as
    | MotionAccessibilityValue
    | undefined) ?? {
    defaultTier: 'full',
    reducedMotionScale: 0.12,
    reducedCrossfadeMs: 150,
    pauseAutonomousLoops: true,
    maxFlashHz: 3.0,
    maxTotalStaggerMs: 500,
    maxProductiveDurationMs: 260,
  };

  // 1. Photosensitivity Flash Cap (XAG 118 / WCAG <= 3Hz)
  let maxObservedHz = 0;
  let flashWorstPath = 'motion.loop.attention';
  let flashStatus: 'pass' | 'warning' | 'error' = 'pass';
  for (const [path, entry] of Object.entries(ds.tokens)) {
    if (entry.type === 'motion.loop') {
      const lp = entry.resolvedValue as MotionLoopValue;
      const cycleMs = Math.max(1, lp.periodMs + Math.max(0, lp.restIntervalMs));
      const hz = 1000 / cycleMs;
      if (hz > maxObservedHz) {
        maxObservedHz = hz;
        flashWorstPath = path;
      }
      if (hz > policy.maxFlashHz + 1e-6) {
        const isPulseOrStepped = lp.waveform === 'pulse' || lp.waveform === 'stepped';
        const sev: 'error' | 'warning' = isPulseOrStepped ? 'error' : 'warning';
        if (sev === 'error') flashStatus = 'error';
        else if (flashStatus === 'pass') flashStatus = 'warning';
        issues.push({
          rule: 'motion-safety',
          severity: sev,
          path,
          message: `자율 루프 '${path}'의 반복 주파수(${hz.toFixed(2)}Hz)가 광과민성 안전 상한(${policy.maxFlashHz.toFixed(1)}Hz)을 초과합니다.`,
          agentFixHint: `periodMs 또는 restIntervalMs를 늘려 전체 주기가 ${Math.ceil(1000 / policy.maxFlashHz)}ms 이상(${policy.maxFlashHz}Hz 이하)이 되도록 조정하세요.`,
        });
      }
    } else if (entry.type === 'motion.clip') {
      const cl = entry.resolvedValue as MotionClipValue;
      if (cl.iterations === 0) {
        const cycleMs = Math.max(1, cl.durationMs + Math.max(0, cl.restIntervalMs ?? 0));
        const hz = 1000 / cycleMs;
        if (hz > maxObservedHz) {
          maxObservedHz = hz;
          flashWorstPath = path;
        }
        if (hz > policy.maxFlashHz + 1e-6) {
          flashStatus = 'error';
          issues.push({
            rule: 'motion-safety',
            severity: 'error',
            path,
            message: `루프 클립 '${path}'의 반복 주파수(${hz.toFixed(2)}Hz)가 광과민성 안전 상한(${policy.maxFlashHz.toFixed(1)}Hz)을 초과합니다.`,
            agentFixHint: `durationMs 또는 restIntervalMs를 늘려 전체 주기가 ${Math.ceil(1000 / policy.maxFlashHz)}ms 이상이 되도록 조정하세요.`,
          });
        }
      }
    }
  }

  // 2. Effects Domain Zero-Overshoot Check
  let effectsStatus: 'pass' | 'warning' | 'error' = 'pass';
  let effectsBadPath = 'motion.spring.effectsDefault';
  let effectsCount = 0;
  for (const [path, entry] of Object.entries(ds.tokens)) {
    if (entry.type === 'motion.spring') {
      const sp = entry.resolvedValue as SpringPhysicsValue;
      const isEffects = sp.domain === 'effects' || path.includes('effects');
      if (!isEffects) continue;
      effectsCount++;
      if (sp.dampingRatio < 0.99) {
        effectsStatus = 'error';
        effectsBadPath = path;
        issues.push({
          rule: 'motion-safety',
          severity: 'error',
          path,
          message: `Effects 전용 스프링 '${path}'의 감쇠비(ζ=${sp.dampingRatio.toFixed(2)})가 1.0 미만이어서 투명도·색상 오버슈트가 발생합니다.`,
          agentFixHint: `Effects 스프링은 반드시 dampingRatio >= 1.0 (bounce = 0)으로 임계감쇠를 유지하세요.`,
        });
      }
    } else if (entry.type === 'motion.clip') {
      const cl = entry.resolvedValue as MotionClipValue;
      if (cl.domain === 'effects') {
        effectsCount++;
        const hasSpatialMove = (cl.keyframes ?? []).some(
          (k) =>
            (typeof k.translateX === 'number' && Math.abs(k.translateX) > 0.01) ||
            (typeof k.translateY === 'number' && Math.abs(k.translateY) > 0.01) ||
            (typeof k.scaleX === 'number' && Math.abs(k.scaleX - 1) > 0.01) ||
            (typeof k.scaleY === 'number' && Math.abs(k.scaleY - 1) > 0.01)
        );
        if (hasSpatialMove) {
          effectsStatus = 'error';
          effectsBadPath = path;
          issues.push({
            rule: 'motion-safety',
            severity: 'error',
            path,
            message: `Effects 도메인 클립 '${path}'에 공간 변위/스케일 키프레임이 포함되어 도메인 분리가 위반되었습니다.`,
            agentFixHint: `공간 변위가 필요하면 domain을 'spatial'로 변경하고, Effects 클립은 opacity·brightness·glow·sheenProgress만 사용하세요.`,
          });
        }
      }
    }
  }

  // 3. Stagger Budget Cap & Exit Zero-Stagger Check
  let staggerStatus: 'pass' | 'warning' | 'error' = 'pass';
  let staggerWorstPath = 'motion.in.item';
  let maxBudgetObserved = 0;
  for (const [path, entry] of Object.entries(ds.tokens)) {
    if (entry.type !== 'motion.phase') continue;
    const ph = entry.resolvedValue as MotionPhaseValue;
    if (path.startsWith('motion.in.') && ph.staggerMs > 0) {
      const cap = ph.maxTotalStaggerMs ?? ph.staggerMs * 10;
      if (cap > maxBudgetObserved) maxBudgetObserved = cap;
      if (cap > policy.maxTotalStaggerMs) {
        staggerStatus = 'warning';
        staggerWorstPath = path;
        issues.push({
          rule: 'motion-safety',
          severity: 'warning',
          path,
          message: `순차 등장 '${path}'의 총 스태거 상한(${cap}ms)이 권장 예산(${policy.maxTotalStaggerMs}ms)을 초과합니다.`,
          agentFixHint: `maxTotalStaggerMs를 ${policy.maxTotalStaggerMs}ms 이하로 제한해 긴 목록에서도 읽기 속도를 늦추지 않도록 하세요.`,
        });
      }
    }
    if (path.startsWith('motion.out.') && (ph.staggerMs > 0 || ph.applyStaggerOnExit)) {
      staggerStatus = 'warning';
      staggerWorstPath = path;
      issues.push({
        rule: 'motion-safety',
        severity: 'warning',
        path,
        message: `퇴장 전환 '${path}'에 스태거 지연(${ph.staggerMs}ms)이 설정되어 화면 정리가 불필요하게 늘어집니다.`,
        agentFixHint: `퇴장(Out) 전환은 staggerMs를 0으로 두고 동시 퇴장시키는 것이 조작 반응성에 유리합니다.`,
      });
    }
  }

  // 4. In vs Out Asymmetry Check
  let asymStatus: 'pass' | 'warning' | 'error' = 'pass';
  let asymBadPath = 'motion.out.panel';
  for (const key of ['panel', 'modal', 'item']) {
    const inPh = ds.tokens[`motion.in.${key}`]?.resolvedValue as MotionPhaseValue | undefined;
    const outPh = ds.tokens[`motion.out.${key}`]?.resolvedValue as MotionPhaseValue | undefined;
    if (inPh && outPh && outPh.durationMs > inPh.durationMs) {
      asymStatus = 'warning';
      asymBadPath = `motion.out.${key}`;
      issues.push({
        rule: 'motion-safety',
        severity: 'warning',
        path: asymBadPath,
        message: `퇴장 시간(${outPh.durationMs}ms)이 진입 시간(${inPh.durationMs}ms)보다 길어 닫힘 반응이 둔하게 느껴집니다.`,
        agentFixHint: `motion.out.${key}.durationMs를 motion.in.${key}.durationMs(${inPh.durationMs}ms) 이하로 유지하세요.`,
      });
    }
  }

  // 5. Autonomous Loop Reduced Motion Fallback Check (XAG 117)
  let loopFallbackStatus: 'pass' | 'warning' | 'error' = 'pass';
  let loopFallbackBadPath = 'motion.loop.ambient';
  let loopCount = 0;
  for (const [path, entry] of Object.entries(ds.tokens)) {
    if (entry.type !== 'motion.loop') continue;
    loopCount++;
    const lp = entry.resolvedValue as MotionLoopValue;
    if (!VALID_REDUCED_FALLBACKS.has(lp.reducedMotionFallback)) {
      loopFallbackStatus = 'error';
      loopFallbackBadPath = path;
      issues.push({
        rule: 'motion-safety',
        severity: 'error',
        path,
        message: `자율 루프 '${path}'에 모션 축소 대체 전략(reducedMotionFallback)이 유효하지 않습니다.`,
        agentFixHint: `'static' | 'opacityOnly' | 'borderOnly' 중 하나를 명시해 모션 축소 환경(XAG 117)을 보장하세요.`,
      });
    }
  }

  // 6. High-Frequency Productive Latency Guard
  let prodStatus: 'pass' | 'warning' | 'error' = 'pass';
  let prodBadPath = 'motion.spring.productive';
  let maxProdMs = 0;
  for (const [path, entry] of Object.entries(ds.tokens)) {
    if (entry.type !== 'motion.spring') continue;
    const sp = entry.resolvedValue as SpringPhysicsValue;
    if (sp.scheme !== 'productive') continue;
    if (sp.responseMs > maxProdMs) maxProdMs = sp.responseMs;
    if (sp.responseMs > policy.maxProductiveDurationMs) {
      prodStatus = 'warning';
      prodBadPath = path;
      issues.push({
        rule: 'motion-safety',
        severity: 'warning',
        path,
        message: `고빈도 Productive 스프링 '${path}'의 응답 시간(${sp.responseMs}ms)이 권장 상한(${policy.maxProductiveDurationMs}ms)을 초과합니다.`,
        agentFixHint: `반복 조작 피로를 막기 위해 Productive 스프링은 ${policy.maxProductiveDurationMs}ms 이하로 유지하세요.`,
      });
    }
  }

  const checks: MotionSafetyCheckItem[] = [
    {
      id: 'flash-cap',
      label: '광과민성 점멸 상한',
      standard: `XAG 118 · ≤${policy.maxFlashHz.toFixed(1)}Hz`,
      status: flashStatus,
      detail: `최대 루프 주파수 ${maxObservedHz.toFixed(2)}Hz`,
      targetPath: flashWorstPath,
    },
    {
      id: 'effects-zero-overshoot',
      label: 'Effects 무오버슈트',
      standard: 'Spatial/Effects · ζ≥1.0',
      status: effectsStatus,
      detail: effectsStatus === 'pass' ? `${effectsCount}개 임계감쇠 유지` : `${effectsBadPath} 감쇠비 미달`,
      targetPath: effectsBadPath,
    },
    {
      id: 'stagger-budget',
      label: 'Stagger 예산·퇴장 규칙',
      standard: `예산 ≤${policy.maxTotalStaggerMs}ms · Out 0ms`,
      status: staggerStatus,
      detail: staggerStatus === 'pass' ? `최대 총합 ${maxBudgetObserved}ms` : `${staggerWorstPath} 조정 필요`,
      targetPath: staggerWorstPath,
    },
    {
      id: 'asymmetric-exit',
      label: 'In / Out 비대칭 타이밍',
      standard: 'Out ≤ In',
      status: asymStatus,
      detail: asymStatus === 'pass' ? '모든 퇴장이 진입 이하' : `${asymBadPath} 퇴장 지연`,
      targetPath: asymBadPath,
    },
    {
      id: 'loop-reduced-fallback',
      label: '자율 루프 접근성 대체',
      standard: 'XAG 117 · Fallback',
      status: loopFallbackStatus,
      detail: loopFallbackStatus === 'pass' ? `${loopCount}개 루프 대체 지정됨` : `${loopFallbackBadPath} 누락`,
      targetPath: loopFallbackBadPath,
    },
    {
      id: 'productive-latency',
      label: '고빈도 조작 응답 상한',
      standard: `Productive ≤${policy.maxProductiveDurationMs}ms`,
      status: prodStatus,
      detail: `최대 ${maxProdMs}ms`,
      targetPath: prodBadPath,
    },
  ];

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;

  return {
    passed: errorCount === 0 && warningCount === 0,
    errorCount,
    warningCount,
    checks,
    issues,
  };
}
