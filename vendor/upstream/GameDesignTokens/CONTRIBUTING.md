# 기여 가이드

GameDesignTokens(GDT)에 관심 가져 주셔서 고맙습니다. 모든 변경은 **Pull Request**로 받습니다. `main`에 직접 푸시하지 않습니다.

## 1. 준비

- Node.js 20 이상 (CI는 Node 22를 씁니다)
- 저장소를 받은 뒤:

```bash
npm ci
npm run build
```

Electron 바이너리가 필요 없으면(스튜디오를 브라우저로만 쓸 때) `ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci`로 설치 시간을 줄일 수 있습니다.

## 2. 작업 흐름

1. `main`에서 브랜치를 만듭니다. 이름은 `feat/…`, `fix/…`, `docs/…`, `chore/…` 형태를 권장합니다.
2. 한 PR에는 **한 가지 목적**만 담습니다. 리팩터링과 기능 추가는 나눠 주세요.
3. 커밋 메시지는 `feat: …`, `fix: …`, `docs: …`, `chore: …`, `test: …` 형식을 씁니다.
4. PR을 올리기 전에 아래 확인을 모두 통과시킵니다.

```bash
npm run build                     # 패키지 타입 검사 + 빌드 (아래 명령보다 먼저 실행)
npm run typecheck:studio          # 스튜디오 타입 검사
npm test                          # 단위/통합 테스트
npm run validate:registry         # 내장 레지스트리 가드레일 (오류는 CI 실패, 경고도 0으로 유지)
npm run sync:registry             # registry/ 재생성 (바뀐 파일이 있으면 함께 커밋)
npm --workspace studio run build  # 스튜디오 빌드
```

CI가 PR마다 같은 명령을 자동으로 실행합니다. `npm run sync:registry` 뒤에 `registry/`가 커밋된 내용과 다르면 CI가 실패합니다. 타입 검사만 하려면 `npm run typecheck`로 패키지와 스튜디오를 한 번에 확인할 수 있습니다. CI가 통과하고 리뷰 승인 1개를 받아야 머지할 수 있습니다.

## 3. 꼭 지켜야 할 규칙

- **레지스트리의 원천은 TypeScript입니다.** `packages/core/src/registry/` 등을 고친 뒤에는 `npm run sync:registry`로 `registry/*.json`과 JSON Schema를 다시 생성해 같은 PR에 포함합니다. JSON을 손으로 고치지 마세요.
- **토큰 규칙**은 [`docs/conventions.md`](docs/conventions.md)를 따릅니다. 하드코딩 금지, 참조 방향 comp → sys → ref, 값 이름 토큰(`size-46q`) 금지, 글자 노드마다 `overflowPolicy` 필수입니다.
- **범위**: GDT는 목업과 구현 가이드까지 책임집니다. 엔진별 어댑터(위젯·레이아웃 생성 코드)는 만들지 않습니다. `exports/`는 토큰 값 참고 파일입니다.
- 새 동작에는 테스트를 함께 추가합니다.
- `gdt.project.json`, `ui-feedback.json`, `design-handoff/`, `gdt-workspace/`는 각자 로컬에서 생성하는 파일이라 커밋하지 않습니다.

## 4. AI 에이전트로 작업할 때

에이전트용 스킬 문서는 [`skills/game-design-tokens/SKILL.md`](skills/game-design-tokens/SKILL.md)입니다.

## 5. 이슈와 질문

버그나 제안은 GitHub Issue로 남겨 주세요. 재현 방법(명령, 입력 파일, 기대 결과와 실제 결과)을 적어 주면 빨리 확인할 수 있습니다.

## 6. 라이선스

기여한 코드는 저장소와 같은 [MIT 라이선스](LICENSE)로 배포됩니다.
