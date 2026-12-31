# Game Design Tokens

> 전 장르 게임의 디자인 토큰과 고퀄리티 시청각 연출 규약(Game Juice)을 축적하고, **웹 GUI 스튜디오**와 **AI Agent(Skill · MCP · CLI)** 양쪽에서 스타일 조합 · UI 화면 목업 구성 · 엔진 중립 구현 가이드 출력을 수행할 수 있는 오픈소스 프로젝트. (엔진 어댑터는 범위 밖 — 10절)

- 프로젝트 이름(가칭): Game Design Tokens
- 문서 성격: 기획 및 아키텍처 설계 문서 (v2)
- 출발점: [ProjectJ 웹 프로토타입](https://github.com/Imeamangryang/ProjectJ/tree/main/web)의 디자인 시스템

---

## 1. 프로젝트 배경

AI를 활용해 게임 UI를 개발하거나 디자이너 없이 소규모로 게임을 제작할 때, 매번 백지에서 UI와 연출을 생성하면 화면마다 스타일이 따로 놀고 결과물이 밋밋한 웹 앱처럼 보이는 문제가 반복된다.

일반적인 디자인 시스템과 토큰은 웹·앱의 색상, 여백, 서체, 테두리, 기본 상태 전환에 머무른다. 반면 **게임 UI와 프레젠테이션**의 품질을 결정짓는 핵심은 게임 상태를 플레이어에게 전달하는 **시청각적 연출과 손맛(Game Feel / Juice)**에 있다.

- 아이템 등급은 색상 하나가 아니라 **예고 흔들림 → 개봉 섬광 → 후광과 입자 → 등급별 효과음**의 안무로 완성된다.
- 체력 감소(지연 잔상 바), 치명타, 실드 파쇄, 보스 경보, 로그라이크 3택 카드 등장, 리듬 판정, 신규 지역 발견 타이틀 등 **장르를 불문하고 반복 등장하는 고퀄리티 연출 공식**이 존재한다.
- 또한 게임 엔진(Godot, Unreal, Unity) 안에서 처음부터 UI 스타일과 연출 시행착오를 겪는 비용이 매우 크다.

따라서 본 프로젝트는 다음 네 가지 문제를 한 번에 해결하고자 한다.

1. **범용 고퀄리티 디자인·연출 표준화**: 거의 모든 게임 장르에서 쓸 수 있는 디자인 토큰과 상용 게임 수준의 상황별 연출 레시피를 플랫폼 독립 데이터로 체계화한다.
2. **프리셋 기반 스타일 & 화면 목업 조립**: 디자인 토큰 시안 스타일을 고르고 필요한 게임 화면(로비, 인벤토리, HUD, 보상창 등)을 선택해 즉시 일관된 UI 목업을 구성한다.
3. **GUI + AI 양방향 커스터마이징**: 시각적 GUI 스튜디오로 조작할 뿐 아니라 AI를 연결해 토큰·스타일·화면 목업을 자유롭게 변형한다.
4. **Agent-First 개방성 및 게임 엔진 연결**: [Patch.gg](https://patch.gg/) 생태계처럼 별도 GUI 프로그램을 켜지 않더라도 **Agent Skill · MCP · CLI**만으로 외부 에이전트가 디자인 조합과 화면 규약을 직접 가져가 실제 게임 엔진에 구현할 수 있게 한다.

---

## 2. 프로젝트 목표 및 핵심 워크플로

### 2.1 핵심 목표

- 거의 모든 게임 장르를 포괄하는 디자인 토큰과 고퀄리티 상황별 연출 규약(Feedback / Situation Recipe)을 축적한다.
- 플랫폼에 종속되지 않는 JSON 형식으로 모든 토큰, 프리셋, 연출 레시피, 화면 구조를 관리한다.
- 사용자가 고른 시안에서 완성된 토큰 세트와 부품을 만든다.
- 게임에 들어갈 화면들을 선택해 토큰이 바인딩된 인터랙티브 UI 목업을 구성하고 AI와 함께 커스터마이징한다.
- **Single Core, Multi-Surface** 원칙에 따라 **웹 스튜디오(쇼케이스/무설치 체험)**, **경량 데스크탑 프로그램(로컬 프로젝트 직접 연동)**, 그리고 헤드리스 **CLI / Agent Skill / MCP** 인터페이스가 모두 동일한 코어를 공유하도록 설계한다.
- 완성된 목업을 **엔진 중립 구현 가이드**로 내보내, 어떤 엔진에서든 다른 사람·에이전트가 빠뜨림 없이 다시 만들 수 있게 한다. 엔진 어댑터는 만들지 않는다(10절).

### 2.2 프로젝트의 정체성

특정 엔진 전용의 무거운 UI 프레임워크를 새로 발명하는 것이 아니라, 다음 세 축이 결합된 **오픈소스 게임 프레젠테이션 생태계**를 지향한다.

- **Registry (지식 원본)**: 전 장르 디자인 토큰, 고퀄리티 연출 레시피, 절차적 사운드 파라미터, 표준 게임 UI 부품 규약의 단일 원본.
- **Studio (웹 & 데스크탑 워크벤치)**: 시안 선택 → 게임 화면 목업 조립 → 실시간 연출·음향 검수 및 로컬 파일 기반 AI 협업을 수행하는 **웹 앱 및 경량 네이티브 데스크탑 프로그램**.
- **Agent Interface (에이전트 네이티브 도구)**: GUI 없이도 외부 코딩 에이전트가 탐색·조합·목업 생성·검증·구현 가이드 출력을 수행할 수 있는 Skill, CLI, MCP 인터페이스.

게임의 내부 로직(전투 공식, 확률 등)은 각 게임이 담당하고, 본 프로젝트는 발생한 상태와 콘텐츠를 플레이어에게 **어떻게 매력적이고 일관되게 전달·표현할 것인가**를 정의한다.

### 2.3 엔드투엔드 워크플로와 3가지 활용 시나리오

```mermaid
flowchart LR
    S1["1. 시안 고르기 & 토큰 생성<br/>(색 · 재질 · 모션 · 사운드)"] --> S2["2. 게임 화면 선택 & 목업 구성<br/>(로비 · HUD · 인벤토리 · 보상창)"]
    S2 --> S3["3. GUI + AI 커스터마이징<br/>(토큰 조정 · 목업 및 연출 변형)"]
    S3 --> S4["4. 구현 가이드 핸드오프<br/>(엔진 중립 · 행동표 · 검수 판정표)"]
```

사용자와 팀 성향에 따라 세 가지 진입 경로를 모두 지원한다.

1. **시나리오 A — 프로그램 없이 100% 에이전트 단독 활용 (Headless / Patch.gg 스타일)**
   - 개발자가 코딩 에이전트(Claude Code, Codex, Cursor, Antigravity 등)에 Skill 또는 MCP만 연결하고 자연어로 지시한다.
   - 에이전트가 CLI/MCP를 통해 시안 생성(`drafts`)과 선택(`pick`), 필요한 화면 및 연출 레시피 생성(`scaffold`), 규약 검증(`validate`)·성숙도 감사(`audit`)를 수행하고, 출력된 구현 가이드를 따라 대상 게임 엔진에서 구현한다.
2. **시나리오 B — 웹 GUI에서 시안 확정 후 외부 에이전트로 핸드오프**
   - 브라우저 스튜디오에서 눈과 귀로 테마·모션·사운드를 비교하며 고르고, 게임에 들어갈 화면 목업을 구성한다.
   - 출력된 핸드오프 번들의 구현 가이드(`guide/`)를 게임 엔진 프로젝트의 에이전트나 개발자에게 전달해 그대로 구현하게 한다.
3. **시나리오 C — 에이전트 초안 생성 후 로컬 GUI 스튜디오에서 검수·조정**
   - 에이전트가 프로젝트 맞춤형 토큰과 화면 목업 파일을 생성하면, 로컬 스튜디오에서 실시간 Hot-Reload로 사운드 위계·타격감·색각 보정을 확인하며 다듬는다.

### 2.4 기존 디자인 시스템과의 차이

| 분류 | 일반적인 웹·앱 디자인 토큰 | 게임 특화 디자인 토큰 & 연출 시스템 |
| --- | --- | --- |
| Color | 배경, 글자, 강조색 | 아이템 등급, 원소/속성, 진영, 상태 이상, 임계 경고 |
| Typography | 제목, 본문, 캡션 | 피해 숫자, 판정 텍스트, 보스 타이틀, 지역 발견 연출 서체 |
| Shape | 모서리 곡률, 단순 테두리 | 대각 절삭 프레임, 문양 장식, 슬롯·카드 형태 |
| Material | 그림자, 기본 투명도 | 금속, 양피지, 반투명 유리, 홀로그램, 노이즈·해치 질감 |
| Motion | 전환 시간, 단순 easing | 예고(Anticipation) → 타격(Impact) → 히트스톱 → 여운 안무 |
| Gauge & Number | 정적 진행바, 단순 텍스트 | 지연 차감 잔상 바(Lag Bar), 롤링 숫자, 자석 흡수(Fly-to-HUD) |
| Audio | 거의 다루지 않음 | 이벤트 효과음, 음량 위계, 피치 랜덤화, 연쇄 피치 상승, 덕킹 |
| VFX | 제한적 장식 | 후광, 입자, 충격파 링, 섬광, 빛 쓸기(Sheen), 디졸브 |
| Camera & Screen | 다루지 않음 | 화면 흔들림, 줌 펀치, 레터박스, 가장자리 상태 비네트 |
| Haptic | 일부 모바일 진동 | 타격·경고·차징 단계별 진동 강도 및 패턴 |
| Interaction | 호버, 선택, 비활성 | 게임패드 포커스 커서, 길게 눌러 확정, 쿨다운, 잠금, 거절 흔들림 |
| Screen Pattern | 입력 폼, 대시보드 | 타이틀/로비, 전투 HUD, 인벤토리, 3택 증강, 보상 개봉, 대사창 |

---

## 3. 개발 접근 방식

1. **Agent-First Headless Core 우선 설계**
   - 웹 GUI 전용 로직을 먼저 짜지 않는다. 프리셋 탐색, 토큰 합성, 화면 목업 스캐폴딩, 유효성 검증, 구현 가이드 출력을 독립된 코어 모듈 겸 CLI로 먼저 구축하고, 웹 GUI와 Skill/MCP가 이를 공유하게 만든다.
2. **검증된 출발점에서 전 장르로 확장 (Bottom-up → Modular Expansion)**
   - 이미 동작이 검증된 `ProjectJ`의 두 테마(`Graphite`, `Frost`)와 보상·음향·모션 규칙을 플랫폼 독립 JSON으로 분리해 코어 규격을 확립한 뒤, 장르별 상황 팩과 추가 테마로 넓혀간다.
3. **자체 엔진 런타임 재발명 지양**
   - 모든 게임 엔진 위에 독자적인 무거운 UI 프레임워크를 덮어씌우지 않고, 엔진 변환기(어댑터)도 만들지 않는다. 공통 JSON 데이터는 **엔진 중립 구현 가이드**를 통해 각 엔진의 고유 UI·파티클·애니메이션 시스템에서 다시 구현된다.

---

## 4. 출발점 분석: ProjectJ 디자인 시스템

### 4.1 관련 파일

| 파일 | 역할 |
| --- | --- |
| [web/ui/tokens.js](https://github.com/Imeamangryang/ProjectJ/blob/main/web/ui/tokens.js) | 공통 토큰, 테마별 토큰, 접근성, 음향, 모션 및 보상 규칙 |
| [web/ui/ds.css](https://github.com/Imeamangryang/ProjectJ/blob/main/web/ui/ds.css) | 토큰을 이용하는 UI 컴포넌트와 화면 스타일 |
| [web/README.md](https://github.com/Imeamangryang/ProjectJ/blob/main/web/README.md) | 디자인 시스템과 웹 프로토타입의 통합 방식 |
| `Docs/기획/design/tokens.js` | 웹 사본의 원본으로 명시된 디자인 토큰 파일 |
| `web/tools/sync-design.js` | 디자인 파일 및 목업을 웹 프로젝트에 동기화하는 도구 |

새로운 Registry로 데이터를 이전할 때에도 **단일 데이터 원본(JSON)**과 **플랫폼별 생성 결과물**의 단방향 관계를 엄격히 유지한다.

### 4.2 기존 디자인 시스템에서 검증된 자산

- 공통 토큰(`shared`)과 테마별 토큰(`variants`)의 완전한 키 대칭 구조 (동일 마크업에 토큰만 교체하여 테마 전환)
- 재질, 모서리 절삭, 표면 해치 패턴, 장식 문양, 포커스 커서 발광 및 글자 외곽선까지 토큰화
- 등급, 공격, 방어, 회피, 회복, 버프, 디버프 등 의미색 및 색각 보정(`cvd-*`) 지원
- UI 이벤트별 절차적 음향 규칙, 모션 규칙, 보상 등급별 차등 연출 정의

### 4.3 기존 토큰 유형 인벤토리

| 기존 키 또는 데이터 | 역할 | 범용 분류 |
| --- | --- | --- |
| `n-*` | 무채색 팔레트 | Foundation / Color |
| `c-*` | 배경, 표면, 텍스트, 경계선 등의 역할색 | Foundation / Color Roles |
| `sem-*` | 등급, 전투, 상태, 직업 등 의미색 | Semantic |
| `cvd-*`, `semanticOff` | 색각 보정 및 의미색 비활성 검수 | Accessibility |
| `bg-image`, `scene-image` | 배경 이미지 및 장면 표현 | Appearance / Background |
| `pattern-*` | 표면 패턴, 해치, 비활성 표현 | Appearance / Pattern |
| `mat-*` | 질감, 광택, 베벨, 내부 선 | Appearance / Material |
| `orn-*` | 구분선, 끝 장식, 모서리 장식, 일련번호 | Appearance / Ornament |
| `cur-*` | 선택 커서 형태, 간격, 발광, 움직임 | Interaction / Cursor |
| `fx-*` | 발광, 빛 쓸기, 섬광, 후광 | Effect |
| `tx-*` | 글자 외곽선, 그림자 | Appearance / Text Effect |
| `font-*`, `fw-*`, `track-*`, `case-*` | 서체, 굵기, 자간, 대소문자 | Foundation / Typography |
| `fs-*`, `lh-*` | 글자 크기 및 줄 높이 | Foundation / Typography |
| `sp-*` | 간격 | Foundation / Spacing |
| `h-*`, `hit-*`, `icon-*`, `slot`, `card-*` | 컨트롤, 클릭 영역, 아이콘, 슬롯, 카드 크기 | Foundation / Sizing |
| `cut-*`, `corner-*`, `radius-*` | 모서리 절삭 및 곡률 | Foundation / Shape |
| `bw`, `fr-*`, `glass` | 선, 프레임, 유리 효과 | Appearance / Frame |
| `elev-*`, `press-*` | 깊이 및 눌림 효과 | Appearance / Elevation |
| `knob-*`, `dot-*`, `radio-*`, `tab-*` | 컴포넌트별 형태 | Component |
| `list-*`, `menu-*`, `panel-*` | 목록, 메뉴, 패널 표현 | Component |
| `hud-*` | 전투 HUD, 게이지, 블록 재질 | Component / HUD |
| `dur-*`, `stagger`, `ease-*`, `t-*` | 지속 시간, 보간, 반복, 시차 | Motion |
| `motion-*`, `bump-*`, `shake-*` | 모션 배율, 확대, 흔들림 | Motion / Feedback / Accessibility |
| `z-*` | 레이어 순서 | Foundation / Layer |
| `ref-*`, `safe`, `grid-*`, `chrome-*` | 기준 해상도, 안전 영역, 화면 격자, 고정 영역 | Foundation / Layout |
| `setting-*`, `select-*` | 설정, 드롭다운의 표시 및 동작 규칙 | Component / Interaction |
| `ui-scale`, `text-scale`, `accessibility` | UI 배율 및 접근성 설정 | Accessibility |
| `soundRules`, `soundEvents`, 테마별 `sound` | 음향 채널, 이벤트, 음색, 음량 및 반복 제한 | Audio |
| `motionRules` | 상황별 모션 및 실행 규칙 | Recipe / Guidelines |
| `rewardTiers` | 등급별 보상 공개 연출 | Recipe / Feedback |
| `states` | 상호작용 및 게임 상태 목록 | Interaction |
| `format` | 숫자 표기 규칙 및 함수 | Formatting |
| `roles`, `semRoles`, `categories` | 토큰 설명, 의미, 분류 | Metadata / Documentation |

### 4.4 초기 기본 테마 2종

- **Graphite Operation**: 차가운 흑연색 전술 단말 콘셉트. 대각 모서리 절삭, 눈금·사선 해치·일련번호 장식, 면 반전 선택 상태와 백색 발광 커서, 절도 있고 빠른 모션(60~480ms), 사각파 기반 디지털 블립 음향.
- **Frost Veil**: 3D 공간 위에 떠 있는 반투명 유리판 콘셉트. 미세 둥근 모서리, 얇은 선, 배경 블러와 노이즈 질감, 부드럽고 여유 있는 모션(100~700ms), 사인파·배음·잔향 기반 유리 공명 음향.

### 4.5 ProjectJ 종속 요소의 범용화 원칙

| 기존 요소 | 범용화 방향 |
| --- | --- |
| `sem-cls-knight` 등 직업 색상 | 게임별로 확장 가능한 클래스/속성 팔레트 슬롯으로 분리 |
| `sem-atk`, `sem-def`, `hud-blk-*`, `t-blk-step` | 전투 행동 의미 토큰과 퍼즐/타일 전용 컴포넌트·연출 프리셋으로 분리 |
| 고정 5단계 `rewardTiers`, `sem-r1`~`sem-r6` | 등급 단계 수(예: 4단계/5단계/6단계)를 프리셋에서 선택·재정의 가능하게 일반화 |
| `ref-w`, `ref-h` (1280×720) | 해상도 프리셋(16:9 데스크톱, 19.5:9 모바일 세로/가로, 핸드헬드 등)으로 확장 |
| CSS `var()`, `calc()`, `filter`, `clip-path` | 플랫폼 중립 참조(`{token.path}`)와 구조화된 도형·이펙트 파라미터로 변환 |
| `ms()`, `ui()`, `font()`, `format.num()` | 배율·포매팅 정책은 데이터화하고 실제 연산은 Core Resolver 및 플랫폼 Adapter가 수행 |
| SVG 노이즈 함수, Google Fonts URL | 절차적 질감 파라미터 및 에셋 매니페스트(폰트 패밀리, 라이선스, 파일 참조)로 분리 |

---

## 5. 범용 게임 디자인 토큰 분류 체계 (Taxonomy)

### 5.1 디자인 지식의 6계층

단순 값에서 출발해 완성된 화면까지 일관되게 조립될 수 있도록 6단계 계층을 둔다.

| 계층 | 역할 | 예시 |
| --- | --- | --- |
| **1. Primitive Token** | 플랫폼 중립 기본 원시 값 | 색상 팔레트, 크기 단위, 시간(ms), 베지어/스프링 곡선, 기본 파형 |
| **2. Semantic Token** | 게임 맥락의 의미 부여 | 위험, 회복, 버프, 아이템 등급, 아군/적군, 재화, 포커스 |
| **3. Game Juice Token** | 손맛을 만드는 동적 원자 규칙 | 예고 시간, 히트스톱, 지연 게이지 홀드, 피치 에스컬레이션, 흔들림 감쇠 |
| **4. UI Primitive (Component)** | 표준 게임 UI 부품 규약 | `Frame`, `Panel`, `Button`, `ItemSlot`, `StatGauge`, `Card`, `Modal` |
| **5. Situation Recipe** | 특정 게임 이벤트의 복합 시청각 안무 | 치명타, 보스 경보, 전설 보상 개봉, 3택 카드 등장, 리듬 판정, 지역 발견 |
| **6. Screen Pattern** | 표준 부품들로 조립된 게임 화면 목업 | 타이틀/로비, 전투 HUD, 인벤토리, 상점/강화, 보상 결과, 대사창, 설정 |

### 5.2 카테고리별 주요 토큰 분류

| 대분류 | 하위 분류 | 주요 요소 |
| --- | --- | --- |
| Foundation | Color / Typography / Sizing / Shape / Layout | 팔레트, 역할색, 서체·자간, 컨트롤·슬롯 크기, 절삭·곡률, 레이어, 기준 해상도·안전 영역 |
| Appearance | Material / Pattern / Frame / Elevation / Text Effect | 금속·유리·양피지·노이즈 질감, 해치 패턴, 이중 테두리·모서리 문양, 그림자·깊이, 글자 외곽선·발광 |
| Semantic | Rarity / Combat / Comparison / Resource / Faction | 등급 체계, 공격·방어·상태이상, 수치 증감, HP·MP·스태미나·재화, 아군·적군·중립 |
| Interaction | Input States / Game States / Cursor & Focus | 호버·누름·선택·비활성, 잠금·신규·수령가능·쿨다운·차징, 게임패드 포커스 커서·키 가이드 |
| Component | General UI / Game UI Primitives | 버튼·탭·토글·슬라이더·드롭다운·툴팁, 아이템 슬롯·장비 카드·게이지·미니맵 프레임·배지 |
| Motion & Juice | Timing / Choreography / Gauge Dynamics | duration·easing·spring·stagger, 예고·임팩트·히트스톱·여운, 지연 잔상 바·롤링 카운터 |
| Effect | UI VFX & Screen Effects | 발광, 섬광, 후광, 입자, 충격파 링, 빛 쓸기(Sheen), 디졸브, 가장자리 비네트, 레터박스 |
| Audio | Sound / Envelope / Escalation | 이벤트 큐, 합성 파형/샘플 참조, 음량 위계, 미세 피치 변주, 연쇄 피치 상승, 덕킹 |
| Accessibility | Visual / Motion / Cognitive | UI·텍스트 배율, 색각 이상 보정 팔레트, 모션 감소, 화면 흔들림·섬광 강도 제한 |
| Formatting | Numeric / Time / Localization | 큰 숫자 축약(`1.2M`), 피해량 표기, 쿨다운 소수점 규칙, 다국어 줄바꿈·자간 보정 |

---

## 6. 전 장르 고퀄리티 연출 체계 (Game Juice & Situation Packs)

특정 장르에만 머무르지 않고 거의 모든 게임에서 상용 수준의 피드백을 즉시 구현할 수 있도록, **원자 단위의 손맛 토큰**과 **장르 모듈형 상황 레시피**를 분리하여 축적한다.

### 6.1 1층: 고퀄리티 손맛(Game Juice) 원자 토큰

아마추어 UI와 상용 게임 연출의 차이를 만드는 디테일을 표준 파라미터화한다.

- **4단 모션 안무 (4-Stage Choreography)**
  - `anticipation` (예고: 개봉·타격 직전 수축, 미세 떨림, 기 모으기)
  - `impact` (임팩트: 순간 스케일 펌핑, 화이트/컬러 섬광, 타격 사운드)
  - `hitstop` (정지감: 강한 타격이나 결정적 순간의 프레임 홀드 / 타임스케일 감속)
  - `followThrough` (여운: 탄성 오버슈트 안착, 후광 잔류, 파티클 감쇠)
- **게이지 및 수치 역학 (Gauge & Number Dynamics)**
  - `lagBar`: 체력·자원 차감 시 즉시 깎이는 현재 값과 잠깐 멈췄다가(`holdMs`) 뒤따라 줄어드는 잔상 막대의 시간·색상·보간 규칙
  - `healPreview` / `costPreview`: 회복 예정량이나 스킬 소모 예정량 점멸 표시
  - `rollingNumber` & `flyToHud`: 점수·재화 증감 시 자릿수 회전 속도, 대량 획득 시 스케일 강조, 재화 아이콘이 HUD로 날아가 꽂힐 때의 스태거와 도착 바운스
- **청각 피드백 디테일 (Audio Juice)**
  - `pitchJitter`: 반복 타격·클릭·타이핑 시 기계적 피로를 없애는 미세 랜덤 피치 폭(예: `±0.04`)
  - `pitchEscalation`: 퍼즐 연쇄, 콤보, 연속 아이템 개봉 시 단계마다 반음/온음씩 고조되는 상승 폭과 상한선
  - `ducking` & `cooldownMs`: 주요 연출 발생 시 하위 채널 음량을 일시 감쇠시키고, 동시 다발 사운드 폭주를 막는 최소 재발화 간격
- **고급 마이크로 인터랙션**
  - `holdToConfirm`: 중요 결정(분해, 초기화, 구매) 시 차오르는 프로그레스 링 + 고조되는 차징음 + 완료 임팩트 / 중도 취소 감쇠
  - `rejectFeedback`: 재화 부족·쿨다운·잠금 상태에서 클릭 시 가로 감쇠 진동(`rejectShake`) + 불협/둔탁 효과음 + 원인 텍스트 강조
  - `readyFlash`: 스킬 쿨다운 완료나 게이지 완충 순간의 테두리 빛 쓸기(`sheenSweep`) 및 알림음

### 6.2 2층: 전 장르 상황 카탈로그 (Modular Situation Packs)

게임에 필요한 도메인 팩만 선택하여 가져갈 수 있도록 상황별 레시피를 모듈화한다.

| 상황 팩 (Domain) | 주요 상황 레시피 (`id` 예시) | 주요 활용 장르 |
| --- | --- | --- |
| **Core UI & Flow** | 화면 전환(`flow.transition.*`), 모달 오픈/닫기, 포커스 스냅, 길게 눌러 확정(`ui.holdConfirm`), 불가 거절(`ui.reject`), 업적/시스템 토스트 | **모든 장르 공통** |
| **Combat & Survival** | 일반/약점/치명타 피해(`combat.damage.*`), HP 지연 차감, 실드 파쇄(`combat.shieldBreak`), 방향성 피격 표시, 빈사 심장박동 비네트(`combat.lowHpPulse`), 보스 등장 경보(`combat.bossWarning`) | 액션, RPG, FPS/슈터, 격투, 생존 |
| **Progression & Loot** | 등급별 보상 개봉(`reward.reveal.*`), 경험치 오버플로 및 레벨업(`prog.levelUp`), 로그라이크 **3택 증강/스킬 카드 등장·선택**(`prog.draftChoice`), 강화/합성 긴장 및 성공·실패, 랭크 승급 | RPG, 로그라이크, 수집형, 방치형, 스포츠 |
| **Card, Tile & Strategy** | 카드 드로우·부채꼴 호버·사용 슬램·소멸 디졸브(`card.*`), 타일 매치 및 연쇄 낙하(`puzzle.cascade`), 유효/무효 배치 펄스(`grid.placement`), 자원 틱 증감, 테크 해금 파동 | 덱빌딩, TCG, 퍼즐, RTS, 건설/시뮬레이션 |
| **Rhythm & Arcade** | 판정 피드백(`rhythm.judge.perfect`~`miss`), 콤보 카운터 스케일 바운스, 피버/오버드라이브 돌입(`arcade.feverEnter`), `3-2-1-GO!` 카운트다운, 최고 기록 갱신 | 리듬, 아케이드, 캐주얼, QTE, 파티 게임 |
| **Narrative & World** | **신규 지역 발견 타이틀**(`world.areaDiscovered`), 퀘스트 수락/완료 배너, 대사 타이핑 리듬 및 화자 보이스 블립(`dialog.typewriter`), 선택지 분기 긴장 타이머, 단서/도감 해금 | 어드벤처, 오픈월드, 비주얼 노벨, 추리, 스토리 RPG |

### 6.3 `[스타일 테마] × [상황 레시피]`의 교차 표현

상황 레시피는 연출의 **구조와 의미적 역할**을 정의하고, 구체적인 질감·색·속도·음색은 **선택된 테마 토큰**에서 주입받는다. 따라서 동일한 상황도 테마만 바꾸면 장르 감성에 맞게 완전히 달라진다.

| 동일 상황 레시피 | Graphite (전술 SF) | Frost (미니멀 글래스) | Dark Fantasy (고딕 판타지) | Cozy / Pop (캐주얼 아케이드) |
| --- | --- | --- | --- | --- |
| **`world.areaDiscovered`**<br/>(신규 지역 진입) | 문자열 디코딩 타이핑, 수평 스캔라인, 무전 비프음 | 넓은 자간이 좁혀지며 블러 안개 걷힘, 유리 공명음 | 양옆 금속 문양 디바이더 전개, 금빛 재 입자, 묵직한 종소리 | 탄성 팝업(`overshoot`), 리본 배너와 별 입자, 경쾌한 마림바 |
| **`combat.bossWarning`**<br/>(보스 등장 경보) | 적색 사선 해치 스크롤, 디지털 사이렌, 날카로운 글리치 | 붉은 서리 비네트 확산, 저음 유리 진동과 심박 울림 | 검붉은 화염 비네트, 룬 문양 점멸, 거대한 뿔나팔·성가대 울림 | 화면 상하단 톱니 테이프 슬라이드, 만화적 느낌표 바운스 |
| **`prog.draftChoice`**<br/>(3택 카드 선택) | 절삭 슬롯 순차 스냅 진입, 선택 시 면 반전 및 확정 블립 | 반투명 유리 카드 부유 진입, 선택 시 빛 굴절 확산, 미선택 페이드 | 양피지·금속 테두리 카드 등장, 선택 시 낙인 섬광, 미선택 연소 소멸 | 통통 튀는 부채꼴 팝업, 선택 시 컨페티 폭발 |

### 6.4 복합 연출 타임라인 예시 (`combat.critical`)

```json
{
  "id": "combat.critical",
  "pack": "combat",
  "intensity": "dramatic",
  "description": "치명타 발생 시 다층 시청각 피드백",
  "timeline": [
    { "atMs": 0, "effect": "hitstop", "durationToken": "{juice.hitstop.medium}" },
    { "atMs": 0, "effect": "floatingText", "preset": "combat.critical.text" },
    { "atMs": 0, "effect": "flash", "colorToken": "{semantic.combat.critical}", "durationToken": "{motion.duration.fast}" },
    { "atMs": 0, "effect": "audio", "event": "combat.critical", "pitchJitter": "{audio.juice.pitchJitter}" },
    { "atMs": 40, "effect": "cameraShake", "preset": "shake.impact.heavy" },
    { "atMs": 60, "effect": "particle", "preset": "burst.sparks" }
  ]
}
```

### 6.5 연출 강도의 5단계 위계

모든 이벤트가 똑같이 화려하면 피로도가 높아지고 중요 정보의 변별력이 사라진다. 레시피는 다음 5단계 위계를 기준으로 설계하며, 접근성 설정(모션 감소, 섬광/흔들림 제한)이 항상 최우선으로 적용된다.

| 단계 | 예시 상황 | 연출 밀도 기준 |
| --- | --- | --- |
| **1. Subtle** | 호버, 포커스 커서 이동, 일반 대사 타이핑 | 미세 색상·투명도 변화, 짧은 저음량 틱 |
| **2. Interactive** | 버튼 클릭, 탭 전환, 아이템 장착, 슬롯 스냅 | 즉각적인 눌림/탄성 모션, 명료한 조작음 |
| **3. Significant** | 퀘스트 완료, 희귀 아이템 획득, 스킬 해금, 판정 Perfect | 후광 또는 빛 쓸기, 배지/배너 모션, 강조 화음 |
| **4. Dramatic** | 치명타, 레벨업, 실드 파쇄, 보스 등장 경보 | 히트스톱, 화면 흔들림/비네트, 파티클, 다층 사운드 |
| **5. Climactic** | 전설 보상 개봉, 보스 토벌, 최종 승급 | 긴 예고(Anticipation) → 레터박스/전체 섬광 → 복합 후광·입자·전용 팡파르 |

---

## 7. 시안에서 토큰으로 & UI 화면 목업 시스템

### 7.1 시안에서 토큰으로

백지에서 수백 개 토큰을 일일이 지정하거나 준비된 테마를 조합하지 않는다. AI가 만든 시안 4개 중 하나를 고르면 그 모습에서 토큰과 부품을 만들고, 이후 Vibe 매크로와 개별 토큰으로 조정한다.

### 7.2 표준 게임 UI 프리미티브 (UI Primitives)

UI 목업을 제멋대로인 순수 HTML 조각으로 만들면 GUI 조작도 어렵고 게임 엔진으로 옮기기도 힘들다. 이를 해결하기 위해 **토큰과 직결된 표준 게임 UI 부품 계층**을 정의한다.

- **레이아웃·컨테이너**: `Screen`, `SafeArea`, `Frame`, `Panel`, `Modal`, `SplitView`, `ScrollGrid`, `OverlayBanner`
- **입력·내비게이션**: `Button`, `HoldButton`, `IconButton`, `TabBar`, `SegmentedToggle`, `Slider`, `Select`, `KeybindHint`, `FocusCursor`
- **게임 전용 부품**: `ItemSlot`, `EquipmentCard`, `SkillSlot` (쿨다운·키 바인딩 내장), `StatGauge` (HP/MP/실드/지연 잔상 바 내장), `CurrencyBar`, `StatusBadge`, `DialogBox`, `ChoiceList`, `RewardStage`, `FloatingTextLayer`

이 부품 계층을 두면 세 가지 이점을 동시에 얻는다.
1. **GUI 조작**: 사용자가 스튜디오에서 부품의 변형(크기, 테두리, 등급, 상태)을 인스펙터로 쉽게 제어할 수 있다.
2. **AI 일관성**: AI가 새로운 커스텀 화면을 생성·수정할 때도 표준 부품과 토큰을 조합하므로 스타일이 무너지지 않는다.
3. **게임 엔진 1:1 매핑**: 각 표준 부품이 Godot `Control`, Unreal `UMG / CommonUI`, Unity `UXML`의 어떤 위젯 구조에 대응하는지 명확히 정의할 수 있다.

### 7.3 게임 화면 선택 및 목업 스캐폴딩 (Screen Scaffolding)

사용자가 내 게임에 필요한 화면들을 선택하면 선택한 토큰 스타일과 상황 연출이 연결된 인터랙티브 화면 목업 세트를 즉시 구성해 준다.

- **기본 제공 화면 카탈로그 (예시)**:
  - `title-lobby`: 타이틀 및 메인 로비 메뉴
  - `battle-hud`: 체력/자원 게이지, 스킬 슬롯, 미니맵/웨이브 정보, 피해 숫자 및 보스 경보 시연 레이어
  - `inventory-equipment`: 그리드 슬롯, 장착 슬롯, 아이템 비교 툴팁, 등급 표시, 분해(Hold-to-Confirm)
  - `shop-upgrade`: 재화 롤링 바, 구매/불가 피드백, 강화 연출 스테이지
  - `reward-draft`: 보상 상자/전리품 개봉 화면 및 로그라이크 3택 카드 선택 화면
  - `dialogue-quest`: 화자 대사창, 선택지 분기, 퀘스트/지역 발견 배너
  - `settings`: 오디오 채널 볼륨, UI/텍스트 배율, 색각 보정, 모션·흔들림 강도 설정

### 7.4 GUI + AI 양방향 커스터마이징 (API 키 불필요 구조)

- **API 키 관리 없는 로컬 워크스페이스 연동 (초기 표준)**: 초기 버전은 스튜디오 자체에 유료 LLM API 키를 요구하지 않는다. 데스크탑 앱(또는 로컬 서버 모드)에서 프로젝트 폴더를 열면 `tokens/`, `recipes/`, `screens/`, `feedback/` 파일 변경 사항을 실시간 감시(File Watcher Hot-Reload)하여 GUI에 즉시 반영한다. 사용자는 평소 사용하는 외부 AI 코딩 에이전트(Claude Code, Antigravity, Cursor, Codex 등)로 파일을 자유롭게 수정하고, 스튜디오 GUI 슬라이더로 미세조정하며 양방향으로 협업한다.
- **내장 AI 프롬프트 연동 (향후 선택 확장)**: 필요 시 로컬 CLI 에이전트 브리지나 사용자 선택형 인터페이스를 플러그인 형태로 열어둘 수 있다.

### 7.5 타임라인 기반 차세대 피드백 모드 (Time-Scrubbable Feedback Mode)

`UE5_PMD` 프로젝트의 웹 피드백 모드(`feedback.js` — 요소 클릭 핀 고정, 상태(`act`) 연동, 필수/선택 우선순위 및 전체/개별 범위 지정, `ui-feedback.json` 저장 및 에이전트용 마크다운 내보내기)를 핵심 워크플로로 계승하되, **동적 연출 재생 중에 피드백을 잡기 어려웠던 한계**를 근본적으로 해결한다.

- **기존 피드백 모드의 연출 포착 한계**:
  1. 짧은 연출(섬광, 파티클, 데미지 팝업 등 100~400ms)이 클릭하기 전에 끝나버리거나 DOM에서 사라짐.
  2. `.flash`, `.wipe`, 파티클 캔버스 등 `pointer-events: none` 비히트 레이어나 사운드·카메라 흔들림에는 핀을 꽂을 수 없음.
  3. 이동·바운스 중인 요소를 클릭하면 좌표가 어긋나며, 몇 ms 시점의 문제인지 시간 문맥이 누락됨.
- **4대 개선 설계**:
  1. **즉시 일시정지 & 프레임 스크러버 (Freeze & Scrub)**: 연출 재생 중 단축키(`Space` / `F` / `Alt+클릭`)를 누르는 즉시 모든 모션·파티클·오디오 타임라인이 해당 프레임에 정지(Freeze)한다. 하단 미니 타임라인 바(`0ms ──●── 850ms`, `±16ms` 프레임 이동, `0.2x` 슬로모션)로 원하는 찰나를 정확히 맞춘 뒤 핀을 꽂는다.
  2. **시각 위젯 + 비시각 연출 트랙 동시 피커 (Layer & Track Picker)**: 정지된 화면 클릭 시 히트된 UI 컴포넌트뿐 아니라 **해당 시점(`atMs`)에 활성화된 연출 트랙(`flash`, `cameraShake`, `hitstop`, `particle`, `synthAudio`)**을 함께 나열해, 보이지 않는 사운드·흔들림·타이밍에도 직접 피드백을 남길 수 있게 한다.
  3. **최근 연출 리플레이 버퍼 (Instant Replay)**: 방금 지나간 연출(최근 3~5초 실행 이벤트)을 버튼 하나로 즉시 되감아 원하는 지점에 핀을 추가할 수 있다.
  4. **에이전트 직결 구조화 컨텍스트 (`ui-feedback.json` & `gdt feedback`)**: 저장되는 피드백 항목에 `screen`, `act`, `componentPath`, `priority`, `scope`에 더해 **`recipeId`, `atMs`, `phase`(`anticipation`/`impact` 등), `targetTrack`, `boundTokens`**를 자동 기록한다. 외부 에이전트는 어디를 어떻게 고쳐야 할지 추론 비용 없이 즉시 수정 후 `status: "done"` 처리할 수 있다.

---

## 8. 데이터 규격 및 작성 원칙

### 8.1 플랫폼 독립 JSON & DTCG 호환

- 모든 디자인 데이터의 단일 원본(Single Source of Truth)은 플랫폼 중립 JSON이다.
- 색상, 크기, 시간, 서체, 숫자, 베지어 곡선 등 기본 토큰은 가능한 한 [DTCG (Design Tokens Community Group)](https://www.designtokens.org/tr/2025.10/format/) 표준 타입(`$type`, `$value`, `{alias}`)을 따른다.
- 게임 특화 요소(모서리 절삭 도형, 절차적 질감, 절차적 사운드 신스 파라미터, 4단 연출 타임라인, 화면 목업 트리)는 억지로 웹 CSS 문자열에 구겨 넣지 않고 **명확한 JSON Schema를 가진 전용 확장 규격**으로 정의한다.
- **사운드 기본 규격**: 저작권이 완전히 자유롭고 실시간 변조(피치 변주·상승) 및 게임 엔진(`Unreal MetaSounds` 등) 이식에 유리하도록 **절차적 합성(Procedural Synth) 파라미터 JSON**을 기본으로 사용한다.

예시 — CSS 종속 표현을 플랫폼 중립 구조로 변환:

```json
{
  "interaction": {
    "cursor": {
      "glow": {
        "$type": "game.glow",
        "$value": {
          "radius": { "value": 4, "unit": "px" },
          "color": "{foundation.color.white}",
          "opacity": 0.55
        }
      },
      "bob": {
        "$type": "game.oscillation",
        "$value": {
          "axis": "y",
          "amplitude": { "value": 1, "unit": "px" },
          "period": { "value": 900, "unit": "ms" }
        }
      }
    }
  }
}
```

### 8.2 데이터 파일 역할 분리

| 데이터 종류 | 파일 예시 | 역할 |
| --- | --- | --- |
| **Token** | `*.tokens.json` | 원시 값, 의미 값, 컴포넌트 값 및 토큰 간 참조 |
| **Situation Recipe** | `*.recipe.json` | 게임 상황별 다층 연출 타임라인 및 절차적 사운드·이펙트 조합 |
| **Screen Spec** | `*.screen.json` | 표준 게임 UI 프리미티브로 구성된 화면 목업 구조와 바인딩된 상태·연출 |
| **Feedback Log** | `ui-feedback.json` | 화면·컴포넌트·타임라인 시점(`atMs`)·연결 토큰이 포함된 구조화 검수 피드백 |
| **Asset Manifest** | `*.assets.json` | 오픈 라이선스 폰트·텍스처·아이콘 등의 ID·경로·라이선스 메타데이터 |
| **Guidelines** | `*.md` / 정책 JSON | 디자인 의도, 사용 규칙, 안티패턴 및 플랫폼별 구현 가이드 |

### 8.3 공통 해석 규약 및 작성 원칙

- **논리 단위 기준**: `px`는 기준 해상도(예: `1280×720` 또는 선택한 해상도 프로필) 상의 논리적 UI 단위로 해석하며, 디바이스 해상도 및 `uiScale` 변환은 각 플랫폼 Adapter가 수행한다.
- **의미 중심 네이밍**: 토큰 이름은 시각적 결과(`red-500`)가 아니라 역할과 맥락(`semantic.combat.critical`, `juice.gauge.lagHold`)을 나타낸다.
- **참조 재사용과 무결성**: 동일한 의미의 값은 참조로 연결하며 순환 참조를 금지한다.
- **저작권 청결성**: 상용 게임들의 연출 타이밍과 표현 원리를 연구하되, 타 게임의 원본 아트·폰트·음원 에셋은 일절 무단 포함하지 않는다(절차적 합성 우선 + 검증된 오픈 라이선스 에셋만 사용).

---

## 9. 시스템 아키텍처 ("Single Core, Multi-Surface")

```mermaid
flowchart TD
    R["Registry (JSON)<br/>Tokens · Situation Recipes · Synth Audio · UI Primitives · Screens"]
    C["Headless Core (Lightweight TypeScript)<br/>search · compose · scaffold · validate · feedback · export"]

    R --> C

    C <--> WebStudio["Web GUI Studio (GitHub Pages)<br/>무설치 쇼케이스 · 시안 고르기 · 타임라인 피드백 · 번들 다운로드"]
    C <--> DesktopStudio["Desktop Studio App (Electron)<br/>로컬 프로젝트 열기 · 실시간 파일/피드백 감시 · 핸드오프 출력"]
    C <--> Agent["Agent-First Interface<br/>Agent Skill (SKILL.md) · CLI · MCP Server"]

    WebStudio -- "Handoff Pack / Feedback" --> Agent
    DesktopStudio <-->|"로컬 파일 & ui-feedback.json 실시간 공유"| Agent

    C --> Guide["Implementation Guide (엔진 중립)<br/>구조 · 토큰 · 상태 · 행동표 · 넘침 · 연출 · 검수 판정표"]
    C --> RefFiles["Token Value Reference Files<br/>CSS · C++ · GDScript · USS (값만)"]
    Guide -. "사람·에이전트가 가이드를 따라 구현 (GDT 범위 밖)" .-> AnyEngine["Any Engine<br/>Unreal · Godot · Unity · Web · Custom"]
```

### 9.1 Headless Core & CLI (공통 엔진)

웹 스튜디오, 데스크탑 앱, 에이전트 인터페이스가 100% 동일한 동작을 보장하도록 핵심 연산을 **경량 TypeScript 모듈 및 CLI**로 제공한다.

| 코어 연산 | 역할 | GUI (Web / Desktop) 연결 | Agent (Skill / MCP / CLI) 연결 |
| --- | --- | --- | --- |
| **`search / list`** | 상황 레시피, 화면 패턴, 토큰 탐색 | 갤러리 및 필터 UI | 장르·키워드 기반 최소 컨텍스트 검색 |
| **`compose`** | 시안의 taste, 작성된 토큰, 커스텀 오버라이드를 병합해 토큰 세트 합성 | 토큰 화면 | 별도 명령 없이 코어가 수행 |
| **`scaffold`** | 선택한 게임 화면 목록과 상황 팩으로 UI 목업 스펙 생성 | 화면 체크리스트 & 목업 뷰 | 화면별 컴포넌트 구조 및 상태 스펙 생성 |
| **`validate`** | 스키마, 참조 무결성, 명도 대비, 음량/연출 위계, 필수 키 검증 | 실시간 경고 배지 표시 | 에이전트 수정 후 자동 자체 검수(Self-check) |
| **`feedback`** | 화면·타임라인 시점(`atMs`) 기반 피드백 조회·추가·완료 처리 | 타임라인 프리즈 & 핀 오버레이 | `gdt feedback list / resolve`로 수정 항목 즉시 소화 |
| **`export / context`** | 엔진별 코드/데이터 변환 및 외부 에이전트용 핸드오프 번들 출력 | 파일 다운로드 / 로컬 폴더 직접 쓰기 | 타겟 엔진(C++ CommonUI 등) 맞춤형 컨텍스트 추출 |

### 9.2 Web & Desktop Studio (단일 UI 코드베이스, 이중 배포)

`Vite + TypeScript`로 작성된 동일한 스튜디오 프론트엔드를 **정적 웹(GitHub Pages)**과 **네이티브 데스크탑 프로그램(Electron)** 두 형태로 모두 빌드한다.
- **Web 버전**: 설치 없이 웹 브라우저에서 테마·연출·절차적 사운드·피드백 모드를 체험하고 Handoff Pack을 내려받는 오픈소스 진입점.
- **Desktop 버전**: Windows용 포터블 실행 파일(Electron)로 동작하며, 브라우저 샌드박스 제약 없이 로컬 게임 프로젝트(예: Unreal `Source/` 또는 디자인 폴더)를 직접 열어 파일을 읽고 쓰고 외부 코딩 에이전트의 수정 내역을 실시간으로 반영한다.
- **단일 시계열(Master Clock) 연출 렌더러**: 모든 모션·파티클·오디오 큐가 하나의 제어 가능한 타임라인 클럭 위에서 구동되어, 피드백 모드에서 **언제든 일시정지·프레임 단위 탐색(Scrubbing)·리플레이**가 가능하다.

### 9.3 Agent-First 연동 (Skill · CLI · MCP · Handoff Pack)

별도 프로그램을 띄우지 않고도 에이전트 생태계에서 즉시 가져다 쓸 수 있도록 투트랙으로 구성한다.

1. **Agent Skill + CLI (초기 핵심, 무설치/경량)**
   - `SKILL.md`와 CLI 스크립트만으로 에이전트가 시안 생성 → 상황 팩 조회 → 토큰 합성 → 화면 목업 생성 → 피드백 소화 → 구현 가이드 출력을 일관되게 수행한다.
2. **MCP Server (규모 확장 및 원격/로컬 쿼리)**
   - 토큰과 상황 레시피가 수천 개로 늘어나더라도 에이전트가 전체 JSON을 읽지 않고 필요한 슬라이스만 조회할 수 있도록 `get_recipe`, `scaffold_screens`, `list_feedback`, `get_engine_context`, `validate_spec` 등의 도구를 제공한다.
3. **표준 Handoff Pack 출력 구조**
   - 스튜디오 또는 CLI에서 작업을 마치면 외부 에이전트가 어떤 게임 엔진 프로젝트에서든 즉시 읽고 구현할 수 있는 자기완결적 폴더(또는 매니페스트)를 생성한다.

```text
design-handoff/
├── gdt.manifest.json      # 프로젝트 설정, 검증 결과, 토큰 성숙도 등급
├── tokens.resolved.json   # 참조 해결이 완료된 최종 디자인 토큰 세트
├── flow-graph.json        # 화면 흐름과 펼친 노드 트리
├── recipes.bundle.json    # 사용된 상황별 연출 레시피와 사운드 이벤트
├── ui-feedback.json       # 타임라인·컴포넌트 피드백 로그
├── guide/                 # 엔진 중립 구현 가이드 (README · screens/<id>.md · behavior.json)
├── exports/               # 토큰 값 참고 파일 (CSS · C++ · GDScript · USS) — 엔진 어댑터 아님
└── AGENT_HANDOFF.md       # 외부 에이전트용 요약 브리핑 (가이드 위치 · 성숙도 · 가드레일)
```

---

## 10. 구현 가이드 (엔진 어댑터 없음)

> **범위 결정 (2026-12-20)**: 엔진 이식은 프로젝트 목표에서 제외한다. GDT는 목업을 만들고, 그 목업을 다른 사람·다른 엔진에서 다시 만들 수 있도록 **엔진 중립 구현 가이드**로 내보내는 데까지 책임진다. 근거는 [ARCHITECTURE 1.6절](ARCHITECTURE.md)에 정리한 실제 이식 경험(읽을 때 빠지고, 옮길 때 달라지고, 찾을 때 놓치는 세 간격)이다.

### 10.1 기본 원칙

- **어댑터 대신 가이드**: 엔진별 위젯·레이아웃·포커스 코드를 생성하지 않는다. 같은 값을 넣어도 엔진마다 계산 방식이 달라, 생성 코드가 목업과 같다는 보장이 없기 때문이다.
- **목업에서 가이드가 저절로 나오게**: 목업이 하는 일 중 마크업에 없는 것(포커스 이동, 확정 시점, 복귀 기준, 브라우저가 대신 하던 컨트롤 동작)을 `ScreenSpec.behavior` 행동 계약으로 남긴다. 없으면 검증 경고가 나고 가이드에 "행동 정보 없음"으로 표시된다.
- **검수 기준을 함께 준다**: 허용 차이와 불합격 파손을 나눈 판정표를 가이드에 싣고, 피드백에 `defectClass`로 분류해 허용 차이에 수정 비용을 쓰지 않게 한다.

### 10.2 가이드 구성 (`gdt handoff` → `design-handoff/guide/`)

| 파일 | 내용 |
| --- | --- |
| `guide/README.md` | 화면 목록·흐름, 토큰 성숙도 기준표, 엔진에서 달라지기 쉬운 지점, 검수 판정표, 구현 진행 방식 권장 |
| `guide/screens/<id>.md` | ① 개요 ② 구조(좌표가 아닌 크기 분배 규칙) ③ 역할별 토큰 ④ 상태 ⑤ 행동(4대 확인·컨트롤 동작·행동표) ⑥ 글자 넘침과 최악의 견본 ⑦ 연출 타임라인 ⑧ 엔진 차이 ⑨ 검수 체크리스트 |
| `guide/behavior.json` | 화면별 행동 계약과 컨트롤 기본 동작(기계가 읽는 형태) |

### 10.3 토큰 값 참고 파일 (`exports/`)

- `gdt-tokens.css`(목업 렌더러도 사용), `GDTStyleTokens.h`, `gdt_tokens.gd`, `gdt-tokens.uss`는 토큰 값을 각 문법으로 옮겨 적은 **참고 파일**이다. 위젯·배치·동작을 만들지 않으며 엔진 연동을 보장하지 않는다.

### 10.4 참고: 엔진별 대응 개념 (구현자 참고용, GDT가 생성하지 않음)

| 디자인·연출 요소 | Web / Desktop Studio | Unreal Engine | Godot | Unity |
| --- | --- | --- | --- | --- |
| 디자인 토큰 데이터 | JSON / CSS Variables | C++ 상수·구조체 또는 `UDeveloperSettings` | `Theme` (`.tres`), `Resource` | `USS` 변수 / `ScriptableObject` |
| 프레임·재질·절삭 | CSS / SVG / WebGL Shader | `FSlateBrush` + `UMaterialInstanceDynamic` | `StyleBoxFlat`, `ShaderMaterial` | `USS`, Custom UI Shader |
| 표준 UI 프리미티브 & 화면 | TS 컴포넌트 / HTML | `UCommonUserWidget` / `UCommonButtonBase` / `UCommonActivatableWidget` | `Control` 씬 트리 | `UXML` + `VisualElement` |
| 모션 & 4단 안무 | Master Clock Timeline | 코드 트윈·시퀀스 러너 | `Tween` | Tween / Transition |
| 절차적 사운드 | Web Audio Synth | `USynthComponent` / `MetaSounds` | `AudioStreamGenerator` | Audio Filter / Source |
| 입력 & 포커스 | DOM / Gamepad API | `CommonUI` Input Action · Focus Routing | `Control` Focus / Input Map | `Input System` Navigation |

---

## 11. 디자인 규약 및 자동 검증 (Validator)

### 11.1 핵심 디자인·연출 규약

- 아이템 등급 색상이 일반 UI 강조색·상호작용 색상과 혼동되지 않도록 분리한다.
- **포커스(현재 커서가 위치한 곳)**와 **선택(활성화/장착된 상태)**을 시각적으로 명확히 구분한다(게임패드·키보드 대응 필수).
- 밝은 배경과 어두운 배경 위 모두에서 전투 HUD 및 플로팅 숫자의 가독성(외곽선, 그림자, 백플레이트)을 보장한다.
- 색상만으로 상태를 구분하지 않고 아이콘, 형태, 패턴, 모션을 병행한다.
- 고빈도 이벤트(일반 타격, 연속 클릭, 자잘한 재화 획득)와 저빈도 하이라이트 이벤트(보스 격파, 전설 보상)의 음량·화면 흔들림·지속 시간 위계를 엄격히 지킨다.

### 11.2 Validator 자동 검증 항목

- JSON Schema 문법, 데이터 타입, 단위(`ms`, `px`, `ratio` 등) 유효성 검사
- 토큰 ID 중복, 참조 대상 누락, 순환 참조 검사
- 동일 프로필을 공유하는 테마 간 필수 토큰 대칭성 검사
- 텍스트-배경 명도 대비 및 접근성 오버라이드 작동 여부 검사
- 연출 위계 위반 경고 (예: `subtle` 등급 이벤트에 과도한 화면 흔들림이나 고음량이 배정된 경우)
- 화면 목업 스펙에서 정의되지 않은 컴포넌트나 존재하지 않는 토큰/레시피를 참조하는지 검사
- 글자를 표시하는 노드의 넘침 정책(`overflowPolicy`) 누락은 오류, 줄바꿈 글자 상자의 고정 높이는 경고
- 토큰 계층 방향(comp → sys → ref) 위반, 화면의 원시값(ref) 직접 바인딩, 값을 이름으로 쓴 토큰(`size-46q`) 경고
- 선택한 화면의 행동 계약(`behavior`) 누락·필수 확인 항목 공백·포커스 노드 미기재 경고, 존재하지 않는 사운드·레시피 참조 오류
- 별도 리포트: **토큰 성숙도 감사(`gdt audit`)** — 기준표와 `mature / developing / immature` 등급

### 11.3 신규 토큰 및 상황 레시피 추가 기준

1. 특정 단일 게임이 아니라 **여러 게임·장르에서 재사용 가능한 상황/요소**인가?
2. 웹 CSS 트릭이 아니라 **게임 엔진에서도 의미를 해석해 구현할 수 있는 파라미터**인가?
3. 선택한 **테마가 바뀌었을 때 자연스럽게 그 테마의 감성으로 치환**될 수 있는가?
4. **AI Agent가 ID와 설명, 스키마만 보고도 언제·어떻게 써야 할지 명확히 판단**할 수 있는가?
5. 웹 스튜디오에서 **실제 손맛(시각+청각)을 즉시 시연하고 검수**할 수 있는가?

---

## 12. 저장소 구조 및 기술 스택

### 12.1 초기 목표 저장소 구조

코어 로직, 레지스트리 데이터, 웹 GUI 스튜디오, 에이전트 인터페이스가 깔끔하게 분리되면서도 단일 저장소에서 유기적으로 동작하도록 구성한다.

```text
GameDesignTokens/
├── README.md
├── LICENSE
├── package.json
│
├── registry/                  # 플랫폼 중립 단일 데이터 원본 (JSON)
│   ├── schemas/               # project, recipe, screen, compound, feedback JSON Schema
│   ├── base/                  # 공통 파운데이션, 시맨틱, Game Juice 원자 토큰
│   ├── recipes/               # 장르 모듈형 상황 연출 팩 (combat, reward, card, rhythm, world...)
│   ├── primitives/            # 표준 게임 UI 부품 규약 (Frame, ItemSlot, StatGauge 등)
│   ├── screens/               # 기본 화면 목업 템플릿 (battle-hud, inventory, reward-draft 등)
│   └── assets/                # 오픈 라이선스 폰트·텍스처·샘플 매니페스트
│
├── packages/
│   ├── core/                  # Headless 엔진 (search, compose, scaffold, validate, resolve)
│   ├── cli/                   # `gdt` CLI 도구 (에이전트 및 로컬 워크스페이스 제어)
│   └── exporters/             # 토큰 값 참고 파일 (Web CSS, C++, GDScript, USS) — 엔진 어댑터 아님
│
├── studio/                    # GUI 워크벤치 (정적 웹 & Electron 데스크탑 앱 공용 UI)
│   ├── index.html
│   ├── src/
│   │   ├── composer/          # 시안 고르기 & 토큰 조정 UI
│   │   ├── mockup-canvas/     # 게임 화면 목업 조립 및 실시간 인터랙티브 뷰
│   │   ├── feedback-lab/      # 전 장르 상황 연출 시연기 (Canvas/WebGL + 절차적 신스 오디오)
│   │   ├── workspace-bridge/  # 로컬 파일 열기·감시(Hot-Reload) 브리지 (Desktop / Local Dev)
│   │   └── handoff/           # 엔진 중립 구현 가이드 · Handoff Pack 내보내기
│   ├── electron/              # 데스크탑 프로그램 래퍼 (Electron)
│   └── styles/
│
├── skills/                    # AI 코딩 에이전트용 Skill 패키지 (즉시 설치·사용 가능)
│   └── game-design-tokens/
│       ├── SKILL.md
│       └── references/        # 토큰 인덱스, 디자인 규약, 행동 계약·구현 가이드 작성법
│
├── examples/                  # 목업 · 구현 가이드 샘플 프로젝트
└── docs/
    ├── GameDesignTokens.md    # 전체 기획 및 아키텍처 문서
    ├── conventions.md         # 토큰 네이밍 및 해석 규약
    └── migration.md           # ProjectJ → 범용 규격 이전 매핑 문서
```

*(구현 초기에는 과도한 모노레포 복잡도를 피하기 위해 디렉터리 깊이를 단순하게 시작하되, `registry` / `core(cli)` / `studio(web+desktop)` / `skills`의 책임 경계는 처음부터 명확히 분리한다.)*

### 12.2 확정 기술 스택

| 영역 | 확정 선택 | 비고 |
| --- | --- | --- |
| 데이터 원본 | JSON + JSON Schema | DTCG 호환 기본 타입 + 게임 전용 확장 스키마 |
| Core & CLI | **경량 TypeScript** (Node ESM) | 스키마 확장성을 위한 엄격한 타입 + 무거운 런타임 의존성 배제 (Web/Desktop/CLI 공용) |
| Studio UI (Web) | **Vite + 경량 TypeScript** | GitHub Pages 정적 웹 배포 및 빠른 로컬 개발 서버 |
| Studio App (Desktop) | **Electron** | 웹 UI 코드베이스를 그대로 재사용하는 네이티브 데스크탑 프로그램 (로컬 프로젝트 폴더 직접 접근·감시) |
| 연출 & 사운드 렌더러 | CSS + Web Animations + Canvas/WebGL + **Web Audio 절차적 합성** | 저작권 자유 및 파라미터 기반 실시간 변조, Unreal `MetaSounds` 매핑 용이 |
| AI 연동 (MVP) | **API 키 불필요 로컬 파일 연동** + `SKILL.md` / CLI | 외부 코딩 에이전트와 로컬 파일 실시간 공유 (유료 API 키 관리 불필요) |
| 엔진 연동 | **어댑터 없음** | 엔진 중립 구현 가이드 + 토큰 값 참고 파일 (10절) |

---

## 13. 개발 로드맵

### Phase 1. 코어 규격 확립 & 로컬 ProjectJ 최신본 추출 (`Registry` + `Core`)
- 로컬 `ProjectJ` 최신 토큰·모션·절차적 사운드·보상 데이터를 분석하여 공통 요소와 전용 요소 분리
- 경량 TypeScript 기반 DTCG 호환 토큰 스키마, Game Juice 원자 토큰, 절차적 신스 오디오 스키마, 테마 프리셋 스키마 정의
- `Graphite`와 `Frost` 2개 테마 및 핵심 프리셋 JSON 변환
- 참조 해결(`resolve`), 프리셋 합성(`compose`), 유효성 검증(`validate`) 코어 모듈 및 초기 CLI 구현

### Phase 2. 고퀄리티 연출 랩 & 표준 UI 프리미티브 (`Recipes` + `Primitives`)
- 4단 모션 안무, 지연 게이지, 롤링 숫자, 피치 에스컬레이션, 길게 눌러 확정 등 핵심 Game Juice 레퍼런스 렌더러(Canvas/WebGL + Web Audio 절차적 합성) 구축
- 표준 게임 UI 부품(`Frame`, `Panel`, `Button`, `ItemSlot`, `StatGauge`, `Modal`, `Card` 등) 구현
- 초기 필수 상황 팩(`Core UI`, `Combat`, `Progression & Loot`) 레시피 작성 및 두 테마 교차 시연 검증

### Phase 3. 웹 & 데스크탑 GUI 스튜디오 구축 (`Studio` + `Desktop App`)
- 스타일/프리셋을 조합하고 실시간으로 비교하는 **Preset Composer** 구축
- 게임 화면(인벤토리, 전투 HUD, 보상/3택 선택, 설정 등)을 선택해 즉시 조립·조작하는 **Mockup Canvas** 구축
- **Electron 데스크탑 프로그램** 패키징 및 로컬 워크스페이스 실시간 파일 감시(외부 AI 에이전트와 API 키 없이 양방향 협업) 구현, 웹 버전 GitHub Pages 배포

### Phase 4. Agent Skill · CLI 완성 및 전 장르 확장 (`Agent-First` + `Genre Packs`)
- GUI 없이도 에이전트가 단독으로 스타일 조합·목업 생성·검증을 수행하는 **Agent Skill (`SKILL.md` + CLI)** 패키징
- `Card/Tile & Strategy`, `Rhythm & Arcade`, `Narrative & World` 상황 팩 및 신규 테마(`Dark Fantasy`, `Cozy` 등) 확장
- 실제 AI 코딩 에이전트를 통한 커스텀 테마 생성 및 화면 변형 워크플로 검증

### Phase 5. 엔진 중립 구현 가이드 (엔진 어댑터 대신)
- 행동 계약(`ScreenSpec.behavior`), 토큰 성숙도 감사(`gdt audit`), 검수 판정표·결함 분류(`defectClass`), 화면별 구현 가이드(`design-handoff/guide/`) 구축
- 실제 목업에 적용하며 가이드에서 빠지는 정보를 찾아 보강 (엔진별 어댑터는 범위 밖)

### Phase 6. MCP 서버 및 오픈소스 생태계 고도화
- 대규모 레지스트리의 컨텍스트 절약형 탐색·조회를 위한 로컬/원격 **MCP Server** 제공
- 커뮤니티 테마·상황 레시피 기여 가이드, 시각 회귀 테스트, 버전 호환성 정책 정립

### 초기 MVP 완료 기준 (Vertical Slice)
1. 로컬 `UE5_ProjectPA` (`Graphite`, `Frost`) 및 `UE5_PMD` (`Ticket` 등) 기반 자산에서 범용 토큰과 축별 프리셋을 플랫폼 중립 JSON으로 조합(`compose`)하고 검증(`validate`)할 수 있다.
2. 표준 게임 UI 부품으로 구성된 최소 3종의 대표 화면(`전투 HUD`, `인벤토리`, `등급별 보상/3택 연출`)을 선택(`scaffold`)해 **웹 및 데스크탑 스튜디오**에서 시연하고, **타임라인 정지·스크러빙 피드백 모드**로 연출 찰나까지 정확히 집어 검수할 수 있다.
3. API 키 없이 로컬 파일 및 `ui-feedback.json` 연동만으로 외부 AI 에이전트가 토큰·목업·연출을 수정하고 스튜디오에 실시간 반영되며, GUI 없이 **CLI / Agent Skill** 단독으로도 동일 작업이 가능하다.
4. 출력된 구현 가이드만 보고, 목업 원문을 다시 뒤지지 않고도 화면의 구조·토큰·상태·행동·넘침·연출·검수 기준을 빠짐없이 알 수 있다.

---

## 14. 지속적인 발전 구조

```mermaid
flowchart LR
    A["다양한 장르 게임의<br/>UI · 연출 분석"] --> B["범용 손맛 원자 및<br/>상황 레시피 도출"]
    B --> C["표준 스키마 정의 &<br/>테마별 프리셋 확장"]
    C --> D["웹 · 데스크탑 스튜디오 시연 &<br/>타임라인 피드백 검수"]
    D --> E["Agent Skill / MCP &<br/>구현 가이드로 실전 적용"]
    E --> A
```

새로운 게임의 훌륭한 연출을 분석할 때마다 특정 게임의 외형을 복제하는 것이 아니라 **"왜 이 연출이 기분 좋게 느껴지는가?"(예고 시간, 커브, 사운드 피치, 잔상 비율)**를 추출해 공용 레시피로 축적함으로써 오픈소스 전체의 표현력을 지속적으로 높인다.

---

## 15. 참고 프로젝트 및 규격

| 자료 | 참고 포인트 |
| --- | --- |
| 로컬 `UE5_ProjectPA` (`Docs/기획/design`) | `Graphite`·`Frost` 테마 대칭 구조, 전투/보상 피드백 및 절차적 음향 규칙 원본 |
| 로컬 `UE5_PMD` (`Tools/ProjectWiki/design` & `Source/UE5_PMD/UI`) | 20종 테마 시안 아카이브(`Ticket` 등), 웹 피드백 모드(`feedback.js`), 그리고 블루프린트 의존을 최소화한 **C++ `CommonUI` + `FPMDUIMotionPlayer` 코드 트윈 아키텍처** |
| [Patch.gg (`pch` / MCP / `pixelfx`)](https://docs.patch.gg/) | GUI 없이도 코딩 에이전트가 CLI·Skill·MCP로 리소스를 조합·프리뷰·이식하는 Agent-First 구조 |
| [shadcn/ui & Registry](https://ui.shadcn.com/docs/registry) | 프리셋 조합 기반 커스터마이징 및 소스/스펙 단위의 유연한 배포 모델 |
| [DTCG Format](https://www.designtokens.org/tr/2025.10/format/) | 플랫폼 독립적인 디자인 토큰 타입 및 참조(`$type`, `$value`) 표준 |
| [Electron](https://www.electronjs.org/) | 단일 웹 UI 코드베이스로 네이티브 데스크탑 앱 및 로컬 파일 시스템 연동 구현 |
| [Agent Skills](https://agentskills.io/) & [MCP](https://modelcontextprotocol.io/) | AI 코딩 에이전트용 지식 패키징 및 컨텍스트 최적화 도구 인터페이스 |

---

## 16. 확정된 설계 결정 요약

| 항목 | 상태 | 확정 내용 |
| --- | --- | --- |
| **실행 환경** | **확정** | **웹(GitHub Pages) + 데스크탑 프로그램(Electron)** 동시 지원 + **Headless CLI / Skill / MCP** |
| **코어 & UI 스택** | **확정** | 스키마 확장성에 대비한 **경량 TypeScript + Vite** 기반 |
| **사운드 연출** | **확정** | 저작권 자유 및 C++ 엔진 이식에 유리한 **절차적 합성(Procedural Synth)** 중심 |
| **AI 연동 & 피드백** | **확정** | **API 키 불필요 로컬 파일 연동** + 연출 일시정지·프레임 스크러빙·비시각 트랙 선택을 지원하는 **차세대 타임라인 피드백 모드** |
| **엔진 연동 범위** | **확정 (2026-12-20)** | **엔진 어댑터 없음.** 목업 + 엔진 중립 구현 가이드까지. 엔진 문법 토큰 파일은 값 참고용 |
| **출발점 로컬 레퍼런스** | **확인 완료** | `UE5_ProjectPA` (`Graphite`, `Frost`, 전투·보상 연출) + `UE5_PMD` (`Ticket` 등 20종 테마, `feedback.js`, `PMD_UIMotion` / `CommonUI` C++ 구조) |
| **프로젝트 정식 명칭 & 라이선스** | 추후 확정 | 가칭 `Game Design Tokens` (`gdt`), 오픈소스 라이선스(예: MIT) 추후 확정 |
