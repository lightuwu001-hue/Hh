import { describe, expect, it } from 'vitest';
import { DEFAULT_REGISTRY, addNewTokens, createTasteComposition, keepScreenTokens } from '../index.js';
import type { GdtRegistry, ProjectCompositionSpec, ScreenSpec } from '@gdt/schema';

const color = (l: number) => ({ $type: 'color', $value: { l, c: 0.1, h: 30 }, $description: '불씨' });
const parts = { html: '', css: '' };
const project = (over: Partial<ProjectCompositionSpec> = {}): ProjectCompositionSpec => ({ ...createTasteComposition('게임'), ...over });
const withScreen = (source: Partial<ScreenSpec>): GdtRegistry => ({
  ...DEFAULT_REGISTRY,
  screens: { shop: { id: 'shop', ...source } as ScreenSpec },
});

describe('tokens added while a screen was made', () => {
  it('go under the edits of a project with its own design, else into its overrides', () => {
    const authored = addNewTokens(DEFAULT_REGISTRY, project({ authoredDesign: { tokens: {}, parts } }), { 'fx.ember': color(0.5) });
    expect(authored.project.authoredDesign?.tokens['fx.ember']).toEqual(color(0.5));
    expect(authored.project.tokenOverrides).not.toHaveProperty(['fx.ember']);
    const plain = addNewTokens(DEFAULT_REGISTRY, project(), { 'fx.ember': color(0.5) });
    expect(plain.project.tokenOverrides['fx.ember']).toEqual(color(0.5));
  });

  it('leave a path alone that the project has by now, and one of the foundation', () => {
    const live = project({ tokenOverrides: { 'fx.ember': color(0.9) } });
    expect(addNewTokens(DEFAULT_REGISTRY, live, { 'fx.ember': color(0.5), 'spacing.md': color(0.5) }).project).toBe(live);
  });

  it('are refused as a whole when the project could not be composed with them', () => {
    const live = project();
    const result = addNewTokens(DEFAULT_REGISTRY, live, { 'fx.ember': { $type: 'color', $value: '{fx.gone}' } });
    expect(result.project).toBe(live);
    expect(result.problem).toContain('fx.gone');
  });
});

describe('confirming a look again', () => {
  const tokens = {
    'fx.ember': { $type: 'color', $value: '{fx.base}' },
    'fx.base': color(0.5),
    'fx.scripted': color(0.6),
    'fx.unused': color(0.7),
  };
  const registry = withScreen({
    customCss: '.a{color:var(--gdt-fx-ember);gap:var(--gdt-spacing-md)}',
    customJs: "getComputedStyle(el).getPropertyValue('--gdt-fx-scripted')",
  });

  it('keeps what finished screens use, with what that refers to, and nothing else', () => {
    const next = project({ authoredDesign: { tokens: {}, parts } });
    for (const from of [project({ authoredDesign: { tokens, parts } }), project({ tokenOverrides: tokens })]) {
      const kept = keepScreenTokens(registry, from, next).authoredDesign!.tokens;
      expect(Object.keys(kept).sort()).toEqual(['fx.base', 'fx.ember', 'fx.scripted']);
      expect(kept['fx.ember']).toEqual(tokens['fx.ember']);
    }
  });

  it('finds colours by their hex variable, clips by their class and composite tokens by a field', () => {
    const used = {
      'color.fx.rim': color(0.5),
      'fx.glowRing': { $type: 'frame', $value: {} },
      'motion.clip.fxSpark': { $type: 'motion.clip', $value: {} },
    };
    const screens = withScreen({ customHtml: '<i class="gdt-clip-fx-spark" style="color:var(--gdt-hex-fx-rim);width:var(--gdt-fx-glow-ring-width)">' });
    expect(keepScreenTokens(screens, project({ tokenOverrides: used }), project()).tokenOverrides).toEqual(used);
  });

  it('uses the value of the new look where it has one', () => {
    const next = project({ authoredDesign: { tokens: { ...tokens, 'fx.base': color(0.1) }, parts } });
    expect(keepScreenTokens(registry, project({ tokenOverrides: tokens }), next)).toBe(next);
  });

  it('keeps them in a project without a design of its own too', () => {
    const kept = keepScreenTokens(registry, project({ tokenOverrides: tokens }), project());
    expect(kept.tokenOverrides).toHaveProperty(['fx.scripted']);
    expect(kept.authoredDesign).toBeUndefined();
  });
});
