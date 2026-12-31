/**
 * @gdt/core — Game UI Database-aligned Neutral Screen Catalog & Project Screen Planning Helpers
 * Provides the standard 7-category (~50 screen types) game UI catalog plus custom screen planning
 * so new projects start with 0 screens and users pick/add exactly the screens their game needs.
 */

import type {
  GdtRegistry,
  PlannedScreenSpec,
  ProjectCompositionSpec,
  ScreenCatalogCategoryId,
  ScreenCatalogEntry,
  ScreenCategory,
  ScreenLayer,
  ScreenSpec,
} from '@gdt/schema';

export interface ScreenCatalogCategoryMeta {
  id: ScreenCatalogCategoryId;
  name: string;
  nameEn: string;
  description: string;
}

export const SCREEN_CATALOG_CATEGORIES: ScreenCatalogCategoryMeta[] = [
  {
    id: 'title-system',
    name: '시작 & 시스템',
    nameEn: 'Title & System',
    description: '부트, 타이틀, 메인 메뉴, 저장/불러오기, 설정 및 조작법',
  },
  {
    id: 'game-states',
    name: '게임 흐름 & 상태',
    nameEn: 'Game States',
    description: '로딩, 모드·스테이지·캐릭터 선택, 일시정지, 클리어/실패 정산',
  },
  {
    id: 'gameplay-hud',
    name: '인게임 HUD & 조작',
    nameEn: 'Gameplay & HUD',
    description: '플레이 HUD, 대화창, 래디얼 휠, 상호작용 프롬프트 및 미니게임',
  },
  {
    id: 'stats-resources',
    name: '성장 · 자원 & 관리',
    nameEn: 'Stats & Resources',
    description: '인벤토리, 편성/덱, 스탯, 스킬 트리, 제작, 상점 및 건설',
  },
  {
    id: 'information',
    name: '정보 & 기록',
    nameEn: 'Information',
    description: '지도, 퀘스트/목표, 도감/일지, 튜토리얼, 업적 및 로그',
  },
  {
    id: 'modals-overlays',
    name: '모달 · 팝업 & 오버레이',
    nameEn: 'Modals & Overlays',
    description: '확인 대화상자, 상세 비교, 토스트/배너 알림, 인게임 문서 및 입력창',
  },
  {
    id: 'online-live',
    name: '온라인 & 라이브',
    nameEn: 'Online & Live',
    description: '로비/매치메이킹, 스코어보드, 랭킹, 소셜, 채팅 및 라이브 스토어',
  },
  {
    id: 'custom',
    name: '커스텀 화면',
    nameEn: 'Custom',
    description: '카탈로그에 없는 프로젝트 전용 화면',
  },
];

export const SCREEN_LAYER_LABELS: Record<ScreenLayer, string> = {
  menu: '전체 화면 / 메뉴',
  hud: '인게임 HUD',
  modal: '모달 / 팝업',
  overlay: '오버레이',
  dialogue: '대화 / 컷신',
  cutin: '연출 / 컷인',
};

