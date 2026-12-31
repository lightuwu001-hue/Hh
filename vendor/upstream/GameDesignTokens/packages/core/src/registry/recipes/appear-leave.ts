import type { SituationRecipe } from '@gdt/schema';

/**
 * Recipes for things that appear, are replaced, or leave. Timing comes from clip and duration tokens;
 * `durationMs` only holds the foundation value for readers that do not resolve tokens.
 */

export const uiModalClose: SituationRecipe = {
  id: 'ui.modalClose',
  name: '모달 · 팝오버 닫힘',
  domain: 'core-ui',
  description: '대화상자와 오버레이가 아래로 살짝 가라앉으며 빠르게 사라지고, 닫힘음이 뒤를 받칩니다.',
  intensity: 3,
  clockDomain: 'unscaledUI',
  antiOverlapPolicy: 'none',
  concurrency: { maxSimultaneous: 1, throttleWindowMs: 120, overflowMode: 'stealOldest' },
  defaultSeed: 111,
  tags: ['motion.clip.exit.sink', 'ui.modalClose'],
  usage: {
    when: 'ui.modalOpen으로 연 대화상자나 팝오버를 확인, 취소, 바깥 누르기로 닫을 때',
    avoid: '화면 전체가 바뀌는 이동에는 flow.transition.shutter를 쓰세요. 포커스는 연출이 끝나기를 기다리지 말고 바로 돌려주세요',
    interrupt: 'reverse',
  },
  reducedFallback: 'opacityOnly',
  tracks: [
    {
      id: 'modal-sink-pose',
      label: 'Modal Sink & Fade',
      kind: 'pose',
      phase: 'impact',
      startMs: 0,
      durationMs: 140,
      interp: 'linear',
      clipToken: '{motion.clip.exit.sink}',
      keyframes: [],
      holdEnd: true,
    },
    {
      id: 'modal-close-sfx',
      label: 'Modal Close Sweep',
      kind: 'synth',
      phase: 'impact',
      startMs: 0,
      durationMs: 240,
      durationToken: '{motion.duration.normal}',
      soundEventId: 'ui.modalClose',
    },
  ],
};

export const uiPageSwitch: SituationRecipe = {
  id: 'ui.pageSwitch',
  name: '탭 · 페이지 전환',
  domain: 'core-ui',
  description: '같은 화면 안에서 다음 탭이나 페이지의 내용이 끝쪽에서 밀려 들어오고 전환 틱이 울립니다.',
  intensity: 2,
  clockDomain: 'unscaledUI',
  antiOverlapPolicy: 'none',
  concurrency: { maxSimultaneous: 1, throttleWindowMs: 60, overflowMode: 'stealOldest' },
  defaultSeed: 112,
  tags: ['motion.clip.enter.slideEnd', 'ui.tabSwitch'],
  usage: {
    when: '탭, 카테고리, 책장처럼 순서가 있는 내용에서 다음으로 넘어갈 때. 이전으로 돌아갈 때는 클립만 motion.clip.enter.slideStart로 바꿔 반대 방향에서 들어오게 하세요',
    avoid: '탭 줄과 제목은 움직이지 말고 내용 영역에만 적용하세요. 화면 간 이동에는 flow.transition.shutter를 쓰세요',
    interrupt: 'snap',
  },
  reducedFallback: 'opacityOnly',
  tracks: [
    {
      id: 'page-slide-pose',
      label: 'Page Content Slide-In',
      kind: 'pose',
      phase: 'impact',
      startMs: 0,
      durationMs: 240,
      interp: 'linear',
      clipToken: '{motion.clip.enter.slideEnd}',
      keyframes: [],
    },
    {
      id: 'page-switch-sfx',
      label: 'Page Switch Tick',
      kind: 'synth',
      phase: 'impact',
      startMs: 0,
      durationMs: 140,
      durationToken: '{motion.duration.fast}',
      soundEventId: 'ui.tabSwitch',
    },
  ],
};

export const uiListEnter: SituationRecipe = {
  id: 'ui.listEnter',
  name: '목록 항목 순차 등장',
  domain: 'core-ui',
  description: '목록이 열릴 때 항목 하나가 아래에서 떠오르며 자리 잡습니다. 항목마다 조금씩 늦게 시작합니다.',
  intensity: 1,
  clockDomain: 'unscaledUI',
  antiOverlapPolicy: 'none',
  concurrency: { maxSimultaneous: 12, throttleWindowMs: 0, overflowMode: 'coalesce' },
  defaultSeed: 113,
  tags: ['motion.clip.enter.rise', 'motion.in.item'],
  usage: {
    when: '목록, 슬롯, 카드 묶음이 처음 열릴 때 항목마다 한 번씩. 소리가 없으니 필요하면 목록을 여는 쪽에서 한 번만 내세요',
    avoid: '스크롤로 새로 보이는 항목이나 정렬, 필터 갱신에는 쓰지 마세요. 볼 때마다 기다리게 됩니다',
    interrupt: 'snap',
  },
  reducedFallback: 'opacityOnly',
  staggerToken: '{motion.in.item}',
  tracks: [
    {
      id: 'item-rise-pose',
      label: 'List Item Rise-In',
      kind: 'pose',
      phase: 'impact',
      startMs: 0,
      durationMs: 240,
      interp: 'linear',
      clipToken: '{motion.clip.enter.rise}',
      keyframes: [],
    },
  ],
};

export const uiItemRemove: SituationRecipe = {
  id: 'ui.itemRemove',
  name: '목록 항목 제거',
  domain: 'core-ui',
  description: '버리거나 꺼낸 항목이 아래로 가라앉으며 사라집니다. 빈자리는 연출이 끝난 뒤 메웁니다.',
  intensity: 2,
  clockDomain: 'unscaledUI',
  antiOverlapPolicy: 'none',
  concurrency: { maxSimultaneous: 3, throttleWindowMs: 60, overflowMode: 'coalesce' },
  defaultSeed: 114,
  tags: ['motion.clip.exit.sink', 'ui.cancel'],
  usage: {
    when: '목록이나 슬롯에서 항목 하나를 삭제, 판매, 해제했을 때',
    avoid: '여러 개를 한꺼번에 지울 때는 시차 없이 동시에 재생하고 소리는 한 번만 내세요. 확인 전에는 재생하지 마세요',
    interrupt: 'snap',
  },
  reducedFallback: 'opacityOnly',
  tracks: [
    {
      id: 'item-sink-pose',
      label: 'Item Sink & Fade',
      kind: 'pose',
      phase: 'impact',
      startMs: 0,
      durationMs: 140,
      interp: 'linear',
      clipToken: '{motion.clip.exit.sink}',
      keyframes: [],
      holdEnd: true,
    },
    {
      id: 'item-remove-sfx',
      label: 'Item Remove Tap',
      kind: 'synth',
      phase: 'impact',
      startMs: 0,
      durationMs: 240,
      durationToken: '{motion.duration.normal}',
      soundEventId: 'ui.cancel',
    },
  ],
};
