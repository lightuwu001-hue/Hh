import { resolveComponentStyle, tokenPathToCssVar, type ResolvedDesignSystem } from '@gdt/core';
import { buildCompiledComponentsCss } from '@gdt/renderer-web';
import type { ComponentStateId, GameInteractionStateValue, MotionInputProfileValue } from '@gdt/schema';

type InputWeights = Pick<MotionInputProfileValue, 'hoverWeight' | 'pressScaleWeight'>;

interface ReactionVar {
  name: string;
  /** 토큰에 적힌 값 */
  value: string;
  /** 입력 장치 가중치를 곱한 값 */
  weighted: string;
}

const scaleBy = (scale: number, weight: number) => String(Number((1 + (scale - 1) * weight).toFixed(4)));

/** 부품들의 hover·누름 반응 중 입력 장치가 세기를 바꾸는 값 */
function reactionVars(ds: ResolvedDesignSystem, weights?: Partial<InputWeights>): ReactionVar[] {
  const hoverWeight = weights?.hoverWeight ?? 1;
  const pressWeight = weights?.pressScaleWeight ?? 1;
  const partPaths = Object.keys(ds.tokens).filter((p) => ds.tokens[p]!.type === 'component.style');
  const reactionsIn = (state: ComponentStateId) =>
    new Map(
      partPaths.flatMap((p) => {
        const slot = resolveComponentStyle(ds, p, state)?.slots.interaction;
        return slot ? [[slot.path, slot.value as GameInteractionStateValue] as const] : [];
      })
    );
  return [
    ...[...reactionsIn('hovered')].flatMap(([path, st]) => [
      { name: `${tokenPathToCssVar(path)}-scale`, value: String(st.scale), weighted: scaleBy(st.scale, hoverWeight) },
      {
        name: `${tokenPathToCssVar(path)}-offset-y`,
        value: `${st.offsetYPx}px`,
        weighted: `${Number((st.offsetYPx * hoverWeight).toFixed(2))}px`,
      },
    ]),
    ...[...reactionsIn('pressed')].map(([path, st]) => ({
      name: `${tokenPathToCssVar(path)}-scale`,
      value: String(st.scale),
      weighted: scaleBy(st.scale, pressWeight),
    })),
  ];
}

/** 견본이 쓰는 `.gdt-c-*` 규칙. 입력 장치로 달라지는 값만 변수로 남고 나머지는 값으로 적힌다. */
export function buildLabPartsCss(ds: ResolvedDesignSystem): string {
  const vars = Object.fromEntries(reactionVars(ds).map((v) => [v.name, v.value]));
  // 글꼴 이름 같은 자유 문자열이 <style>을 닫지 못하게 한다
  return buildCompiledComponentsCss(ds, vars).replaceAll('<', '\\3c ');
}

/** `buildLabPartsCss`가 남긴 변수에 넣을, 고른 입력 장치의 값 */
export function labReactionVars(ds: ResolvedDesignSystem, weights?: Partial<InputWeights>): string[] {
  return reactionVars(ds, weights).map((v) => `${v.name}:${v.weighted}`);
}
