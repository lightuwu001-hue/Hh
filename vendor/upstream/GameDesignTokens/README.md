# Game Design Tokens

**AI에게 말하면 게임 UI 시안부터 화면 목업, 구현 가이드까지 만들어 주는 도구입니다.**

![GDT로 만든 메인 게임플레이 HUD 화면](docs/images/hud.jpg)

| 인벤토리 / 장비 | 스킬 트리 / 업그레이드 |
|---|---|
| ![캐릭터와 장비 목록을 보여주는 인벤토리 화면](docs/images/inventory.jpg) | ![별자리처럼 뻗어 나가는 스킬 트리 화면](docs/images/skill-tree.jpg) |

- **쓰던 AI를 그대로 씁니다.** Claude Code처럼 명령을 실행할 수 있는 AI면 되고, GDT용 API 키는 따로 필요 없습니다.
- **화면 하나가 HTML 파일 하나입니다.** 더블클릭하면 열리고, 어떤 도구로든 고칠 수 있습니다.
- **어떤 엔진으로든 옮길 수 있습니다.** 엔진 코드는 만들지 않고, 다시 만들 때 필요한 구현 가이드를 줍니다.

## 시작하기

[Node.js](https://nodejs.org) 20 이상이 필요합니다.

```bash
git clone https://github.com/Imeamangryang/GameDesignTokens.git
cd GameDesignTokens
npm install
npm run build:web
```

이 폴더에서 AI를 열고 이렇게 말하세요.

> `skills/game-design-tokens/SKILL.md`를 읽고 ○○ 게임 UI 만들어줘

AI가 만드는 순서를 소개하고 참고할 이미지가 있는지 묻습니다. 답하면 브라우저에 작업 페이지가 열리고, 대화 중인 AI가 시안을 만들기 시작합니다. 명령어는 AI가 알아서 실행합니다.

**직접 만든 시안이나 좋아하는 게임의 스크린샷이 있으면 함께 주세요.** 그대로 베끼지 않고 분위기와 모양을 참고합니다. "색감만 참고해줘"처럼 말해도 됩니다.

> 이 이미지 색감을 참고해서 ○○ 게임 UI 만들어줘

## 만드는 순서

페이지에서 버튼을 눌러도 되고, 대화창에 말해도 됩니다.

### 1. 시안 고르기

시안 4개를 비교합니다. 마음에 드는 것이 없으면 의견을 적거나 참고 이미지를 붙여 다시 받습니다.

> "2번으로 해줘" · "더 어둡고 묵직하게 다시"

![같은 요청에서 나온 네 가지 시안](docs/images/drafts.jpg)

### 2. 토큰과 부품 확인하기

고른 시안에서 색·글꼴·간격·움직임·소리 값(디자인 토큰)과 버튼·탭·슬롯처럼 여러 화면이 함께 쓰는 부품을 만듭니다. 부품은 페이지에서 직접 눌러 볼 수 있고, 토큰을 바꾸면 그 토큰을 쓰는 모든 화면에 함께 반영됩니다.

| 디자인 토큰 | 부품 |
|---|---|
| ![색상 토큰 목록](docs/images/tokens.jpg) | ![공용 부품으로 조립한 패널과 색 견본](docs/images/parts.jpg) |

### 3. 화면 고르기

타이틀, 인벤토리, 전투 HUD 등 51가지 목록에서 고르거나 원하는 화면을 직접 추가합니다.

> "인벤토리랑 상점 만들어줘"

![만들 화면을 고르는 목록](docs/images/screens.jpg)

### 4. 보면서 고치기

화면이 하나씩 만들어집니다. 고칠 곳을 클릭해 메모를 남기고 **반영**을 누르면 AI가 고칩니다.

![버튼을 클릭해 메모를 남기는 화면](docs/images/feedback.jpg)

### 5. 구현 가이드 받기

> "구현 가이드 만들어줘"

`design-handoff/guide/`에 화면별 구조, 상태, 동작, 검수 기준이 정리됩니다. 화면 HTML과 함께 개발자나 다른 AI에게 넘기세요.

## 알아두면 좋은 것

**버튼을 눌렀는데 반응이 없어요.** 대화창에 "계속"이라고 입력하세요. AI가 기다리기를 멈춘 상태입니다.

**작업물은 어디에 있나요?** 옮기거나 백업할 때는 아래 네 가지를 함께 챙기세요.

| 경로 | 내용 |
|---|---|
| `screens/` | 화면 HTML |
| `gdt.project.json` | 토큰과 화면 목록 |
| `ui-feedback.json` | 메모 |
| `gdt-workspace/` | 시안, 이미지·소리, 이전 기록 |

**화면 하나만 보여주고 싶어요.** "공유용 파일로 만들어줘"라고 하면 이미지와 소리까지 담긴 HTML 파일 하나를 만듭니다.

**Windows 프로그램으로 쓰고 싶어요.** `npm run build:exe`를 실행하면 `release/GameDesignTokensStudio-Portable.exe`가 생깁니다. 이 방식은 PC에 설치된 AI CLI를 사용합니다.

**다른 폴더에서도 쓰고 싶어요.** `npm run build:skill`로 `exports/game-design-tokens/`를 만들어 AI의 스킬 폴더에 넣으세요. 그 뒤로는 "○○ 게임 UI 만들어줘"라고만 하면 됩니다.

## 더 보기

- [AI용 작업 안내와 명령](skills/game-design-tokens/SKILL.md)
- [파일 구조, 직접 고치기, 채팅 앱에서 쓰기](skills/game-design-tokens/references/portable.md)
- [구현 가이드에 담기는 내용](skills/game-design-tokens/references/implementation-guide.md)
- [기여하기](CONTRIBUTING.md)

[MIT License](LICENSE)
