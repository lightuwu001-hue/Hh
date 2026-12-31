import { describe, expect, it } from 'vitest';
import { DEFAULT_REGISTRY, composeDesignSystem, createTasteComposition, resetTokenOverrides, setTokenOverride } from '../index.js';

const node = (value: unknown) => ({ $type: 'color', $value: value });
const ember = node({ l: 0.5, c: 0.1, h: 30 });

function makeProject() {
  const project = createTasteComposition('게임');
  // An edit may be stored as a whole node too; what counts is whether the token exists below
  project.tokenOverrides = { 'fx.ember': ember, 'fx.alias': node('{fx.ember}'), 'opacity.disabled': 0.5, 'color.accent.primary': ember };
  return project;
}

describe('tokenOverrides', () => {
  it('lose their edits on a reset, but not the tokens they define', () => {
    const project = makeProject();
    expect(composeDesignSystem(DEFAULT_REGISTRY, project).tokenEdits).toEqual(['opacity.disabled', 'color.accent.primary']);
    expect(resetTokenOverrides(DEFAULT_REGISTRY, project, 'fx.ember')).toEqual([]);
    expect(resetTokenOverrides(DEFAULT_REGISTRY, project, 'opacity.disabled')).toEqual(['opacity.disabled']);
    expect(resetTokenOverrides(DEFAULT_REGISTRY, project)).toEqual(['color.accent.primary']);
    expect(Object.keys(project.tokenOverrides)).toEqual(['fx.ember', 'fx.alias']);
    expect(composeDesignSystem(DEFAULT_REGISTRY, project).tokens['fx.alias']?.resolvedValue).toEqual(ember.$value);
  });

  it('treat an override of a token of the authored design as an edit', () => {
    const project = { ...makeProject(), authoredDesign: { tokens: { 'fx.ember': ember }, parts: { html: '', css: '' } } };
    expect(resetTokenOverrides(DEFAULT_REGISTRY, project, 'fx.ember')).toEqual(['fx.ember']);
  });

  it('keep a defined token a token when its value is set', () => {
    const project = makeProject();
    setTokenOverride(project, 'fx.ember', { l: 0.9, c: 0.1, h: 30 });
    setTokenOverride(project, 'opacity.disabled', 0.3);
    expect(project.tokenOverrides).toMatchObject({ 'fx.ember': node({ l: 0.9, c: 0.1, h: 30 }), 'opacity.disabled': 0.3 });
  });
});
