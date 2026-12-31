import { resolveComponentStyle, type ResolvedDesignSystem } from '@gdt/core';
import { COMPONENT_STATES, type ComponentSlotId, type ComponentStateId } from '@gdt/schema';

/** 이 상태에서 그 값이 어디서 왔는지 */
export type SlotOrigin =
  /** 이 부품의 기본 상태가 직접 정한 값 */
  | 'own'
  /** `extends`로 이어받은 값 */
  | 'extended'
  /** 고른 상태가 기본 상태와 다르게 바꾼 값 */
  | 'changed'
  /** 고른 상태가 기본 상태에서 그대로 쓰는 값 */
  | 'kept';

export interface PartSlot {
  slot: ComponentSlotId;
  origin: SlotOrigin;
  /** 바뀌기 전 기본 상태의 토큰. 기본 상태에 없던 역할이면 비어 있다. */
  replacedPath?: string;
}

/** 토큰 하나. 여러 역할에 같은 토큰을 쓰면 한 줄에 모은다. */
export interface PartTokenRow {
  path: string;
  slots: PartSlot[];
}

export interface PartView {
  path: string;
  /** 이 부품이 정의한 상태만, 우선순위 순서로 */
  states: ComponentStateId[];
  state: ComponentStateId;
  parentPath?: string;
  rows: PartTokenRow[];
  transitionPaths: string[];
}

function isStyle(ds: ResolvedDesignSystem, path: string): boolean {
  return ds.tokens[path]?.type === 'component.style';
}

/** 구역에 적힌 토큰 중 실제로 있는 component.style */
export function listPartPaths(ds: ResolvedDesignSystem, paths: readonly string[]): string[] {
  return paths.filter((p) => isStyle(ds, p));
}

export function definedStates(ds: ResolvedDesignSystem, path: string): ComponentStateId[] {
  const value = ds.tokens[path]?.resolvedValue as { states?: object } | undefined;
  const states = value?.states ?? {};
  return COMPONENT_STATES.filter((s) => s === 'normal' || Object.hasOwn(states, s));
}

/** 부품 하나를 한 상태에서 본 모습. 정의하지 않은 상태를 주면 기본 상태로 보여 준다. */
export function buildPartView(
  ds: ResolvedDesignSystem,
  path: string,
  requested: ComponentStateId
): PartView | undefined {
  const states = definedStates(ds, path);
  const state = states.includes(requested) ? requested : 'normal';
  const style = resolveComponentStyle(ds, path, state);
  const normal = resolveComponentStyle(ds, path);
  if (!style || !normal) return undefined;

  // tokenPaths는 스타일 토큰 자신, 이어받은 스타일, 역할, 전환 순서다
  const parentPath = style.tokenPaths.filter((p) => isStyle(ds, p))[1];
  const parent = parentPath ? resolveComponentStyle(ds, parentPath) : undefined;

  const rows = new Map<string, PartTokenRow>();
  for (const [slot, resolved] of Object.entries(style.slots) as Array<[ComponentSlotId, { path: string }]>) {
    const before = normal.slots[slot]?.path;
    let origin: SlotOrigin;
    if (state === 'normal') origin = parent?.slots[slot]?.path === resolved.path ? 'extended' : 'own';
    else origin = before === resolved.path ? 'kept' : 'changed';

    const row = rows.get(resolved.path) ?? { path: resolved.path, slots: [] };
    row.slots.push({ slot, origin, ...(origin === 'changed' && before ? { replacedPath: before } : {}) });
    rows.set(resolved.path, row);
  }

  return {
    path,
    states,
    state,
    ...(parentPath ? { parentPath } : {}),
    rows: [...rows.values()],
    transitionPaths: style.tokenPaths.filter((p) => !isStyle(ds, p) && !rows.has(p)),
  };
}

/** 부품들이 모든 상태에서 쓰는 토큰 (component.style 자신은 빼고) */
export function collectPartTokenPaths(ds: ResolvedDesignSystem, partPaths: readonly string[]): Set<string> {
  const used = new Set<string>();
  for (const part of partPaths) {
    for (const state of definedStates(ds, part)) {
      for (const p of resolveComponentStyle(ds, part, state)?.tokenPaths ?? []) {
        if (!isStyle(ds, p)) used.add(p);
      }
    }
  }
  return used;
}