/** Game UI Database 7-category neutral screen catalog (~50 types) */
export const GAME_UI_SCREEN_CATALOG: ScreenCatalogEntry[] = [
  // 1. Title & System (9)
  {
    id: 'boot-splash',
    name: '부트 / 스플래시',
    nameEn: 'Boot / Splash',
    category: 'title-system',
    defaultLayer: 'menu',
    summary: '개발사·퍼블리셔 로고, 광과민성·자동저장 안내 화면',
  },
  {
    id: 'title-screen',
    name: '타이틀 화면',
    nameEn: 'Title Screen',
    category: 'title-system',
    defaultLayer: 'menu',
    summary: '게임 로고와 Press Any Button 진입 화면',
  },
  {
    id: 'main-menu',
    name: '메인 메뉴',
    nameEn: 'Main Menu',
    category: 'title-system',
    defaultLayer: 'menu',
    summary: '새 게임, 이어하기, 설정, 종료 등 최상위 메뉴',
  },
  {
    id: 'save-load',
    name: '저장 / 불러오기',
    nameEn: 'Save / Load',
    category: 'title-system',
    defaultLayer: 'menu',
    summary: '세이브 슬롯 목록, 썸네일, 플레이 타임 및 덮어쓰기',
  },
  {
    id: 'profile-account',
    name: '프로필 / 계정 선택',
    nameEn: 'Profile / Account',
    category: 'title-system',
    defaultLayer: 'menu',
    summary: '사용자 프로필 전환, 계정 연동 및 로그인 상태',
  },
  {
    id: 'settings-options',
    name: '환경설정',
    nameEn: 'Settings / Options',
    category: 'title-system',
    defaultLayer: 'menu',
    summary: '그래픽, 오디오, 게임플레이, 언어, 접근성 옵션',
  },
  {
    id: 'controls-keybindings',
    name: '조작법 / 키 설정',
    nameEn: 'Controls / Keybindings',
    category: 'title-system',
    defaultLayer: 'menu',
    summary: '키보드·마우스·게임패드 레이아웃 및 키 리바인딩',
  },
  {
    id: 'credits',
    name: '크레딧',
    nameEn: 'Credits',
    category: 'title-system',
    defaultLayer: 'menu',
    summary: '제작진 스크롤 및 스킵 안내',
  },
  {
    id: 'extras-gallery',
    name: '갤러리 / 엑스트라',
    nameEn: 'Extras / Gallery',
    category: 'title-system',
    defaultLayer: 'menu',
    summary: '아트워크, 사운드 테스트, 컷신·리플레이 보관함',
  },

  // 2. Game States (10)
  {
    id: 'loading-screen',
    name: '로딩 화면',
    nameEn: 'Loading Screen',
    category: 'game-states',
    defaultLayer: 'overlay',
    summary: '진행률 표시, 로딩 팁, 지역·스테이지 전환 화면',
  },
  {
    id: 'mode-difficulty-select',
    name: '모드 / 난이도 선택',
    nameEn: 'Mode / Difficulty Select',
    category: 'game-states',
    defaultLayer: 'menu',
    summary: '플레이 모드, 규칙 변형 및 난이도 비교 선택',
  },
  {
    id: 'stage-level-select',
    name: '스테이지 / 챕터 선택',
    nameEn: 'Stage / Level Select',
    category: 'game-states',
    defaultLayer: 'menu',
    summary: '챕터, 스테이지, 미션 목록 및 클리어 등급',
  },
  {
    id: 'character-class-select',
    name: '캐릭터 / 클래스 선택',
    nameEn: 'Character / Class Select',
    category: 'game-states',
    defaultLayer: 'menu',
    summary: '플레이어블 캐릭터·직업 목록 및 역할 요약',
  },
  {
    id: 'character-creator',
    name: '캐릭터 생성 / 커스터마이징',
    nameEn: 'Character Creator',
    category: 'game-states',
    defaultLayer: 'menu',
    summary: '외형, 색상, 프리셋, 이름 및 초기 특성 편집',
  },
  {
    id: 'pause-menu',
    name: '일시정지 메뉴',
    nameEn: 'Pause Menu',
    category: 'game-states',
    defaultLayer: 'overlay',
    summary: '플레이 중 일시정지, 재개, 재시작, 설정 및 메인 복귀',
  },
  {
    id: 'victory-summary',
    name: '승리 / 클리어 정산',
    nameEn: 'Victory / Summary',
    category: 'game-states',
    defaultLayer: 'menu',
    summary: '스테이지 클리어 점수, 등급, 통계 및 획득 보상 요약',
  },
  {
    id: 'game-over-defeat',
    name: '게임 오버 / 실패',
    nameEn: 'Game Over / Defeat',
    category: 'game-states',
    defaultLayer: 'overlay',
    summary: '실패 연출, 원인 요약, 체크포인트 재시도 및 포기',
  },
  {
    id: 'unlock-reward-reveal',
    name: '해금 / 보상 획득',
    nameEn: 'Unlock / Reward Reveal',
    category: 'game-states',
    defaultLayer: 'overlay',
    summary: '신규 요소 해금, 보상 선택 또는 획득 연출 화면',
  },
  {
    id: 'photo-mode',
    name: '포토 모드',
    nameEn: 'Photo Mode',
    category: 'game-states',
    defaultLayer: 'hud',
    summary: '카메라 화각, 심도, 필터, 프레임 및 UI 숨기기 컨트롤',
  },

  // 3. Gameplay & HUD (7)
  {
    id: 'main-gameplay-hud',
    name: '메인 게임플레이 HUD',
    nameEn: 'Main Gameplay HUD',
    category: 'gameplay-hud',
    defaultLayer: 'hud',
    summary: '핵심 상태, 자원, 목표, 미니맵 등 상시 인게임 HUD',
  },
  {
    id: 'combat-action-hud',
    name: '전투 / 액션 HUD',
    nameEn: 'Combat / Action HUD',
    category: 'gameplay-hud',
    defaultLayer: 'hud',
    summary: '교전 중 상태 게이지, 쿨다운, 타깃 정보 및 플로팅 피드백',
  },
  {
    id: 'vehicle-racing-hud',
    name: '탑승물 / 레이싱 HUD',
    nameEn: 'Vehicle / Racing HUD',
    category: 'gameplay-hud',
    defaultLayer: 'hud',
    summary: '속도계, 랩 타임, 순위, 부스트, 고도·계기판 HUD',
  },
  {
    id: 'dialogue-cutscene',
    name: '대화 / 컷신',
    nameEn: 'Dialogue / Cutscene',
    category: 'gameplay-hud',
    defaultLayer: 'dialogue',
    summary: '화자 초상, 대사창, 분기 선택지, 자동/스킵/로그 컨트롤',
  },
  {
    id: 'radial-quick-wheel',
    name: '래디얼 / 퀵 휠',
    nameEn: 'Radial / Quick Wheel',
    category: 'gameplay-hud',
    defaultLayer: 'overlay',
    summary: '원형 빠른 선택 메뉴, 도구·스킬·이모트 휠',
  },
  {
    id: 'contextual-prompts',
    name: '상호작용 프롬프트 / QTE',
    nameEn: 'Contextual Prompts / QTE',
    category: 'gameplay-hud',
    defaultLayer: 'hud',
    summary: '오브젝트 상호작용 키 가이드, 홀드/타이밍 입력 프롬프트',
  },
  {
    id: 'minigame-puzzle-hud',
    name: '미니게임 / 퍼즐 오버레이',
    nameEn: 'Minigame / Puzzle Overlay',
    category: 'gameplay-hud',
    defaultLayer: 'overlay',
    summary: '해킹, 자물쇠 따기, 퍼즐 등 특수 인게임 오버레이',
  },

  // 4. Stats & Resources (7)
  {
    id: 'inventory-equipment',
    name: '인벤토리 / 장비',
    nameEn: 'Inventory / Equipment',
    category: 'stats-resources',
    defaultLayer: 'menu',
    summary: '아이템 그리드/리스트, 장착 슬롯, 필터 및 상세 정보',
  },
  {
    id: 'loadout-party-deck',
    name: '로드아웃 / 편성 / 덱',
    nameEn: 'Loadout / Party / Deck',
    category: 'stats-resources',
    defaultLayer: 'menu',
    summary: '출전 슬롯 편성, 장비 프리셋, 카드/유닛 덱 구성',
  },
  {
    id: 'character-stats',
    name: '스탯 / 상태 정보',
    nameEn: 'Character Stats / Status',
    category: 'stats-resources',
    defaultLayer: 'menu',
    summary: '능력치 요약, 저항/버프/디버프 및 레벨 진행도',
  },
  {
    id: 'skill-tree-upgrades',
    name: '스킬 트리 / 업그레이드',
    nameEn: 'Skill Tree / Upgrades',
    category: 'stats-resources',
    defaultLayer: 'menu',
    summary: '노드 그래프·트리형 성장, 기술 연구 및 특성 투자',
  },
  {
    id: 'crafting-forge',
    name: '제작 / 강화 / 조합',
    nameEn: 'Crafting / Forge',
    category: 'stats-resources',
    defaultLayer: 'menu',
    summary: '레시피 목록, 재료 요구량, 결과 미리보기 및 제작 실행',
  },
  {
    id: 'shop-vendor',
    name: '상점 / 거래',
    nameEn: 'Shop / Vendor',
    category: 'stats-resources',
    defaultLayer: 'menu',
    summary: '구매·판매 탭, 보유 재화, 수량 선택 및 품목 비교',
  },
  {
    id: 'build-management',
    name: '건설 / 배치 / 경영 패널',
    nameEn: 'Build / Management',
    category: 'stats-resources',
    defaultLayer: 'hud',
    summary: '구조물 카탈로그, 자원 수급, 생산·배치 도구 모음',
  },

  // 5. Information (6)
  {
    id: 'world-area-map',
    name: '월드맵 / 지역 지도',
    nameEn: 'World / Area Map',
    category: 'information',
    defaultLayer: 'menu',
    summary: '확대/축소 지도, 마커 필터, 범례 및 빠른 이동',
  },
  {
    id: 'quest-objectives',
    name: '퀘스트 / 미션 / 목표',
    nameEn: 'Quest / Objectives',
    category: 'information',
    defaultLayer: 'menu',
    summary: '진행 중·완료 목표 목록, 추적 토글 및 보상 안내',
  },
  {
    id: 'codex-journal',
    name: '도감 / 백과 / 일지',
    nameEn: 'Codex / Compendium / Journal',
    category: 'information',
    defaultLayer: 'menu',
    summary: '수집 항목, 세계관 기록, 인물/생물/아이템 백과',
  },
  {
    id: 'tutorial-help',
    name: '튜토리얼 / 도움말',
    nameEn: 'Tutorial / How to Play',
    category: 'information',
    defaultLayer: 'modal',
    summary: '핵심 규칙 안내, 단계별 가이드 및 조작 설명 카드',
  },
  {
    id: 'achievements-trophies',
    name: '업적 / 트로피',
    nameEn: 'Achievements / Trophies',
    category: 'information',
    defaultLayer: 'menu',
    summary: '달성률, 조건별 업적 목록 및 해금 보상',
  },
  {
    id: 'activity-dialogue-log',
    name: '대화 · 행동 기록',
    nameEn: 'Activity / Dialogue Log',
    category: 'information',
    defaultLayer: 'overlay',
    summary: '지나간 대사, 전투/시스템 이벤트 히스토리 목록',
  },

  // 6. Modals & Overlays (5)
  {
    id: 'confirmation-alert-modal',
    name: '확인 / 경고 모달',
    nameEn: 'Confirmation / Alert Dialog',
    category: 'modals-overlays',
    defaultLayer: 'modal',
    summary: '되돌릴 수 없는 작업 확인, 오류/시스템 경고 팝업',
  },
  {
    id: 'detail-comparison-popup',
    name: '상세 보기 / 비교 팝업',
    nameEn: 'Detail / Comparison Inspection',
    category: 'modals-overlays',
    defaultLayer: 'modal',
    summary: '아이템·스킬·유닛 상세 정보 및 현재 장착 항목 비교',
  },
  {
    id: 'notification-toast-banner',
    name: '토스트 알림 / 배너',
    nameEn: 'Notification / Toast / Banner',
    category: 'modals-overlays',
    defaultLayer: 'cutin',
    summary: '상태 알림, 지역 진입 배너, 획득/달성 토스트',
  },
  {
    id: 'ingame-document-mail',
    name: '인게임 문서 / 쪽지 / 우편함',
    nameEn: 'In-Game Document / Mail',
    category: 'modals-overlays',
    defaultLayer: 'modal',
    summary: '편지, 책, 단말기 기록 읽기 및 우편 수령',
  },
  {
    id: 'text-input-naming-modal',
    name: '이름 / 텍스트 입력 모달',
    nameEn: 'Text Input / Naming Modal',
    category: 'modals-overlays',
    defaultLayer: 'modal',
    summary: '캐릭터·세이브·방 이름 입력 및 유효성 검증 모달',
  },

  // 7. Online & Live (7)
  {
    id: 'lobby-matchmaking',
    name: '로비 / 매치메이킹',
    nameEn: 'Lobby / Matchmaking',
    category: 'online-live',
    defaultLayer: 'menu',
    summary: '대기열, 방 목록, 참가자 준비 상태 및 모드 선택',
  },
  {
    id: 'scoreboard-match-results',
    name: '스코어보드 / 매치 결과표',
    nameEn: 'Scoreboard / Match Results',
    category: 'online-live',
    defaultLayer: 'overlay',
    summary: '팀·플레이어별 실시간 점수, 지표 및 매치 결산표',
  },
  {
    id: 'leaderboard-rankings',
    name: '리더보드 / 랭킹',
    nameEn: 'Leaderboard / Rankings',
    category: 'online-live',
    defaultLayer: 'menu',
    summary: '전체·친구·시즌별 순위표 및 내 순위 하이라이트',
  },
  {
    id: 'friends-social-guild',
    name: '친구 / 파티 / 길드',
    nameEn: 'Friends / Social / Guild',
    category: 'online-live',
    defaultLayer: 'menu',
    summary: '접속 상태, 초대, 파티 관리 및 길드/클랜 목록',
  },
  {
    id: 'chat-voice-emote',
    name: '채팅 / 보이스 / 이모트',
    nameEn: 'Chat / Voice / Emote',
    category: 'online-live',
    defaultLayer: 'overlay',
    summary: '채널 탭 채팅, 음성 참여 표시, 퀵 핑 및 이모트',
  },
  {
    id: 'live-store-season-pass',
    name: '라이브 스토어 / 시즌 패스',
    nameEn: 'Live Store / Season Pass',
    category: 'online-live',
    defaultLayer: 'menu',
    summary: '기간 한정 상품, 이벤트, 패스 단계별 보상 트랙',
  },
  {
    id: 'news-patch-inbox',
    name: '공지 / 패치노트 / 수신함',
    nameEn: 'News / Patch Notes / Inbox',
    category: 'online-live',
    defaultLayer: 'modal',
    summary: '업데이트 소식, 이벤트 배너, 운영 공지 및 보상 수령',
  },
];

