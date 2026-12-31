import { describe, expect, it } from 'vitest';
import { DEFAULT_REGISTRY, composeDesignSystem, createTasteComposition } from '@gdt/core';
import type { AuthoredSounds } from '@gdt/schema';
import { renderPartSounds } from '../part-sounds-view.js';
import { createInitialPlaygroundState } from '../state.js';

const items = [{ name: 'press', description: '<b>누를 때', assetId: 'press' }, { name: 'open', description: '열 때', assetId: 'open' }];
function render({ sounds, js = "gdtPlaySound('press')", busy = null, pg = {} }: { sounds?: AuthoredSounds; js?: string; busy?: string | null; pg?: object }) {
  const ds = composeDesignSystem(DEFAULT_REGISTRY, {
    ...createTasteComposition('게임'),
    authoredDesign: { tokens: {}, parts: { html: '<b></b>', css: '', js }, sounds },
  });
  return renderPartSounds({ ds, aiBusyLabel: busy, pg: { ...createInitialPlaygroundState(), ...pg } });
}

describe('sounds on the parts page', () => {
  it('offers one button before there are any', () => {
    const html = render({});
    expect(html).toContain('소리 만들기');
    expect([html.match(/<button/g)?.length, html.includes('<textarea')]).toEqual([1, false]);
    expect(render({ busy: '작업 중' })).toContain('disabled');
  });

  it('lists each sound, with a note about all of them or one', () => {
    const html = render({ sounds: { script: '', items } });
    expect(html.match(/data-play-sound/g)).toHaveLength(2);
    expect(html).toContain('&lt;b&gt;누를 때');
    expect(html).toContain('placeholder="소리를 어떻게 바꿀까요?"');
    expect(html).not.toContain('쓰지 않습니다');
    const about = render({ sounds: { script: '', items }, pg: { soundAbout: 'open', soundNote: '</textarea>', missingSounds: ['press'] } });
    expect(about).toContain("'open' 소리를 어떻게 바꿀까요?");
    expect(about).toContain('&lt;/textarea&gt;</textarea>');
    expect(about).toContain('파일 없음');
  });

  it('says so when new parts do not play them', () => {
    const sounds = { script: '', items };
    expect(render({ sounds, js: 'other()' })).toContain('쓰지 않습니다');
    // The name of a sound is often a word that any script has
    expect(render({ sounds, js: "on('press', open); // gdtPlaySound('press')" })).toContain('쓰지 않습니다');
    expect(render({ sounds, js: 'on(() => gdtPlaySound(pick()))' })).not.toContain('쓰지 않습니다');
  });

  it('names the folder for recordings', () => {
    expect(render({})).toContain('gdt-workspace/assets/recordings/');
  });
});
