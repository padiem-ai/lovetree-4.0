# 러브트리

좋아하는 순간을 남기고, 그 마음이 이어지는 길을 다시 보고 감상하는 팬 기록 서비스.

## 현재 운영·개발 기준

**새 기능과 화면은 러브트리 5.1 에서 만든다.** 2026-12-26 부터 첫 주소에서 5.1 이 먼저 열린다(#3317). 화면은 디자인 11판과 **정확히 같게** 옮기는 중이다. 고치고 더하는 것은 다 옮긴 뒤에 한다(#3376, [docs/design-51.md](docs/design-51.md)).

| 주소 | 열리는 것 |
|---|---|
| https://lovetree.padiem.net/ | 5.1. 한국어가 아닌 사람과 4.1 을 고른 사람은 4.1 |
| https://lovetree.padiem.net/v51/ | 5.1 |
| https://lovetree.padiem.net/v41/ | 4.1. 그대로 쓸 수 있다 |
| https://lovetree-4-0.pages.dev/v51/ | 같은 5.1. 시험과 견줄 때 쓴다 |

- 2026-12-27 부터 lovetree.padiem.net 도 가까운 거점(ICN)에서 열려 pages.dev 와 속도가 비슷하다. 로그인 상태는 주소마다 따로 저장된다.
- 지금 하는 일과 남은 일은 [#1](https://github.com/padiem-ai/lovetree-4.0/issues/1) 에서 찾아간다.
- 4.0 UI: 기존 루트와 경로를 호환용으로 보존한다. 루트/로그인 복귀 주소의 자동 전환은 이번 문서 변경에 포함하지 않는다.
- 저장소는 2026-11-28부터 padiem-ai/lovetree-4.0이다(옛 skerishKang/lovetree-4.0 주소는 GitHub가 넘겨 준다). Cloudflare Pages `lovetree-4-0`도 이 저장소에 연결돼 있다.
- SRC064 첫 화면·금테·카메라와 리모네 Track32/59/58/56의 디자인을 유지한다. 안쪽 화면은 판 모양 없이 머리줄 아래 끝까지 붙는다(#1365).
- 두 UI는 PADIEM 공통 인증·COM2 기록 서버/DB와 도메인 규칙을 재사용한다. 별도 DB로 복사하거나 기존 기록을 초기화하지 않는다.

4.1에는 다섯 보기, 빠른 작성, 책장 관리, 부모 재배선/관련 연결, 읽던 위치·주소 복원, 사진/영상 비공개 첨부, 명시적 공유·회수, 발견·커뮤니티가 구현·운영 반영돼 있다. 기본 비공개이며 링크 공유와 발견 노출은 각각 소유자의 명시적 동의를 요구한다.

**구현/운영 반영과 최종 사용자 검증을 구분한다.** 실제 Google 회원 업로드→재로그인→삭제(#14), 실제 기기·소프트키보드·스크린리더(#44)는 미검증이다. 완료 근거와 잔여의 정본 인덱스는 [#1](https://github.com/padiem-ai/lovetree-4.0/issues/1)이다.

## 로컬 실행

Node.js 22.13 이상. Windows PowerShell, macOS, Linux에서 같은 명령을 사용한다.

```sh
npm ci
npm run dev
npm test
npm run build
npm run preview
```

터미널에 표시된 주소의 **/v51/**로 들어간다(예: http://localhost:5173/v51/). 4.1 은 /v41/ 이다. Vite만 띄운 환경은 프런트 미리보기이며 운영 인증/API 연결 완료를 뜻하지 않는다. 실제 같은 원진 사슬 준비와 서버 적용 절차는 docs/HANDOFF.md 및 docs/API-PROXY.md를 따른다. 다른 작업의 서버를 종료하거나 중복 실행하지 않는다.

회원 기록은 서버에 저장한다. 예시와 파일 가져오기는 회원 기록과 분리되며 자동 업로드하지 않는다. JSON에는 개인 메모와 링크가 포함되므로 공개 저장소에 커밋하지 않는다. 첨부 파일은 COM2에 별도 비공개 보관되며 JSON 백업에는 URL만 포함된다. DB 백업과 첨부 파일 백업은 별도로 관리해야 한다.

## 다음 작업자가 읽을 것

1. AGENTS.md — 개발 기준과 작업 규칙. 5.1 화면은 docs/design-51.md
2. docs/PRODUCT.md — 제품 방향·디자인·공개 범위
3. docs/HANDOFF.md — 운영 절차·검증·남은 작업
4. docs/DECISIONS_AND_BACKLOG.md — 결정/진행 인덱스와 과거 이력
5. docs/DEVELOPMENT.md — 작업 브랜치·worktree 규칙
6. reference/SOURCES.md — 원본과 재사용 출처

4.0 전용 구조 과제 #65는 별도 범위다. 4.1 확정을 이유로 완료 처리하거나 미래 사용자 기능의 선행 조건으로 두지 않는다. 시간당 자동 작업은 중지 상태를 유지한다.

## 로그인 흐름 자동 검사 (`--auth-flows`)

```bash
node tools/postdeploy/postdeploy.mjs https://lovetree-4-0.pages.dev/v41/ --auth-flows --secrets ~/.secrets/.env
```
- 각 경로(로그인 복귀·내 책장·정원 테마·로그아웃·만료 복원)는 **빈 프로필의 새 context**에서 시작하고, 비밀번호는 `.secrets`에서 읽어 출력하지 않는다. 결과는 `auth-flows/*` 검사 + 경로별 스크린샷.
- 검사가 만든 트리는 끝에서 지우고 `flow-cleanup`(트리 0개)·`flow-cleanup-assets`(보관 파일 0개)로 정리 상태를 남긴다. 기존 실행(옵션 없음)은 그대로 동작한다.
