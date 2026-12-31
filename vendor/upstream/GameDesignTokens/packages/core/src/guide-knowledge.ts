/**
 * @gdt/core — Implementation-guide knowledge base.
 *
 * Engine-neutral text the implementation guide attaches to every mockup. It records what was learned
 * the hard way when a finished web mockup was re-implemented in a game engine:
 *  1) information is lost while READING the mockup (behavior the browser performs silently),
 *  2) results DIFFER while moving to another engine (layout, text metrics, effects, focus),
 *  3) differences are MISSED while checking (static comparison cannot see motion or focus).
 * GDT does not ship engine adapters; it ships this guidance so any implementer can avoid those gaps.
 */

import type { BehaviorControlKind, FeedbackDefectClass, PrimitiveKind, ValueCommitMode } from '@gdt/schema';

export interface ControlBehaviorDefault {
  control: BehaviorControlKind;
  label: string;
  valueCommit: ValueCommitMode | 'notApplicable';
  /** Behavior a browser control performs on its own and a re-implementation must reproduce explicitly */
  implicitBehaviors: string[];
}

/** Default behavior of standard controls — written out because browsers decide these silently. */
export const DEFAULT_CONTROL_BEHAVIORS: Record<BehaviorControlKind, ControlBehaviorDefault> = {
  button: {
    control: 'button',
    label: '버튼',
    valueCommit: 'notApplicable',
    implicitBehaviors: [
      '확정 입력(Enter/Space/패드 A)과 클릭이 같은 결과를 낸다.',
      '누른 채 바깥으로 벗어난 뒤 놓으면 실행하지 않는다.',
      '비활성 상태에서는 실행하지 않지만 포커스·설명 열람 여부는 화면 계약(③)을 따른다.',
    ],
  },
  holdButton: {
    control: 'holdButton',
    label: '길게 눌러 확정',
    valueCommit: 'onRelease',
    implicitBehaviors: [
      '지정 시간(holdDurationToken)을 채워야 확정되고, 도중에 놓으면 진행도가 되돌아간다.',
      '진행도 표시와 완료 순간의 소리·연출이 따로 있다.',
    ],
  },
  slider: {
    control: 'slider',
    label: '슬라이더',
    valueCommit: 'perStep',
    implicitBehaviors: [
      '좌/우 키·패드 1회 = 한 단계 변경 + 즉시 확정 (브라우저 range가 대신 처리하던 부분).',
      '끌기는 연속 변경, 놓을 때 확정. 막대 클릭은 그 위치로 점프.',
      '값에 따라 손잡이 위치를 계산한다(최소·최대에서 손잡이가 막대 밖으로 나가지 않음).',
      '패드에서 슬라이더에 포커스가 있어도 위/아래 키는 다른 행으로 이동한다(입력 잠금 없음).',
    ],
  },
  toggle: {
    control: 'toggle',
    label: '토글',
    valueCommit: 'perStep',
    implicitBehaviors: ['확정 입력 1회 = 상태 반전 + 즉시 확정.', '좌/우 키로 켬/끔을 직접 고를 수 있는지 명시한다.'],
  },
  stepper: {
    control: 'stepper',
    label: '스테퍼(좌우 선택)',
    valueCommit: 'perStep',
    implicitBehaviors: ['좌/우 1회 = 이전/다음 값 + 즉시 확정.', '끝에서 순환(wrap)하는지 멈추는지 명시한다.'],
  },
  tabs: {
    control: 'tabs',
    label: '탭',
    valueCommit: 'perStep',
    implicitBehaviors: [
      '탭 전환 단축키(L/R, Q/E 등)는 탭에 포커스가 없어도 동작하는지 명시한다.',
      '탭 전환 후 포커스가 탭 머리에 남는지, 첫 항목으로 가는지 명시한다.',
    ],
  },
  segmented: {
    control: 'segmented',
    label: '세그먼트 선택',
    valueCommit: 'perStep',
    implicitBehaviors: ['좌/우로 항목 이동 시 선택도 함께 바뀌는지(자동 선택) 확정 입력이 필요한지 명시한다.'],
  },
  list: {
    control: 'list',
    label: '목록',
    valueCommit: 'notApplicable',
    implicitBehaviors: [
      '행 하나가 포커스 하나를 가진다. 행 안의 작은 버튼은 마우스 전용으로 둘지 명시한다.',
      '포커스가 보이는 영역 밖으로 가면 자동 스크롤한다.',
      '목록이 다시 만들어질 때(정렬·삭제) 포커스를 안정 항목 ID로 되찾는다.',
    ],
  },
  textInput: {
    control: 'textInput',
    label: '글자 입력',
    valueCommit: 'onConfirm',
    implicitBehaviors: [
      'IME(한글 조합) 중에는 확정 입력이 조합 완료로 쓰이고 제출되지 않는다.',
      '최대 길이·금지 문자·빈 값 처리와 그때의 알림을 명시한다.',
    ],
  },
  keyBinding: {
    control: 'keyBinding',
    label: '키 설정',
    valueCommit: 'onConfirm',
    implicitBehaviors: [
      '입력 대기 중 받은 키는 KeyUp까지 소비한 뒤 대기를 끝낸다(뒤 화면에 새지 않게).',
      '중복 키 충돌 시 교환/거절/경고 중 무엇을 하는지 명시한다.',
    ],
  },
  modal: {
    control: 'modal',
    label: '모달',
    valueCommit: 'notApplicable',
    implicitBehaviors: [
      '열려 있는 동안 뒤 화면의 입력을 막는다.',
      '취소 입력으로 닫히고, 닫힌 뒤 포커스 복귀 기준(④)을 따른다.',
    ],
  },
  custom: {
    control: 'custom',
    label: '고유 컨트롤',
    valueCommit: 'notApplicable',
    implicitBehaviors: ['입력·확정·취소·포커스 동작을 행동표에 빠짐없이 적는다.'],
  },
};

