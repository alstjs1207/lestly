# 검증 기록 — 2026-12-17

원본: `/Users/msyu/study/lestly` (preview 5557d68). 구현 worktree: `/Users/msyu/.codex/worktrees/lestly-month-toast/lestly`, 브랜치 `codex/mobile-month-toast`. Node v24.22.1. 사용자의 최신 도안 커밋을 기반으로 구현하며 원본의 미커밋 도안 삭제는 옮기지 않았다.

- `doan skill`, `doan ls --repo /Users/msyu/study/lestly --json`: 전체 가이드·repo storage·연결 문서 없음 확인. 도안을 수정하지 않았다.
- `doan render ...lestly-concept-6-blend.html --element m-sch-mo-one`: 성공. light/dark 도안과 실제 모바일 스크린샷 대조.
- `node --test tests/admin-calendar-view.test.ts`: 3개 통과. 공유 정원/서로 다른 클래스·시작/마감·빈 입력과 기존 시간 상태 경계.
- `npm run verify:local`: 초기 및 최종 exit 0. spec-tools 10, 단위 288, PGlite SQL 291, 타입·빌드·SSR 7종 통과. 최종 로그 `/tmp/lestly-month-verify-final.log`.
- `node tests/admin-calendar-canvas-browser.mjs`, `PLAYWRIGHT_BROWSER=webkit node tests/admin-calendar-canvas-browser.mjs`: 실제 빌드와 로컬 fixture. 320·390px 월간 숫자/막대/빈날·과거·마감, 공유 정원 3/8, 단일/복수 회차 명단·전체 보기·뒤로가기, 긴 명단/추가 바 hit test, toast 자동/클릭 퇴장·감소 모션·퇴장 중 새 알림과 낡은 타이머를 검사한다. 기존 768–1920px 웹 달력·필터·현재시각·긴 제목·테마 cookie/시스템·키보드 검수도 유지한다.
- `PLAYWRIGHT_CHANNEL=chrome node tests/admin-schedule-dock-browser.mjs`: 43개 모바일 폼 상태×320/375/390/430px, 웹 레이아웃·휠 스크롤·클래스 수정·일정 등록/이동/취소·실패 재시도 통과.
- WebKit 기존 폼 뒤로가기 검수의 URL/탐색 완료 경합은 `review.md`에 기록했으며 대기 보완 후 최종 전체 회귀 결과를 아래에 기록한다.
- `npm run spec:changed -- HEAD`, change strict validate, `git diff --check`: 통과. archive 뒤 명세·연결을 재검사한다.

실제 DB·마이그레이션·고객 예약·알림 발송은 실행하지 않았다. 브라우저의 추가 액션은 서버가 대체한 로컬 fixture 응답만 사용한다. preview는 원격 commit·CI·Vercel 배포 상태로 별도 확인하며 원본 output 폴더에 배포/정리 증거를 보존한다.

## 최종 브라우저 결과

최종 빌드의 Chrome 및 WebKit 달력/토스트 검수 모두 exit 0. WebKit 기존 관리자 회귀도 대기 보완 후 exit 0으로 43개 모바일 폼 상태·웹 스크롤·명단 dock·이동/취소·실패 재시도를 통과했다. 로그는 `/tmp/lestly-month-chrome.log`, `/tmp/lestly-month-webkit.log`, `/tmp/lestly-month-dock-chrome.log`, `/tmp/lestly-month-dock-webkit.log`. 구현·검수 완료로 archive하고 preview 반영 결과는 별도 배포 기록에 보존한다.
