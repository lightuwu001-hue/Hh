import { composeDesignSystem, createTasteComposition, DEFAULT_REGISTRY, type ResolvedDesignSystem } from '@gdt/core';
import { describe, expect, it } from 'vitest';
import { collectPartTokenPaths, definedStates, listPartPaths } from '../component-parts.js';
import { buildLabPartsCss, labReactionVars } from '../part-styles.js';
import { createInitialPlaygroundState } from '../state.js';
import { LAB_GROUPS } from '../token-panel-view.js';
import { renderInteractivePlaygroundHtml } from '../view.js';

const ds = composeDesignSystem(DEFAULT_REGISTRY, createTasteComposition());

/** 값의 모양은 그대로 두고 숫자와 글꼴 이름만 바꾼다 */
function nudge(value: unknown): unknown {
  if (typeof value === 'number') return value + 0.25;
  if (Array.isArray(value)) return typeof value[0] === 'string' ? ['Changed', ...value] : value.map(nudge);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, nudge(v)]));
  return value;
}

function withChanged(path: string): ResolvedDesignSystem {
  const next = structuredClone(ds);
  if (next.compiledColors[path]) next.compiledColors[path]!.rgbaCss = 'rgba(1, 2, 3, 1)';
  else next.tokens[path]!.resolvedValue = nudge(next.tokens[path]!.resolvedValue) as never;
  return next;
}

/** 구역 HTML에 실제로 있는 부품의 규칙만. 비활성 규칙은 비활성 견본이 있을 때만 센다. */
function rulesOnStage(css: string, sectionHtml: string): string {
  const elements = [...sectionHtml.matchAll(/<[a-z]+[^>]*class="([^"]*)"[^>]*>/g)].map((m) => ({
    tag: m[0],
    classes: m[1]!.split(/\s+/),
  }));
  return css
    .split('\n')
    .filter((rule) => {
      const names = [...rule.split('{')[0]!.matchAll(/\.(gdt-c-[\w-]+)/g)].map((m) => m[1]!);
      const wearers = elements.filter((e) => e.classes.includes(names.at(-1) ?? ''));
      const isDisabledRule = rule.includes(':disabled');
      return wearers.some((e) => !isDisabledRule || /\sdisabled|is-disabled|aria-disabled="true"/.test(e.tag));
    })
    .join('\n');
}

describe('lab demos', () => {
  const html = renderInteractivePlaygroundHtml(ds, createInitialPlaygroundState(), null);
  const css = buildLabPartsCss(ds);
  const sectionOf = (id: string) => html.split(`id="lab-sec-${id}"`)[1]!.split('</section>')[0]!;

  it('changes with every token the panel lists for a part', () => {
    const dead: string[] = [];
    for (const group of LAB_GROUPS) {
      const parts = listPartPaths(ds, group.tokens);
      const before = rulesOnStage(css, sectionOf(group.id));
      for (const path of collectPartTokenPaths(ds, parts)) {
        if (rulesOnStage(buildLabPartsCss(withChanged(path)), sectionOf(group.id)) === before) dead.push(`${group.id} ${path}`);
      }
    }
    expect(dead).toEqual([]);
  });

  it('wears the class of every listed part and has a disabled one where the style defines it', () => {
    for (const group of LAB_GROUPS) {
      for (const part of listPartPaths(ds, group.tokens).filter((p) => !p.startsWith('component.button'))) {
        const name = `gdt-c-${part.slice('component.'.length)}`;
        const tags = sectionOf(group.id).match(new RegExp(`<[a-z]+[^>]*class="[^"]*\\b${name}(?![\\w-])[^>]*>`, 'g')) ?? [];
        expect(tags.length, part).toBeGreaterThan(0);
        if (definedStates(ds, part).includes('disabled')) {
          expect(tags.some((t) => /\sdisabled|is-disabled|aria-disabled="true"/.test(t)), part).toBe(true);
        }
      }
    }
  });

  it('sets every variable the part rules read', () => {
    const names = new Set(labReactionVars(ds).map((v) => v.split(':')[0]));
    const read = [...css.matchAll(/var\((--gdt-[\w-]+)/g)].map((m) => m[1]!).filter((n) => !n.startsWith('--gdt-c-'));
    expect(read.length).toBeGreaterThan(0);
    expect(read.filter((n) => !names.has(n))).toEqual([]);
  });
});

describe('labReactionVars', () => {
  it('weights hover and press by the input device', () => {
    const hover = ds.tokens['interaction.hover']!.resolvedValue as { scale: number; offsetYPx: number };
    const vars = labReactionVars(ds, { hoverWeight: 0, pressScaleWeight: 0 });
    expect(vars).toContain('--gdt-interaction-hover-scale:1');
    expect(vars).toContain('--gdt-interaction-pressed-scale:1');
    expect(labReactionVars(ds)).toContain(`--gdt-interaction-hover-scale:${hover.scale}`);
  });
});
