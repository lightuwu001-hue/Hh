/**
 * @gdt/core — CSS-to-Token Motion Bridge (Audit & Promotion Pipeline)
 * Detects fine-grained CSS animations (`@keyframes`, `animation:`, `transition:`) that bypass
 * Design Tokens, flags non-portable web-only CSS animation properties, and promotes raw CSS
 * micro-animations into engine-agnostic `motion.clip.*` tokens + `--gdt-*` variable bindings.
 */

import type {
  MotionAccessibilityValue,
  MotionClipKeyframe,
  MotionClipValue,
  TokenNode,
  ValidationIssue,
} from '@gdt/schema';
import type { ResolvedDesignSystem } from './composer.js';

export interface CssTransitionFinding {
  rawMatch: string;
  durationMs: number;
  suggestedVar: string;
}

export interface CssKeyframeFinding {
  name: string;
  tokenPath: string;
  clip: MotionClipValue;
  webOnlyProps: string[];
  estimatedHz: number;
  fullBlock: string;
}

export interface CustomCssMotionAudit {
  hardcodedTransitions: CssTransitionFinding[];
  hardcodedAnimations: Array<{ rawMatch: string; durationMs: number; suggestedVar: string }>;
  unregisteredKeyframes: CssKeyframeFinding[];
  webOnlyWarnings: Array<{ keyframeName: string; properties: string[] }>;
  issues: ValidationIssue[];
}

export interface PromoteCssMotionResult {
  promotedTokens: Record<string, TokenNode<'motion.clip'>>;
  rewrittenCss: string;
  promotedKeyframeNames: string[];
  replacedTransitionCount: number;
  replacedAnimationCount: number;
  warnings: string[];
}

const PORTABLE_ANIM_PROPS = new Set([
  'transform',
  'opacity',
  'filter',
  'box-shadow',
  'background-position',
  'translate',
  'scale',
  'rotate',
]);

const WEB_ONLY_ANIM_PROPS = new Set([
  'clip-path',
  'backdrop-filter',
  '-webkit-backdrop-filter',
  'border-radius',
  'background-size',
  'mask-position',
  'letter-spacing',
  'text-shadow',
  'outline-offset',
  'stroke-dashoffset',
]);

function parseTimeMs(raw: string): number {
  const m = raw.trim().match(/^(-?\d*\.?\d+)(ms|s)$/i);
  if (!m) return 0;
  const n = Number(m[1]);
  if (!Number.isFinite(n)) return 0;
  return m[2]!.toLowerCase() === 's' ? Math.round(n * 1000) : Math.round(n);
}