const CATALOG_MAP = new Map<string, ScreenCatalogEntry>(
  GAME_UI_SCREEN_CATALOG.map((entry) => [entry.id, entry])
);

const CATEGORY_MAP = new Map<ScreenCatalogCategoryId, ScreenCatalogCategoryMeta>(
  SCREEN_CATALOG_CATEGORIES.map((meta) => [meta.id, meta])
);

export function findCatalogScreen(catalogId: string): ScreenCatalogEntry | undefined {
  return CATALOG_MAP.get(catalogId);
}

export function getScreenCategoryMeta(category: ScreenCategory): ScreenCatalogCategoryMeta {
  const normalized = normalizeScreenCategory(category);
  return CATEGORY_MAP.get(normalized) ?? SCREEN_CATALOG_CATEGORIES[SCREEN_CATALOG_CATEGORIES.length - 1]!;
}

export function normalizeScreenCategory(category: ScreenCategory | string | undefined): ScreenCatalogCategoryId {
  switch (category) {
    case 'title-system':
    case 'game-states':
    case 'gameplay-hud':
    case 'stats-resources':
    case 'information':
    case 'modals-overlays':
    case 'online-live':
    case 'custom':
      return category;
    case 'lobby-flow':
    case 'system':
      return 'title-system';
    case 'combat-hud':
    case 'card-tactical':
      return 'gameplay-hud';
    case 'inventory-craft':
      return 'stats-resources';
    case 'loot-draft':
      return 'game-states';
    case 'narrative-world':
      return 'information';
    default:
      return 'custom';
  }
}