/** Maps screen primitives to the control whose default behavior applies. */
export const PRIMITIVE_CONTROL_KIND: Partial<Record<PrimitiveKind, BehaviorControlKind>> = {
  Button: 'button',
  HoldButton: 'holdButton',
  Slider: 'slider',
  Toggle: 'toggle',
  Tabs: 'tabs',
  SegmentedControl: 'segmented',
  ChoiceDeck: 'list',
};

export interface BehaviorCheckSpec {
  key: 'hoverFocusSplit' | 'valueCommit' | 'disabledFocusable' | 'focusRestore';
  label: string;
  question: string;
}

/** The four checks most often missed when a mockup was re-implemented. */
export const BEHAVIOR_CHECKS: readonly BehaviorCheckSpec[] = [
  { key: 'hoverFocusSplit', label: '① 호버/포커스 분리', question: '마우스 호버 강조와 키보드·패드 포커스가 서로 다른 상태인가?' },
  { key: 'valueCommit', label: '② 연속 변경/확정 분리', question: '값을 바꾸는 컨트롤이 언제 값을 확정하는가?' },
  { key: 'disabledFocusable', label: '③ 비활성 항목 탐색', question: '잠기거나 비활성인 항목도 포커스와 설명 열람이 되는가?' },
  { key: 'focusRestore', label: '④ 포커스 복귀 기준', question: '모달 취소·목록 삭제 뒤 포커스가 어디로 돌아가는가?' },
];

export const VALUE_COMMIT_LABELS: Record<ValueCommitMode | 'notApplicable', string> = {
  continuous: '연속 적용(끄는 동안 계속 확정)',
  onRelease: '놓을 때 확정',
  perStep: '한 단계마다 즉시 확정',
  onConfirm: '확정 입력 때 확정',
  notApplicable: '해당 없음',
};

export const FOCUS_RESTORE_LABELS: Record<'invoker' | 'stableItemId' | 'firstItem' | 'none', string> = {
  invoker: '연 위젯으로 복귀',
  stableItemId: '같은 데이터 항목(안정 ID)으로 복귀, 없으면 이웃 항목',
  firstItem: '첫 항목으로 복귀',
  none: '복귀 없음(화면 종료)',
};

export interface AcceptanceCriterion {
  defectClass: FeedbackDefectClass;
  label: string;
  verdict: 'fail' | 'allowed';
  examples: string[];
}

/**
 * Acceptance criteria for "the implementation matches the mockup".
 * Allowed differences must not consume fix time; failures must never ship.
 */
