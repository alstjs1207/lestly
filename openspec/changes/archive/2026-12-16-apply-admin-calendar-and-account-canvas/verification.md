# Verification — 2026-12-16

원본 `/Users/msyu/study/lestly`, `preview` 시작 HEAD `dfff3eb`. Node v24.22.1 사용. 사용자가 미리 만든 도안 커밋을 보존했으며 이번 구현의 추가 커밋·푸시·배포는 하지 않았다.

## 실행 결과

- `doan active --json`, `doan ls --json` — schedule-cal/CAL-B 선택과 연결 문서 없음, repo storage 확인.
- `doan render .doan/canvases/lestly-concept-6-web.html --element w-cal-c --json` 및 `--element w-cal-b` — 성공. 원본 도안은 수정하지 않았다. `/tmp/lestly-calendar-week-chrome.png`, `/tmp/lestly-calendar-month-chrome.png`, `/tmp/lestly-calendar-account-chrome.png`와 시각 대조했다.
- `node --test --experimental-strip-types tests/admin-calendar-view.test.ts tests/admin-session-board.test.ts` — 13개 통과. 다른 클래스/시작 시각 분리, 같은 시작의 다양한 종료 회차 그룹·물리 정원, 불변 입력과 [시작,종료) 상태 경계 및 기존 보드를 확인했다.
- `npm run verify:local` — 최종 exit 0. spec-tools 10, 단위 287, 격리 SQL 291, 타입·빌드·SSR 7종 통과. `/tmp/lestly-calendar-canvas-verify-final.log`.
- `node tests/admin-calendar-canvas-browser.mjs` — Chrome 최종 통과. 주간 7레인과 선택 전 전폭/선택 후 패널, 진행/마감/종료, 현재 시각/실시간 경계, 필터·요일별 등록 링크·같은 시작의 다양한 종료 회차 선택, 월간 42칸·인접 월 회차/휴무, 월간 유지 선택과 날짜 변경, 목록과 명단 동시 표시 및 마지막 학생 클릭 접근, 긴 제목/50회차/로컬 스크롤, 화면 모드의 실제 cookie 저장과 reload/시스템 추적/Escape 포커스, 320·390·768·1024·1440·1920px를 확인했다. `/tmp/lestly-calendar-canvas-chrome-final.log`.
- `PLAYWRIGHT_BROWSER=webkit node tests/admin-calendar-canvas-browser.mjs` — 최종 exit 0으로 동일 범위 교차 검증을 통과했다. `/tmp/lestly-calendar-canvas-webkit-final.log`.
- `PLAYWRIGHT_CHANNEL=chrome node tests/admin-schedule-dock-browser.mjs` 및 `PLAYWRIGHT_BROWSER=webkit node tests/admin-schedule-dock-browser.mjs` — 모두 exit 0. 43개 모바일 폼 상태×320/375/390/430px, 웹 768–1440px 긴 클래스·패널·마지막 학생 스크롤, 수정/등록/날짜 이동, 모바일 그룹 회차·명단 dock·선택/이동/취소·에러 재시도와 진행 경계 통과. `/tmp/lestly-calendar-dock-chrome.log`, `/tmp/lestly-calendar-dock-webkit.log`.
- `npm run spec:index` — 635개 파일. 새 세부 근거를 SER-005/PLAT-005에, 모바일 로그인 폼 검증을 AUTH-006에 연결했다.
- `npm run spec -- validate apply-admin-calendar-and-account-canvas --strict`, `npm run spec:changed -- HEAD`, `git diff --check` — 통과. archive 뒤 최종 명세 연결을 다시 확인한다.

## 발견과 보완

기존 모바일 audit가 접힌 로그인 폼을 열지 않아 검증하지 못한 14px 입력 글자를 16px로 수정했다. 도안의 진행/마감 카드 색과 휴무 무늬가 뒤의 기본 CSS 선언에 덮이지 않도록 우선순위를 확인했다. 이전 주간 표·월간 클래스 요약의 테스트 선택자는 확정된 새 표시로 교체했으며 모바일/홈의 기존 검증은 보존했다. 필터와 브라우저 뒤로 복귀는 URL뿐 아니라 실제 화면 반영을 기다려 검사한다.

## 범위와 보존

실제 DB·OAuth·알림/메일 발송·예약 쓰기는 실행하지 않았다. 브라우저는 실제 빌드와 격리 fixture를 사용한다. 로컬 검증은 운영 통합 검증을 주장하지 않는다. 정책 질문 없음. 현재 예약·권한·정원·이동/취소와 모바일 흐름을 유지했다.

별도 worktree/clone은 생성하지 않아 정리할 작업용 폴더가 없다. 검증용 브라우저/fixture는 종료하고, 사용자 요청으로 실행 중인 localhost:5173 개발 서버는 유지한다.

## 완료 기록

최종 Chrome/WebKit 달력 검증과 기존 관리자 회귀 모두 통과했다. change strict 검증과 archive가 성공했으며 이후 spec:check 및 spec:changed -- HEAD가 exit 0으로 명세 연결을 확인했다. archive 후 56개 변경, 66개 요구사항, 199개 시나리오, 635개 소스 파일을 확인했다. localhost 개발 서버도 새 달력/계정 CSS를 HTTP 200으로 제공한다.
