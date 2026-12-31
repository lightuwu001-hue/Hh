/**
 * @gdt/core — Screen & FlowGraph Scaffolder + Stress Fixture Resolver
 * Expands Compound Components, applies ScreenActSpec state patches, and synthesizes
 * Long-Text / CJK / Empty / Overflow stress fixtures when not explicitly authored.
 */

import type {
  FixtureVariantKind,
  FlowEdge,
  GdtRegistry,
  ScreenFlowGraph,
  ScreenNode,
  ScreenSpec,
} from '@gdt/schema';

export interface ResolvedScreenInstance {
  spec: ScreenSpec;
  activeActId: string;
  fixtureVariant: FixtureVariantKind;
  root: ScreenNode;
  boundData: Record<string, unknown>;
}

function cloneNode(node: ScreenNode): ScreenNode {
  return structuredClone(node);
}

function prefixChildIds(node: ScreenNode, prefix: string): ScreenNode {
  node.id = `${prefix}__${node.id}`;
  node.children?.forEach((c) => prefixChildIds(c, prefix));
  return node;
}

/** Expands any CompoundInstance nodes into their underlying primitive trees */
function expandCompounds(node: ScreenNode, registry: GdtRegistry): ScreenNode {
  if (node.kind === 'CompoundInstance') {
    const compoundId = String(node.props?.compoundId ?? '');
    const def = registry.compounds[compoundId];
    if (def) {
      const expanded = cloneNode(def.root);
      expanded.id = node.id;
      expanded.layout = { ...expanded.layout, ...node.layout };
      expanded.styleTokens = { ...expanded.styleTokens, ...node.styleTokens };
      expanded.props = { ...expanded.props, ...node.props };
      if (expanded.children) {
        expanded.children = expanded.children.map((c) => prefixChildIds(expandCompounds(c, registry), node.id));
      }
      return expanded;
    }
  }
  const copy = cloneNode(node);
  if (copy.children) {
    copy.children = copy.children.map((c) => expandCompounds(c, registry));
  }
  return copy;
}

function applyPatchesToTree(
  node: ScreenNode,
  patches: Map<string, { props?: Record<string, string | number | boolean>; styleTokens?: Record<string, `{${string}}`> }>
): void {
  const patch = patches.get(node.id);
  if (patch) {
    if (patch.props) node.props = { ...node.props, ...patch.props };
    if (patch.styleTokens) node.styleTokens = { ...node.styleTokens, ...patch.styleTokens };
  }
  node.children?.forEach((child) => applyPatchesToTree(child, patches));
}

/** Synthesizes pseudolocalized stress text if a fixture variant doesn't override every field */
export function transformFixtureForStress(
  data: unknown,
  variant: FixtureVariantKind
): unknown {
  if (variant === 'standard') return data;
  if (typeof data === 'string') {
    if (variant === 'longText') {
      // Simulates ~1.85x German/Russian localization expansion
      return `${data} · 확장번역검수용텍스트`;
    }
    if (variant === 'cjk') {
      return `【漢字檢證】${data}`;
    }
    return data;
  }
  if (typeof data === 'number' && variant === 'maxOverflow') {
    return data === 0 ? 999 : Math.max(data * 1250, 999999);
  }
  if (Array.isArray(data)) {
    if (variant === 'empty') return [];
    if (variant === 'maxOverflow' && data.length > 0) {
      const expanded: unknown[] = [];
      for (let i = 0; i < Math.max(data.length * 3, 16); i++) {
        const base = structuredClone(data[i % data.length]);
        if (typeof base === 'object' && base !== null && 'id' in base) {
          (base as Record<string, unknown>).id = `${(base as Record<string, unknown>).id}_${i}`;
        }
        expanded.push(transformFixtureForStress(base, variant));
      }
      return expanded;
    }
    return data.map((item) => transformFixtureForStress(item, variant));
  }
  if (typeof data === 'object' && data !== null) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(data)) {
      out[k] = transformFixtureForStress(v, variant);
    }
    return out;
  }
  return data;
}

export function resolveScreenState(
  registry: GdtRegistry,
  screenId: string,
  actId?: string,
  fixtureOverride?: FixtureVariantKind
): ResolvedScreenInstance {
  const screen = registry.screens[screenId];
  if (!screen) {
    throw new Error(`Unknown screen '${screenId}'`);
  }

  const act =
    (actId ? screen.acts.find((a) => a.id === actId) : undefined) ??
    screen.acts[0] ?? {
      id: 'default',
      label: '기본 상태',
      description: '',
    };

  const variant: FixtureVariantKind = fixtureOverride ?? act.fixtureVariant ?? 'standard';
  const authoredFixture = screen.fixtures[variant];
  const boundData = (
    authoredFixture && Object.keys(authoredFixture).length > 0
      ? structuredClone(authoredFixture)
      : transformFixtureForStress(structuredClone(screen.fixtures.standard ?? {}), variant)
  ) as Record<string, unknown>;

  const root = expandCompounds(screen.root, registry);
  if (act.nodePatches?.length) {
    const patchMap = new Map(
      act.nodePatches.map((p) => [p.nodeId, { props: p.props, styleTokens: p.styleTokens }])
    );
    applyPatchesToTree(root, patchMap);
  }

  return {
    spec: screen,
    activeActId: act.id,
    fixtureVariant: variant,
    root,
    boundData,
  };
}

/** Builds a connected ScreenFlowGraph from the selected screen IDs */
export function buildScreenFlowGraph(
  registry: GdtRegistry,
  selectedScreenIds: string[]
): ScreenFlowGraph {
  const validIds = selectedScreenIds.filter((id) => Boolean(registry.screens[id]));
  const entryScreenId =
    validIds.find(
      (id) =>
        registry.screens[id]?.category === 'title-system' ||
        registry.screens[id]?.category === 'lobby-flow'
    ) ??
    validIds[0] ??
    Object.keys(registry.screens)[0] ??
    '';

  const edges: FlowEdge[] = [];
  const collectEdges = (fromScreenId: string, node: ScreenNode) => {
    const trig = node.interaction?.triggerAction;
    if (trig?.type === 'navigateScreen' && validIds.includes(trig.targetScreenId)) {
      edges.push({
        id: `${fromScreenId}__${node.id}__${trig.targetScreenId}`,
        fromScreenId,
        triggerLabel: node.label ?? String(node.props?.label ?? node.id),
        toScreenId: trig.targetScreenId,
        transitionRecipeId: trig.transitionRecipeId ?? 'flow.transition.shutter',
      });
    }
    node.children?.forEach((c) => collectEdges(fromScreenId, c));
  };

  for (const screenId of validIds) {
    const scr = registry.screens[screenId];
    if (scr) collectEdges(screenId, scr.root);
  }

  return {
    entryScreenId,
    screens: validIds,
    edges,
  };
}

/** Look up dot-separated key in bound fixture object */
export function lookupBoundData(data: Record<string, unknown>, keyPath?: string): unknown {
  if (!keyPath) return undefined;
  const parts = keyPath.split('.');
  let cur: unknown = data;
  for (const p of parts) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[p];
  }
  return cur;
}
