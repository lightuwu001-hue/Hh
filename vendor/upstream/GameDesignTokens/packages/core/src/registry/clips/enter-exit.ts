import type { TokenTree } from '@gdt/schema';
import {
  DELIBERATE,
  EXIT_IN,
  FAST,
  HEAVY_IN,
  INSTANT,
  NORMAL,
  OVERSHOOT,
  SMOOTH,
  SNAPPY,
  defineClip,
} from './define.js';

/** Entrances take `normal` or longer; exits take `fast` so closing always feels quicker than opening. */
const ENTER = { trigger: 'enter', domain: 'spatial', iterations: 1, reducedFallback: 'opacityOnly' } as const;
const EXIT = { trigger: 'exit', domain: 'spatial', iterations: 1, reducedFallback: 'opacityOnly' } as const;

export const ENTER_CLIPS: TokenTree = {
  fade: defineClip('페이드 등장 클립 — 위치 변화 없이 투명도만 올려 조용히 나타남', {
    ...ENTER,
    domain: 'effects',
    tracks: [{ prop: 'opacity', from: 0, to: 1, duration: NORMAL, ease: SMOOTH }],
    usage: {
      when: '배경 어둡기, 보조 설명, 이미 자리가 정해진 내용이 나타날 때',
      avoid: '시선을 끌어야 하는 핵심 요소에는 약합니다',
      interrupt: 'reverse',
    },
  }),
  rise: defineClip('상승 등장 클립 — 아래에서 살짝 떠오르며 자리 잡음', {
    ...ENTER,
    tracks: [
      { prop: 'opacity', from: 0, to: 1, duration: FAST, ease: SMOOTH },
      { prop: 'translateY', from: 16, to: 0, duration: NORMAL, ease: SNAPPY },
    ],
    usage: {
      when: '패널, 카드, 목록 항목이 처음 나타나는 기본 등장',
      avoid: '화면 위쪽에 붙은 요소에는 방향이 어색합니다',
      interrupt: 'reverse',
    },
  }),
  slideStart: defineClip('시작쪽 슬라이드 등장 클립 — 화면 왼쪽(시작쪽)에서 밀려 들어옴', {
    ...ENTER,
    tracks: [
      { prop: 'opacity', from: 0, to: 1, duration: FAST, ease: SMOOTH },
      { prop: 'translateX', from: -48, to: 0, duration: NORMAL, ease: SNAPPY },
    ],
    usage: {
      when: '왼쪽에 붙은 메뉴와 패널, 이전 단계로 돌아갈 때의 내용',
      avoid: '오른쪽에 붙은 요소에는 enter.slideEnd를 쓰세요',
      interrupt: 'reverse',
    },
  }),
  slideEnd: defineClip('끝쪽 슬라이드 등장 클립 — 화면 오른쪽(끝쪽)에서 밀려 들어옴', {
    ...ENTER,
    tracks: [
      { prop: 'opacity', from: 0, to: 1, duration: FAST, ease: SMOOTH },
      { prop: 'translateX', from: 48, to: 0, duration: NORMAL, ease: SNAPPY },
    ],
    usage: {
      when: '오른쪽에 붙은 상세 패널과 알림, 다음 단계로 넘어갈 때의 내용',
      avoid: '왼쪽에 붙은 요소에는 enter.slideStart를 쓰세요',
      interrupt: 'reverse',
    },
  }),
  pop: defineClip('팝 등장 클립 — 작은 크기에서 살짝 넘쳤다가 제 크기로 안착', {
    ...ENTER,
    tracks: [
      { prop: 'opacity', from: 0, to: 1, duration: FAST, ease: SMOOTH },
      { prop: 'scale', from: 0.8, to: 1, duration: NORMAL, ease: OVERSHOOT },
    ],
    usage: {
      when: '배지, 보상 아이콘, 말풍선처럼 작고 반가운 요소가 생길 때',
      avoid: '큰 패널이나 긴 글에는 쓰지 마세요. 글자가 커졌다 작아져 읽기 어렵습니다',
      interrupt: 'retarget',
    },
  }),
  stamp: defineClip('도장 등장 클립 — 크게 떠 있다가 내리찍힌 뒤 짧게 눌렸다 복원', {
    ...ENTER,
    tracks: [
      { prop: 'opacity', from: 0, to: 1, duration: INSTANT, ease: SMOOTH },
      { prop: 'rotateDeg', from: -6, to: 0, duration: FAST, ease: HEAVY_IN },
      { prop: 'scale', from: 1.6, to: 0.95, duration: FAST, ease: HEAVY_IN },
      { prop: 'scale', from: 0.95, to: 1, after: 'previous', duration: FAST, ease: SNAPPY },
    ],
    usage: {
      when: '완료, 등급, 판정처럼 결과를 확정해 보여 줄 때',
      avoid: '한 화면에서 여러 개를 동시에 찍지 마세요. 무게감이 사라집니다',
      interrupt: 'snap',
    },
  }),
  titleSettle: defineClip('타이틀 안착 클립 — 밝고 큰 제목이 천천히 제 크기와 밝기로 가라앉음', {
    ...ENTER,
    tracks: [
      { prop: 'opacity', from: 0, to: 1, duration: NORMAL, ease: SMOOTH },
      { prop: 'scale', from: 1.12, to: 1, duration: DELIBERATE, ease: SNAPPY },
      { prop: 'brightness', from: 1.4, to: 1, delay: NORMAL, duration: DELIBERATE, ease: SMOOTH },
    ],
    usage: {
      when: '챕터, 지역, 결과 화면의 큰 제목을 한 번 보여 줄 때',
      avoid: '자주 여닫는 메뉴 제목에는 느립니다. enter.fade를 쓰세요',
      interrupt: 'snap',
    },
  }),
};

