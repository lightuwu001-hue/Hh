import { describe, expect, it } from 'vitest';
import { composeDesignSystem, createTasteComposition, DEFAULT_REGISTRY, resolveRecipeTiming } from '@gdt/core';
import type { GdtRegistry, ScreenSpec } from '@gdt/schema';
import { buildHandoffBundle } from '../index.js';
import { renderChoreographySection } from '../guide-motion.js';

const spec = createTasteComposition();
const ds = composeDesignSystem(DEFAULT_REGISTRY, spec);
const section = (...ids: string[]) => renderChoreographySection(DEFAULT_REGISTRY, ds, ids).join('\n');
const ms = (path: string) => (ds.tokens[path].resolvedValue as { value: number }).value;
const clipMs = (path: string) => (ds.tokens[path].resolvedValue as { durationMs: number }).durationMs;

describe('guide choreography section', () => {
  it('prints resolved times with the clip and duration tokens they come from', () => {
    const text = section('flow.saveProgress', 'ui.modalClose');
    const ring = ms('motion.duration.dramatic');
    const bump = clipMs('motion.clip.emphasis.bump');
    expect(text).toContain(`0~${ring}ms · \`value\` · anticipation · Saving Progress Ring · 시간 \`motion.duration.dramatic\``);
    expect(text).toContain(`${ring}~${ring + bump}ms · \`pose\``);
    expect(text).toContain('클립 `motion.clip.emphasis.bump` · `saving-ring`이 끝난 뒤 시작');
    expect(text).toContain('클립 `motion.clip.exit.sink` · 끝 모습 유지');
  });

  it('prints usage, interruption, reduced motion and stagger', () => {
    const text = section('ui.listEnter');
    const { usage } = DEFAULT_REGISTRY.recipes['ui.listEnter'];
    expect(text).toContain(`**언제 쓰나**: ${usage!.when}`);
    expect(text).toContain(`**쓰면 안 되는 때**: ${usage!.avoid}`);
    expect(text).toMatch(/\*\*중간에 끊기면\*\*: .+\(`snap`\)/);
    expect(text).toMatch(/\*\*모션 줄이기\*\*: .+\(`opacityOnly`\)/);
    const phase = ds.tokens['motion.in.item'].resolvedValue as { staggerMs: number; maxTotalStaggerMs: number };
    expect(text).toContain(`항목마다 ${phase.staggerMs}ms씩 늦게 시작, 전체 시차는 최대 ${phase.maxTotalStaggerMs}ms`);
    expect(text).toContain('`motion.in.item`');
  });

  it('lists each used clip once with its usage', () => {
    const text = section('ui.modalClose', 'ui.itemRemove', 'ui.newBadge');
    const rows = text.split('\n').filter((l) => l.startsWith('| `motion.clip.'));
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain('`motion.clip.enter.pop`');
    expect(rows[0]).toContain('배지, 보상 아이콘');
    expect(rows[1]).toContain('`motion.clip.exit.sink`');
  });

  it('prints only the valid fields of a malformed usage note', () => {
    const recipe = DEFAULT_REGISTRY.recipes['ui.modalClose'];
    const guideWith = (usage: unknown) => {
      const base = ds.tokens['motion.clip.exit.sink'];
      const clip = { ...base, resolvedValue: { ...(base.resolvedValue as object), usage } };
      const registry = { ...DEFAULT_REGISTRY, recipes: { probe: { ...recipe, usage: usage as never } } };
      return renderChoreographySection(registry, { ...ds, tokens: { ...ds.tokens, 'motion.clip.exit.sink': clip as never } }, ['probe']).join('\n');
    };
    for (const usage of ['text', null, { when: 1, avoid: {}, interrupt: 'nope' }]) {
      const text = guideWith(usage);
      expect(text).not.toContain('언제 쓰나**');
      expect(text).toMatch(/\| `motion\.clip\.exit\.sink` \| \d+ms \| - \| - \| - \|/);
    }
    const partial = guideWith({ when: '닫을 때' });
    expect(partial).toContain('**언제 쓰나**: 닫을 때');
    expect(partial).not.toMatch(/undefined|중간에 끊기면\*\*/);
  });

  it('keeps plain recipes as they were and skips the clip table', () => {
    const recipe = DEFAULT_REGISTRY.recipes['ui.pressConfirm'];
    const text = section('ui.pressConfirm');
    expect(text).toContain(
      [
        `- **\`ui.pressConfirm\`** ${recipe.name} — 강도 2, 시계 \`unscaledUI\`, 총 240ms`,
        '  - 0~240ms · `pose` · anticipation · Tactile Lip Squash & Rebound',
        '  - 35~225ms · `surfaceFx` · impact · Confirm Inner Flash',
        '  - 20~160ms · `synth` · impact · Confirm Press Audio',
      ].join('\n')
    );
    expect(text).not.toContain('모션 클립');
    expect(section()).toContain('연출 레시피가 없습니다');
  });

  it('puts the section in the screen guide and resolved timing in the recipe bundle', () => {
    const screen: ScreenSpec = {
      id: 'pause-menu',
      name: '일시정지',
      category: 'title-system',
      description: '',
      defaultBackdrop: 'dark-dungeon',
      layer: 'modal',
      root: { id: 'root', kind: 'Stack' },
      acts: [{ id: 'default', label: '기본', description: '' }],
      fixtures: { standard: {}, empty: {}, maxOverflow: {}, longText: {}, cjk: {} },
      behavior: {
        checks: { hoverFocusSplit: true, valueCommit: 'notApplicable', disabledFocusable: 'notApplicable', focusRestore: 'invoker' },
        rules: [{ id: 'close', target: 'root', input: 'cancel', result: '닫기', feedback: { recipeId: 'ui.modalClose' } }],
      },
    };
    const registry: GdtRegistry = { ...DEFAULT_REGISTRY, screens: { 'pause-menu': screen } };
    const { files } = buildHandoffBundle(registry, { ...spec, selectedScreens: ['pause-menu'] });
    expect(files['guide/screens/pause-menu.md']).toContain('| `motion.clip.exit.sink` |');

    const bundle = JSON.parse(files['recipes.bundle.json']);
    const authored = DEFAULT_REGISTRY.recipes['ui.modalClose'];
    expect(bundle.recipes['ui.modalClose']).toEqual(authored);
    const plain = resolveRecipeTiming(authored, composeDesignSystem(registry, spec));
    expect(bundle.resolvedTiming['ui.modalClose'].tracks).toEqual(
      plain.tracks.map(({ id, startMs, durationMs }) => ({ id, startMs, durationMs }))
    );
    expect(Object.keys(bundle.resolvedTiming)).toEqual(Object.keys(bundle.recipes));
  });
});
