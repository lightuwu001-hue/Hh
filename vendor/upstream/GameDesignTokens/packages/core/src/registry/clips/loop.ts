import type { DurationValue, TokenTree } from '@gdt/schema';
import { SMOOTH, SNAPPY, defineClip } from './define.js';

/**
 * Loop periods are literal: duration tokens describe one-shot transitions and are too short to repeat.
 * Every cycle stays above 334ms (3Hz) even at the fastest motionWeight, which multiplies by 0.76.
 */
const ms = (value: number): DurationValue => ({ value, unit: 'ms' });
const LOOP = { trigger: 'loop', domain: 'spatial', iterations: 0 } as const;

export const LOOP_CLIPS: TokenTree = {
  blink: defineClip('깜빡임 루프 클립 — 투명도만 천천히 오가며 입력을 기다림을 알림', {
    ...LOOP,
    domain: 'effects',
    restIntervalMs: 200,
    reducedFallback: 'static',
    tracks: [
      { prop: 'opacity', from: 1, to: 0.25, duration: ms(500), ease: SMOOTH },
      { prop: 'opacity', from: 0.25, to: 1, after: 'previous', duration: ms(500), ease: SMOOTH },
    ],
    usage: {
      when: '"아무 키나 누르세요" 안내나 입력 커서처럼 입력을 기다릴 때',
      avoid: '읽어야 하는 본문이나 경고 문구에는 쓰지 마세요',
      interrupt: 'snap',
    },
  }),
  nudge: defineClip('계속 화살표 루프 클립 — 아래로 톡톡 움직여 다음으로 넘길 수 있음을 알림', {
    ...LOOP,
    restIntervalMs: 300,
    reducedFallback: 'static',
    tracks: [
      { prop: 'translateY', from: 0, to: 6, duration: ms(360), ease: SMOOTH },
      { prop: 'translateY', from: 6, to: 0, after: 'previous', duration: ms(440), ease: SMOOTH },
    ],
    usage: {
      when: '대화창의 계속 표시, 아래로 더 있음을 알리는 화살표',
      avoid: '한 화면에 하나만 두세요. 버튼 전체를 움직이지 마세요',
      interrupt: 'snap',
    },
  }),
  spin: defineClip('회전 루프 클립 — 일정한 속도로 끝없이 한 바퀴씩 회전', {
    ...LOOP,
    restIntervalMs: 0,
    reducedFallback: 'static',
    tracks: [{ prop: 'rotateDeg', from: 0, to: 360, duration: ms(1200) }],
    usage: {
      when: '불러오기, 저장 중처럼 끝나는 시점을 모르는 대기 표시',
      avoid: '진행률을 알 수 있으면 게이지를 쓰세요',
      interrupt: 'snap',
    },
  }),
  signal: defineClip('신호 루프 클립 — 고리가 퍼지며 사라지기를 쉬어 가며 반복', {
    ...LOOP,
    restIntervalMs: 600,
    reducedFallback: 'static',
    tracks: [
      { prop: 'scale', from: 1, to: 2.2, duration: ms(1400), ease: SNAPPY },
      { prop: 'opacity', from: 0.7, to: 0, duration: ms(1400), ease: SMOOTH },
    ],
    usage: {
      when: '지도 위 목적지, 새 소식처럼 위치를 계속 알려 줄 때. 대상 뒤에 깐 고리 도형에 적용합니다',
      avoid: '동시에 3개 넘게 두지 마세요. 확인한 뒤에는 바로 끄세요',
      interrupt: 'snap',
    },
  }),
};
