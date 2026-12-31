import type { TokenTree } from '@gdt/schema';
import { DELIBERATE, DRAMATIC, EXIT_IN, HEAVY_IN, SNAPPY, defineClip } from './define.js';

/**
 * Travel that clears a stage of up to 1920x1080 logical px. The juiceIntensity macro can shrink
 * spatial travel to 65%, so distances are sized for that worst case:
 * - wipe: a cover as wide as the stage moves 1920 / 0.65 = 2954, rounded up.
 * - split: a cover over the upper or lower half moves its own height, 540 / 0.65 = 831, rounded up.
 * Wider stages (21:9) need a project override.
 */
const WIPE_TRAVEL_PX = 3000;
const SPLIT_TRAVEL_PX = 840;

const SCENE = { domain: 'spatial', iterations: 1, reducedFallback: 'opacityOnly' } as const;

export const SCENE_CLIPS: TokenTree = {
  wipeIn: defineClip('장면 닦기 덮기 클립 — 화면 크기 덮개가 왼쪽에서 들어와 장면을 가림', {
    ...SCENE,
    trigger: 'enter',
    tracks: [{ prop: 'translateX', from: -WIPE_TRAVEL_PX, to: 0, duration: DRAMATIC, ease: SNAPPY }],
    usage: {
      when: '장면을 바꾸기 전에 화면 전체를 덮을 때. 1920×1080 이하 무대를 가득 채운 덮개에 적용합니다',
      avoid: '같은 장면 안의 탭이나 패널 전환에는 과합니다',
      interrupt: 'queue',
    },
  }),
  wipeOut: defineClip('장면 닦기 걷기 클립 — 덮개가 같은 방향인 오른쪽으로 빠져나가 새 장면을 드러냄', {
    ...SCENE,
    trigger: 'exit',
    tracks: [{ prop: 'translateX', from: 0, to: WIPE_TRAVEL_PX, duration: DELIBERATE, ease: EXIT_IN }],
    usage: {
      when: 'scene.wipeIn으로 덮은 뒤 새 장면이 준비됐을 때',
      avoid: '새 장면을 다 불러오기 전에 재생하지 마세요',
      interrupt: 'queue',
    },
  }),
  splitUp: defineClip('장면 위로 열기 클립 — 위쪽 절반 덮개가 위로 빠져나감', {
    ...SCENE,
    trigger: 'exit',
    tracks: [{ prop: 'translateY', from: 0, to: -SPLIT_TRAVEL_PX, duration: DELIBERATE, ease: HEAVY_IN }],
    usage: {
      when: '화면이 위아래로 갈라지며 열릴 때 위쪽 절반 덮개에 적용합니다. scene.splitDown과 동시에 재생하세요',
      avoid: '화면 전체 높이의 덮개에는 이동 거리가 부족합니다',
      interrupt: 'queue',
    },
  }),
  splitDown: defineClip('장면 아래로 열기 클립 — 아래쪽 절반 덮개가 아래로 빠져나감', {
    ...SCENE,
    trigger: 'exit',
    tracks: [{ prop: 'translateY', from: 0, to: SPLIT_TRAVEL_PX, duration: DELIBERATE, ease: HEAVY_IN }],
    usage: {
      when: '화면이 위아래로 갈라지며 열릴 때 아래쪽 절반 덮개에 적용합니다. scene.splitUp과 동시에 재생하세요',
      avoid: '화면 전체 높이의 덮개에는 이동 거리가 부족합니다',
      interrupt: 'queue',
    },
  }),
};