/** Generates a clean kebab-case screen ID matching ^[a-z0-9-]+$ without colliding with existingIds */
export function slugifyScreenId(
  name: string,
  existingIds: Set<string>,
  fallbackPrefix = 'custom-screen'
): string {
  const ascii = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const base = ascii || fallbackPrefix;
  if (!existingIds.has(base)) return base;
  let idx = 2;
  while (existingIds.has(`${base}-${idx}`)) idx += 1;
  return `${base}-${idx}`;
}

export function createPlannedScreenFromCatalog(
  catalogId: string,
  existingIds: Set<string>,
  customName?: string,
  notes?: string
): PlannedScreenSpec {
  const entry = findCatalogScreen(catalogId);
  if (!entry) {
    return createCustomPlannedScreen(
      { name: customName?.trim() || catalogId, category: 'custom', layer: 'menu', notes },
      existingIds
    );
  }
  const id = existingIds.has(entry.id)
    ? slugifyScreenId(customName?.trim() || entry.id, existingIds, entry.id)
    : entry.id;
  return {
    id,
    name: customName?.trim() || entry.name,
    catalogId: entry.id,
    category: entry.category,
    layer: entry.defaultLayer,
    ...(notes?.trim() ? { notes: notes.trim() } : {}),
  };
}

export function createCustomPlannedScreen(
  input: {
    name: string;
    category?: ScreenCatalogCategoryId;
    layer?: ScreenLayer;
    notes?: string;
    id?: string;
  },
  existingIds: Set<string>
): PlannedScreenSpec {
  const trimmedName = input.name.trim() || '새 커스텀 화면';
  const id = input.id
    ? slugifyScreenId(input.id, existingIds, 'custom-screen')
    : slugifyScreenId(trimmedName, existingIds, 'custom-screen');
  return {
    id,
    name: trimmedName,
    catalogId: 'custom',
    category: input.category ?? 'custom',
    layer: input.layer ?? 'menu',
    ...(input.notes?.trim() ? { notes: input.notes.trim() } : {}),
  };
}

