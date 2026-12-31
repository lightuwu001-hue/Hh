import type { TokenTree } from '@gdt/schema';
import { DELIBERATE, FAST, INSTANT, NORMAL, SMOOTH, SNAPPY, defineClip } from './define.js';

const EVENT = { trigger: 'event', domain: 'spatial', iterations: 1 } as const;

export const EMPHASIS_CLIPS: TokenTree = {
  bump: defineClip('수치 범프 클립 — 값이 바뀐 순간 짧게 커졌다 돌아옴', {
    ...EVENT,
    reducedFallback: 'opacityOnly',
    tracks: [
      { prop: 'scale', from: 1, to: 1.14, duration: INSTANT, ease: SNAPPY },
      { prop: 'scale', from: 1.14, to: 1, after: 'previous', duration: FAST, ease: SMOOTH },
    ],
    usage: {
      when: '재화, 점수, 수량 같은 숫자가 바뀌었을 때',
      avoid: '매 프레임 변하는 값에는 쓰지 마세요. 마지막 변화에 한 번만 재생하세요',
      interrupt: 'retarget',
    },
  }),
  flash: defineClip('섬광 강조 클립 — 움직임 없이 밝기와 발광만 한 번 번쩍임', {
    ...EVENT,
    domain: 'effects',
    reducedFallback: 'borderOnly',
    tracks: [
      { prop: 'brightness', from: 1, to: 1.6, duration: INSTANT, ease: SNAPPY },
      { prop: 'brightness', from: 1.6, to: 1, after: 'previous', duration: NORMAL, ease: SMOOTH },
      { prop: 'glow', from: 0, to: 0.8, duration: INSTANT, ease: SNAPPY },
      { prop: 'glow', from: 0.8, to: 0, after: 'previous', duration: NORMAL, ease: SMOOTH },
    ],
    usage: {
      when: '획득, 강화 성공, 조건 달성을 자리 이동 없이 알릴 때',
      avoid: '화면 전체나 넓은 면적에 쓰지 말고, 1초에 3번 넘게 반복하지 마세요',
      interrupt: 'snap',
    },
  }),
  ring: defineClip('확산 고리 클립 — 고리가 바깥으로 퍼지며 옅어짐', {
    ...EVENT,
    reducedFallback: 'static',
    tracks: [
      { prop: 'scale', from: 0.6, to: 1.8, duration: DELIBERATE, ease: SNAPPY },
      { prop: 'opacity', from: 0.9, to: 0, duration: DELIBERATE, ease: SMOOTH },
    ],
    usage: {
      when: '확정, 도착, 완료 지점을 한 번 짚어 줄 때. 대상 뒤에 깐 고리 도형에 적용합니다',
      avoid: '글자나 아이콘 자체에 적용하면 내용이 사라집니다',
      interrupt: 'queue',
    },
  }),
  nudgeShake: defineClip('약한 흔들림 클립 — 좌우로 아주 조금 흔들려 다시 보게 함', {
    ...EVENT,
    reducedFallback: 'borderOnly',
    tracks: [
      { prop: 'translateX', from: 0, to: -3, duration: INSTANT, ease: SMOOTH },
      { prop: 'translateX', from: -3, to: 2, after: 'previous', duration: INSTANT, ease: SMOOTH },
      { prop: 'translateX', from: 2, to: 0, after: 'previous', duration: INSTANT, ease: SMOOTH },
    ],
    usage: {
      when: '아직 고르지 않은 항목이나 놓친 입력을 부드럽게 일러 줄 때',
      avoid: '오류나 거절에는 약합니다. rejectShake를 쓰세요',
      interrupt: 'snap',
    },
  }),
  quake: defineClip('화면 진동 클립 — 무대 전체가 짧고 크게 흔들리다 잦아듦', {
    ...EVENT,
    reducedFallback: 'static',
    tracks: [
      { prop: 'translateX', from: 0, to: -12, duration: INSTANT, ease: SNAPPY },
      { prop: 'translateX', from: -12, to: 9, after: 'previous', duration: INSTANT, ease: SMOOTH },
      { prop: 'translateX', from: 9, to: -5, after: 'previous', duration: INSTANT, ease: SMOOTH },
      { prop: 'translateX', from: -5, to: 0, after: 'previous', duration: INSTANT, ease: SMOOTH },
      { prop: 'translateY', from: 0, to: 7, duration: INSTANT, ease: SNAPPY },
      { prop: 'translateY', from: 7, to: -5, after: 'previous', duration: INSTANT, ease: SMOOTH },
      { prop: 'translateY', from: -5, to: 3, after: 'previous', duration: INSTANT, ease: SMOOTH },
      { prop: 'translateY', from: 3, to: 0, after: 'previous', duration: INSTANT, ease: SMOOTH },
    ],
    usage: {
      when: '큰 충격이나 결정적인 순간에 무대 최상위 요소 하나에만 적용할 때',
      avoid: '버튼 같은 개별 부품이나 연속으로 일어나는 일에는 쓰지 마세요',
      interrupt: 'snap',
    },
  }),
};