function toCamelClipId(name: string): string {
  const cleaned = name
    .replace(/^(gdt-clip-|gdt-|kf-)/i, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const parts = cleaned.split(/[-_]+/).filter(Boolean);
  if (parts.length === 0) return 'customClip';
  return (
    parts[0]!.charAt(0).toLowerCase() +
    parts[0]!.slice(1) +
    parts
      .slice(1)
      .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
      .join('')
  );
}

function toClipSlug(camelId: string): string {
  return camelId
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
}

function suggestDurationVar(ms: number, ds: ResolvedDesignSystem): string {
  const candidates: Array<{ cssVar: string; ms: number }> = [
    {
      cssVar: 'var(--gdt-duration-instant)',
      ms: (ds.tokens['motion.duration.instant']?.resolvedValue as { value?: number } | undefined)?.value ?? 80,
    },
    {
      cssVar: 'var(--gdt-duration-fast)',
      ms: (ds.tokens['motion.duration.fast']?.resolvedValue as { value?: number } | undefined)?.value ?? 150,
    },
    {
      cssVar: 'var(--gdt-duration-normal)',
      ms: (ds.tokens['motion.duration.normal']?.resolvedValue as { value?: number } | undefined)?.value ?? 260,
    },
    {
      cssVar: 'var(--gdt-duration-deliberate)',
      ms: (ds.tokens['motion.duration.deliberate']?.resolvedValue as { value?: number } | undefined)?.value ?? 420,
    },
    {
      cssVar: 'var(--gdt-duration-dramatic)',
      ms: (ds.tokens['motion.duration.dramatic']?.resolvedValue as { value?: number } | undefined)?.value ?? 760,
    },
  ];
  let best = candidates[1]!;
  let bestDiff = Math.abs(ms - best.ms);
  for (const c of candidates) {
    const diff = Math.abs(ms - c.ms);
    if (diff < bestDiff) {
      best = c;
      bestDiff = diff;
    }
  }
  return best.cssVar;
}

function parseKeyframeStop(stopHeader: string): number[] {
  return stopHeader
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .map((s) => {
      if (s === 'from') return 0;
      if (s === 'to') return 1;
      const pct = s.match(/^(\d*\.?\d+)%$/);
      if (pct) return Math.max(0, Math.min(1, Number(pct[1]) / 100));
      return NaN;
    })
    .filter((v) => Number.isFinite(v));
}

function parseKeyframeBody(body: string): {
  kf: Omit<MotionClipKeyframe, 'at'>;
  webOnly: string[];
} {
  const kf: Omit<MotionClipKeyframe, 'at'> = {};
  const webOnly = new Set<string>();
  const decls = body.split(';');

  for (const rawDecl of decls) {
    const idx = rawDecl.indexOf(':');
    if (idx <= 0) continue;
    const prop = rawDecl.slice(0, idx).trim().toLowerCase();
    const val = rawDecl.slice(idx + 1).trim();
    if (!prop || !val) continue;

    if (prop === 'transform') {
      const tx = val.match(/translateX\(\s*(-?\d*\.?\d+)px/i);
      const ty = val.match(/translateY\(\s*(-?\d*\.?\d+)px/i);
      const t2 = val.match(/translate(?:3d)?\(\s*(-?\d*\.?\d+)px\s*,\s*(-?\d*\.?\d+)px/i);
      if (t2) {
        kf.translateX = Number(t2[1]);
        kf.translateY = Number(t2[2]);
      }
      if (tx) kf.translateX = Number(tx[1]);
      if (ty) kf.translateY = Number(ty[1]);

      const sc = val.match(/scale\(\s*(-?\d*\.?\d+)(?:\s*,\s*(-?\d*\.?\d+))?\s*\)/i);
      const scX = val.match(/scaleX\(\s*(-?\d*\.?\d+)\s*\)/i);
      const scY = val.match(/scaleY\(\s*(-?\d*\.?\d+)\s*\)/i);
      if (sc) {
        kf.scaleX = Number(sc[1]);
        kf.scaleY = Number(sc[2] ?? sc[1]);
      }
      if (scX) kf.scaleX = Number(scX[1]);
      if (scY) kf.scaleY = Number(scY[1]);

      const rot = val.match(/rotate\(\s*(-?\d*\.?\d+)deg\s*\)/i);
      if (rot) kf.rotateDeg = Number(rot[1]);
    } else if (prop === 'opacity') {
      const n = Number(val);
      if (Number.isFinite(n)) kf.opacity = Math.max(0, Math.min(1, n));
    } else if (prop === 'filter') {
      const br = val.match(/brightness\(\s*(\d*\.?\d+)\s*\)/i);
      if (br) kf.brightness = Number(br[1]);
      if (/(hue-rotate|blur|saturate|invert|sepia|drop-shadow)\(/i.test(val)) {
        webOnly.add('filter:' + val.slice(0, 28));
      }
    } else if (prop === 'box-shadow') {
      const blurMatch = val.match(/0\s+0\s+(\d*\.?\d+)px/);
      if (blurMatch) {
        const px = Number(blurMatch[1]);
        kf.glow = Number(Math.max(0, Math.min(1, px / 24)).toFixed(2));
      } else if (val === 'none') {
        kf.glow = 0;
      }
    } else if (prop === 'background-position') {
      const pct = val.match(/(-?\d*\.?\d+)%/);
      if (pct) {
        kf.sheenProgress = Number((Number(pct[1]) / 100).toFixed(2));
      }
    } else if (WEB_ONLY_ANIM_PROPS.has(prop) || !PORTABLE_ANIM_PROPS.has(prop)) {
      if (!prop.startsWith('--gdt-')) {
        webOnly.add(prop);
      }
    }
  }

  return { kf, webOnly: [...webOnly] };
}

function extractKeyframesBlocks(css: string): Array<{ name: string; body: string; fullBlock: string }> {
  const results: Array<{ name: string; body: string; fullBlock: string }> = [];
  const headerRe = /@(?:-webkit-)?keyframes\s+([a-zA-Z0-9_-]+)\s*\{/g;
  let match: RegExpExecArray | null;
  while ((match = headerRe.exec(css)) !== null) {
    const name = match[1]!;
    const startIdx = match.index;
    let cursor = headerRe.lastIndex;
    let depth = 1;
    while (cursor < css.length && depth > 0) {
      const ch = css[cursor];
      if (ch === '{') depth++;
      else if (ch === '}') depth--;
      cursor++;
    }
    if (depth === 0) {
      const body = css.slice(headerRe.lastIndex, cursor - 1);
      const fullBlock = css.slice(startIdx, cursor);
      results.push({ name, body, fullBlock });
      headerRe.lastIndex = cursor;
    }
  }
  return results;
}

function findAnimationUsageMeta(
  css: string,
  kfName: string
): { durationMs: number; isInfinite: boolean } {
  const escaped = kfName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const usageRe = new RegExp(`animation\\s*:[^;{}]*\\b${escaped}\\b[^;{}]*`, 'i');
  const m = css.match(usageRe);
  if (!m) return { durationMs: 360, isInfinite: false };
  const decl = m[0];
  const timeMatch = decl.match(/\b(\d*\.?\d+(?:ms|s))\b/i);
  const durationMs = timeMatch ? Math.max(60, parseTimeMs(timeMatch[1]!)) : 360;
  const isInfinite = /\binfinite\b/i.test(decl);
  return { durationMs, isInfinite };
}

/**
 * Audits raw CSS for fine-grained animations (`@keyframes`, `animation:`, `transition:`)
 * that bypass Design Tokens or rely on non-portable Web-only properties.
 */
export function auditCustomCssMotion(
  css: string,
  ds: ResolvedDesignSystem,
  ownerPath = 'screen.customCss'
): CustomCssMotionAudit {
  const source = String(css || '');
  const hardcodedTransitions: CssTransitionFinding[] = [];
  const hardcodedAnimations: Array<{ rawMatch: string; durationMs: number; suggestedVar: string }> = [];
  const unregisteredKeyframes: CssKeyframeFinding[] = [];
  const webOnlyWarnings: Array<{ keyframeName: string; properties: string[] }> = [];
  const issues: ValidationIssue[] = [];

  if (!source.trim()) {
    return {
      hardcodedTransitions,
      hardcodedAnimations,
      unregisteredKeyframes,
      webOnlyWarnings,
      issues,
    };
  }

  const policy = (ds.tokens['motion.accessibility.policy']?.resolvedValue as
    | MotionAccessibilityValue
    | undefined) ?? {
    maxFlashHz: 3.0,
  };

  // Strip comments so we don't flag commented examples
  const cleanCss = source.replace(/\/\*[\s\S]*?\*\//g, '');

  // 1. Scan hardcoded transition declarations lacking var(--gdt-...)
  const transRe = /\btransition(?:-duration)?\s*:\s*([^;{}]+);/gi;
  let tm: RegExpExecArray | null;
  while ((tm = transRe.exec(cleanCss)) !== null) {
    const val = tm[1]!.trim();
    if (/^\s*none\s*$/i.test(val) || val.includes('var(--gdt-')) continue;
    const timeMatch = val.match(/\b(\d*\.?\d+(?:ms|s))\b/i);
    if (!timeMatch) continue;
    const ms = parseTimeMs(timeMatch[1]!);
    if (ms <= 0) continue;
    hardcodedTransitions.push({
      rawMatch: tm[0],
      durationMs: ms,
      suggestedVar: suggestDurationVar(ms, ds),
    });
  }

  // 2. Scan hardcoded animation declarations lacking var(--gdt-...)
  const animRe = /\banimation(?:-duration)?\s*:\s*([^;{}]+);/gi;
  let am: RegExpExecArray | null;
  while ((am = animRe.exec(cleanCss)) !== null) {
    const val = am[1]!.trim();
    if (/^\s*none\s*$/i.test(val) || val.includes('var(--gdt-')) continue;
    const timeMatch = val.match(/\b(\d*\.?\d+(?:ms|s))\b/i);
    if (!timeMatch) continue;
    const ms = parseTimeMs(timeMatch[1]!);
    if (ms <= 0) continue;
    hardcodedAnimations.push({
      rawMatch: am[0],
      durationMs: ms,
      suggestedVar: suggestDurationVar(ms, ds),
    });
  }

  // 3. Scan unregistered @keyframes blocks
  const kfBlocks = extractKeyframesBlocks(cleanCss);
  for (const blk of kfBlocks) {
    if (/^gdt-(?:clip|in|out|loop)-/i.test(blk.name)) continue; // Already token-compiled
    const usage = findAnimationUsageMeta(cleanCss, blk.name);
    const stopRe = /([^{}]+)\{([^{}]*)\}/g;
    const keyframeMap = new Map<number, MotionClipKeyframe>();
    const webOnlyProps = new Set<string>();
    let sm: RegExpExecArray | null;
    while ((sm = stopRe.exec(blk.body)) !== null) {
      const stops = parseKeyframeStop(sm[1]!);
      const parsed = parseKeyframeBody(sm[2]!);
      parsed.webOnly.forEach((p) => webOnlyProps.add(p));
      for (const at of stops) {
        const prev = keyframeMap.get(at) ?? { at: Number(at.toFixed(3)) };
        keyframeMap.set(at, { ...prev, ...parsed.kf, at: Number(at.toFixed(3)) });
      }
    }
    const keyframes = [...keyframeMap.values()].sort((a, b) => a.at - b.at);
    if (keyframes.length === 0) {
      keyframes.push({ at: 0, opacity: 1 }, { at: 1, opacity: 1 });
    }
    const hasSpatial = keyframes.some(
      (k) =>
        k.translateX !== undefined ||
        k.translateY !== undefined ||
        k.scaleX !== undefined ||
        k.scaleY !== undefined ||
        k.rotateDeg !== undefined
    );
    const camelId = toCamelClipId(blk.name);
    const tokenPath = `motion.clip.${camelId}`;
    const estimatedHz = usage.isInfinite ? Number((1000 / Math.max(1, usage.durationMs)).toFixed(2)) : 0;

    const clip: MotionClipValue = {
      trigger: usage.isInfinite ? 'loop' : 'event',
      domain: hasSpatial ? 'spatial' : 'effects',
      durationMs: usage.durationMs,
      iterations: usage.isInfinite ? 0 : 1,
      restIntervalMs: 0,
      reducedFallback: hasSpatial ? 'opacityOnly' : 'static',
      keyframes,
    };

    const webOnlyArr = [...webOnlyProps];
    unregisteredKeyframes.push({
      name: blk.name,
      tokenPath,
      clip,
      webOnlyProps: webOnlyArr,
      estimatedHz,
      fullBlock: blk.fullBlock,
    });

    if (webOnlyArr.length > 0) {
      webOnlyWarnings.push({ keyframeName: blk.name, properties: webOnlyArr });
      issues.push({
        rule: 'css-motion-binding',
        severity: 'warning',
        path: `${ownerPath}.@keyframes.${blk.name}`,
        message: `웹 전용 CSS 애니메이션 속성(${webOnlyArr.join(', ')})이 감지되어 게임 엔진(Unreal/Unity/Godot) 이식이 제한됩니다.`,
        agentFixHint: `엔진 공용 motion.clip 속성(translateX/Y, scaleX/Y, rotateDeg, opacity, brightness, glow)으로 표현하세요.`,
      });
    }

    if (usage.isInfinite && estimatedHz > policy.maxFlashHz) {
      issues.push({
        rule: 'motion-safety',
        severity: 'error',
        path: `${ownerPath}.@keyframes.${blk.name}`,
        message: `커스텀 CSS 루프 '@keyframes ${blk.name}'의 주파수(${estimatedHz}Hz)가 광과민성 안전 상한(${policy.maxFlashHz}Hz)을 초과합니다.`,
        agentFixHint: `주기를 ${Math.ceil(1000 / policy.maxFlashHz)}ms 이상으로 늘리고 motion.clip 토큰으로 편입하세요.`,
      });
    }
  }

  if (unregisteredKeyframes.length > 0) {
    issues.push({
      rule: 'css-motion-binding',
      severity: 'warning',
      path: `${ownerPath}.@keyframes`,
      message: `디자인 토큰에 등록되지 않은 원시 CSS @keyframes ${unregisteredKeyframes.length}건(${unregisteredKeyframes.map((k) => k.name).join(', ')})이 감지되었습니다.`,
      agentFixHint: `Stage 04의 '토큰으로 편입' 또는 motion.clip.* 토큰 등록을 통해 엔진 공용 모션 토큰으로 승격하세요.`,
    });
  }

  if (hardcodedTransitions.length > 0 || hardcodedAnimations.length > 0) {
    const total = hardcodedTransitions.length + hardcodedAnimations.length;
    issues.push({
      rule: 'css-motion-binding',
      severity: 'warning',
      path: `${ownerPath}.timing`,
      message: `토큰 변수(--gdt-*) 없이 하드코딩된 CSS transition/animation 타이밍이 ${total}건 감지되었습니다.`,
      agentFixHint: `var(--gdt-duration-fast|normal) 또는 var(--gdt-motion-spring-*-settling-ms) 변수로 바인딩하세요.`,
    });
  }

  return {
    hardcodedTransitions,
    hardcodedAnimations,
    unregisteredKeyframes,
    webOnlyWarnings,
    issues,
  };
}

/**
 * Promotes unregistered raw CSS `@keyframes` and hardcoded `transition:`/`animation:` timings
 * into engine-agnostic `motion.clip.*` tokens + `--gdt-*` CSS variable bindings.
 */
export function promoteCssAnimationsToTokens(
  css: string,
  ds: ResolvedDesignSystem
): PromoteCssMotionResult {
  const audit = auditCustomCssMotion(css, ds);
  const promotedTokens: Record<string, TokenNode<'motion.clip'>> = {};
  const promotedKeyframeNames: string[] = [];
  const warnings: string[] = [];
  let rewrittenCss = String(css || '');

  // 1. Promote each unregistered @keyframes into a motion.clip.* token and rebind usages
  for (const kf of audit.unregisteredKeyframes) {
    const camelId = kf.tokenPath.replace(/^motion\.clip\./, '');
    const slug = toClipSlug(camelId);
    const compiledName = `gdt-clip-${slug}`;
    promotedTokens[kf.tokenPath] = {
      $type: 'motion.clip',
      $value: kf.clip,
      $description: `CSS @keyframes ${kf.name}에서 승격된 엔진 공용 마이크로 모션 클립`,
    };
    promotedKeyframeNames.push(kf.name);
    if (kf.webOnlyProps.length > 0) {
      warnings.push(
        `${kf.name}: 웹 전용 속성(${kf.webOnlyProps.join(', ')})은 엔진 공용 클립에서 제외되었습니다.`
      );
    }

    // Remove the raw @keyframes block (compiled automatically from motion.clip.* token)
    rewrittenCss = rewrittenCss.replace(kf.fullBlock, `/* promoted to ${kf.tokenPath} */`);

    // Rewrite animation references from old name to compiled token keyframe + duration var
    const escaped = kf.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const animUsageRe = new RegExp(`(animation(?:-name)?\\s*:[^;{}]*?)\\b${escaped}\\b`, 'g');
    rewrittenCss = rewrittenCss.replace(animUsageRe, `$1${compiledName}`);
  }

  // 2. Replace hardcoded transition durations lacking var(--gdt-*)
  let replacedTransitionCount = 0;
  rewrittenCss = rewrittenCss.replace(
    /(\btransition(?:-duration)?\s*:\s*)([^;{}]+)(;)/gi,
    (full, prefix: string, val: string, semi: string) => {
      if (/^\s*none\s*$/i.test(val) || val.includes('var(--gdt-')) return full;
      let changed = false;
      const nextVal = val.replace(/\b(\d*\.?\d+(?:ms|s))\b/gi, (tMatch) => {
        const ms = parseTimeMs(tMatch);
        if (ms <= 0) return tMatch;
        changed = true;
        return suggestDurationVar(ms, ds);
      });
      if (changed) replacedTransitionCount++;
      return `${prefix}${nextVal}${semi}`;
    }
  );

  // 3. Replace hardcoded animation durations lacking var(--gdt-*)
  let replacedAnimationCount = 0;
  rewrittenCss = rewrittenCss.replace(
    /(\banimation(?:-duration)?\s*:\s*)([^;{}]+)(;)/gi,
    (full, prefix: string, val: string, semi: string) => {
      if (/^\s*none\s*$/i.test(val) || val.includes('var(--gdt-')) return full;
      const clipMatch = val.match(/\bgdt-clip-([a-z0-9-]+)\b/);
      let changed = false;
      const nextVal = val.replace(/\b(\d*\.?\d+(?:ms|s))\b/i, (tMatch) => {
        const ms = parseTimeMs(tMatch);
        if (ms <= 0) return tMatch;
        changed = true;
        if (clipMatch) {
          return `var(--gdt-motion-clip-${clipMatch[1]}-duration, ${ms}ms)`;
        }
        return suggestDurationVar(ms, ds);
      });
      if (changed) replacedAnimationCount++;
      return `${prefix}${nextVal}${semi}`;
    }
  );

  return {
    promotedTokens,
    rewrittenCss,
    promotedKeyframeNames,
    replacedTransitionCount,
    replacedAnimationCount,
    warnings,
  };
}