/**
 * Resolves the authoritative project screen list.
 * Reads `spec.plannedScreens`, and preserves any authored workspace screen referenced in `selectedScreens`.
 */
export function getProjectPlannedScreens(
  spec: ProjectCompositionSpec,
  registry?: GdtRegistry
): PlannedScreenSpec[] {
  const result: PlannedScreenSpec[] = [];
  const seen = new Set<string>();

  for (const item of spec.plannedScreens ?? []) {
    if (!item?.id || seen.has(item.id)) continue;
    seen.add(item.id);
    result.push({
      id: item.id,
      name: item.name || item.id,
      catalogId: item.catalogId || 'custom',
      category: normalizeScreenCategory(item.category),
      layer: item.layer || 'menu',
      ...(item.notes ? { notes: item.notes } : {}),
      ...(item.sceneBackdrop ? { sceneBackdrop: true } : {}),
    });
  }

  // Back-compat: if a workspace screen exists in selectedScreens without a plannedScreens record, include it
  for (const id of spec.selectedScreens ?? []) {
    if (seen.has(id)) continue;
    const authored = registry?.screens[id];
    const catalog = findCatalogScreen(id);
    if (!authored && !catalog) continue;
    seen.add(id);
    result.push({
      id,
      name: authored?.name ?? catalog?.name ?? id,
      catalogId: catalog?.id ?? 'custom',
      category: authored ? normalizeScreenCategory(authored.category) : (catalog?.category ?? 'custom'),
      layer: authored?.layer ?? catalog?.defaultLayer ?? 'menu',
    });
  }

  return result;
}