export const EXIT_CLIPS: TokenTree = {
  fade: defineClip('페이드 퇴장 클립 — 위치 변화 없이 빠르게 사라짐', {
    ...EXIT,
    domain: 'effects',
    tracks: [{ prop: 'opacity', from: 1, to: 0, duration: FAST, ease: EXIT_IN }],
    usage: {
      when: 'enter.fade, enter.pop, enter.titleSettle로 나타난 요소를 정리할 때',
      avoid: '사라진 방향을 알려 줘야 하면 slide 계열을 쓰세요',
      interrupt: 'reverse',
    },
  }),
  sink: defineClip('하강 퇴장 클립 — 아래로 살짝 가라앉으며 사라짐', {
    ...EXIT,
    tracks: [
      { prop: 'opacity', from: 1, to: 0, duration: FAST, ease: EXIT_IN },
      { prop: 'translateY', from: 0, to: 12, duration: FAST, ease: EXIT_IN },
    ],
    usage: {
      when: 'enter.rise로 나타난 패널, 카드, 목록 항목을 닫을 때',
      avoid: '항목마다 시차를 두지 말고 한꺼번에 내보내세요',
      interrupt: 'reverse',
    },
  }),
  slideStart: defineClip('시작쪽 슬라이드 퇴장 클립 — 화면 왼쪽(시작쪽)으로 밀려 나감', {
    ...EXIT,
    tracks: [
      { prop: 'opacity', from: 1, to: 0, duration: FAST, ease: EXIT_IN },
      { prop: 'translateX', from: 0, to: -40, duration: FAST, ease: EXIT_IN },
    ],
    usage: {
      when: 'enter.slideStart로 나타난 요소를 닫거나, 다음 단계로 넘어가며 이전 내용을 치울 때',
      avoid: '오른쪽에 붙은 요소에는 exit.slideEnd를 쓰세요',
      interrupt: 'reverse',
    },
  }),
  slideEnd: defineClip('끝쪽 슬라이드 퇴장 클립 — 화면 오른쪽(끝쪽)으로 밀려 나감', {
    ...EXIT,
    tracks: [
      { prop: 'opacity', from: 1, to: 0, duration: FAST, ease: EXIT_IN },
      { prop: 'translateX', from: 0, to: 40, duration: FAST, ease: EXIT_IN },
    ],
    usage: {
      when: 'enter.slideEnd로 나타난 요소를 닫거나, 이전 단계로 돌아가며 현재 내용을 치울 때',
      avoid: '왼쪽에 붙은 요소에는 exit.slideStart를 쓰세요',
      interrupt: 'reverse',
    },
  }),
};