export const ACCEPTANCE_CRITERIA: readonly AcceptanceCriterion[] = [
  {
    defectClass: 'tolerance',
    label: '허용 차이 (맞추려고 시간 쓰지 않음)',
    verdict: 'allowed',
    examples: [
      '기준 해상도 논리 단위로 1~5 정도의 여백·크기·위치 차이',
      '폰트 메트릭·안티앨리어싱·줄높이의 미세한 엔진 차이',
      '그림자 블러 반경·그라디언트·애니메이션 프레임 보간의 미세한 차이',
      '기본 컨트롤 외형의 사소한 차이',
    ],
  },
  {
    defectClass: 'text-break',
    label: '글자 파손',
    verdict: 'fail',
    examples: ['상자를 뚫고 잘림', '위계와 동떨어진 글자 크기', '단어 중간 등 어색한 위치의 줄바꿈'],
  },
  {
    defectClass: 'layout-break',
    label: '배치 파손',
    verdict: 'fail',
    examples: ['패널·텍스트·버튼 겹침', '화면 밖으로 삐져나감', '정렬이 어긋나 망가져 보임'],
  },
  {
    defectClass: 'aesthetic-loss',
    label: '미감 손상',
    verdict: 'fail',
    examples: ['목업의 색감·질감·테두리·여백감·계층감·상태 피드백이 무너져 분위기가 크게 달라짐'],
  },
  {
    defectClass: 'missing-or-malfunction',
    label: '누락·오동작',
    verdict: 'fail',
    examples: [
      'UI 요소 누락',
      '포커스 막힘·튐',
      '탭 전환·슬라이더·토글·스테퍼·키 설정 조작이 목업과 다름',
      '조건부 잠금·충돌, 모달 열기/닫기/포커스 복귀, 알림·효과음이 다르거나 없음',
    ],
  },
];

export interface EngineDivergenceNote {
  area: string;
  why: string;
  guidance: string;
}

/** Where engines commonly diverge from a web mockup even when every value is copied correctly. */
export const ENGINE_DIVERGENCE_NOTES: readonly EngineDivergenceNote[] = [
  {
    area: '배치',
    why: '내용 길이와 남은 공간을 나누는 계산 방식이 엔진마다 다르다.',
    guidance: '좌표를 옮기지 말고 크기 분배 규칙(auto/fill/fixed, 최소·최대)을 옮긴다. 엔진 기본 레이아웃을 쓰고 자체 좌표 계산기를 만들지 않는다.',
  },
  {
    area: '글자',
    why: '폰트 크기 단위(px↔pt), 줄 높이, 기준선, 줄바꿈 규칙이 다르다.',
    guidance: '단위 환산(예: px×72/96)과 줄높이 보정을 한 곳에서 처리한다. 가장 긴 문자열·최대값 견본으로 최소 폭을 먼저 확인한다.',
  },
  {
    area: '그림자·블러·마스크',
    why: '같은 기능이 없거나 별도 재질/셰이더가 필요하다.',
    guidance: '토큰의 폴백 값(fallbackFill 등)을 먼저 구현하고, 효과는 허용 차이 안에서 근사한다.',
  },
  {
    area: '움직임',
    why: '연출 도중 상태가 바뀔 때 이어지는 방식(되감기·재조준·즉시 전환)이 다르다.',
    guidance: '전환 토큰의 interruptPolicy를 따른다. 중단 시 현재 값에서 이어간다. 모션 줄이기 대체(reducedFallback)를 함께 구현한다.',
  },
  {
    area: '포커스·입력',
    why: '키보드·패드 이동을 맡는 주체와 기본 포커스 표시가 다르다.',
    guidance: '엔진 기본 포커스 테두리에 기대지 말고 부품 스타일의 focused 상태를 그린다. 화면별 좌표 보정·지연 포커스 타이머를 쓰지 않는다.',
  },
];

/** How to run the implementation so one mistake does not spread across every screen. */
export const IMPLEMENTATION_PROCESS: readonly string[] = [
  '한 번에 한 화면씩 만든다. 같은 계열의 첫 화면이 사람 확인을 통과한 뒤에만 나머지를 넓힌다.',
  '작업 지시에는 원천 위치(목업 파일·줄 범위·토큰 경로)를 적고 "원본대로"를 항목으로 쓴다. 다른 구현 화면을 본뜨게 하지 않는다.',
  '같은 원인의 결함이 두 번 나오면 화면을 고치지 말고 공용 부품이나 토큰을 고친다.',
  '증상을 하나씩 고치지 않는다. 결함은 모아서 한 번에 고친다.',
  '토큰은 구현 도중에 바꾸지 않는다. 바꿔야 하면 멈추고 목업에서 먼저 바꾼 뒤 가이드를 다시 뽑는다.',
  '검수는 정지 화면 비교가 아니라 사람이 직접 조작해 행동표와 판정표로 한다.',
];