export function syncProjectPlannedScreens(
  spec: ProjectCompositionSpec,
  nextScreens: PlannedScreenSpec[]
): void {
  spec.plannedScreens = nextScreens;
  spec.selectedScreens = nextScreens.map((s) => s.id);
}

/** Portable screen IDs must also be usable as file names on Windows. */
export function portableScreenId(id: string): string {
  if (!/^[a-z0-9][a-z0-9-]{0,127}$/.test(id || '') || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(id)) {
    throw new Error('화면 ID는 영문 소문자와 숫자, 하이픈으로 작성하고 Windows 예약 이름을 피하세요.');
  }
  return id;
}

/** Replace the plan, preserving existing metadata, including screens awaiting their first mockup. */
export function setScreenPlan(spec: ProjectCompositionSpec, registry: GdtRegistry, ids: string[]): void {
  const existing = new Map(getProjectPlannedScreens(spec, registry).map((p) => [p.id, p]));
  const next = [...new Set(ids.map((id) => id.trim()))].map((id) => {
    portableScreenId(id);
    const screen = registry.screens[id];
    return existing.get(id) ?? (screen ? {
      id, name: screen.name, catalogId: findCatalogScreen(id)?.id ?? 'custom',
      category: normalizeScreenCategory(screen.category), layer: screen.layer,
    } : { ...createPlannedScreenFromCatalog(id, new Set()), id });
  });
  syncProjectPlannedScreens(spec, next);
}

/** Screens registered in the project that do not yet have an authored mockup in gdt-workspace/screens/ */
export function getPendingScreens(
  spec: ProjectCompositionSpec,
  registry: GdtRegistry
): PlannedScreenSpec[] {
  return getProjectPlannedScreens(spec, registry).filter((plan) => !registry.screens[plan.id]);
}

/** Screens registered in the project that have an authored ScreenSpec ready to preview */
export function getReadyScreens(
  spec: ProjectCompositionSpec,
  registry: GdtRegistry
): Array<{ plan: PlannedScreenSpec; screen: ScreenSpec }> {
  const out: Array<{ plan: PlannedScreenSpec; screen: ScreenSpec }> = [];
  for (const plan of getProjectPlannedScreens(spec, registry)) {
    const screen = registry.screens[plan.id];
    if (screen) out.push({ plan, screen });
  }
  return out;
}
