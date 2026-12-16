# Verification — 2026-12-16

원본 `/Users/msyu/study/lestly`, `preview` 작업 트리의 기존 변경을 보존했다. Node v24.22.1 사용. 외부 인증·DB·발송 경계는 로컬 fixture로 대체했고 실제 Supabase에 테스트 데이터를 쓰지 않았다.

## 실행 결과

- `doan active --json` — `ls-e2-motion-dkb` 선택 확인. `doan ls --json`에서 원본 경로·repo storage·연결 문서 없음 확인.
- `doan render .doan/canvases/lestly-concept-6-web.html --element ls-e2-dkb --json` — 성공. 다크 B 렌더와 앱 Chrome 캡처를 시각 확인했다.
- `npm run verify:local` — exit 0. spec-tools 10, 단위 285, 격리 SQL 291, 타입·빌드·SSR 7종 통과. `/tmp/lestly-web-dark-b-verify.log`.
- `node /tmp/lestly-web-dark-b-parity.mjs` 및 `PLAYWRIGHT_BROWSER=webkit node /tmp/lestly-web-dark-b-parity.mjs` — Chrome/WebKit 모두 통과. 실제 도안 HTML+CSS에서 스크립트와 외부 리소스를 차단하고 계산한 값을 기준으로, 앱의 12개 분야/상태 조합 각각 배경·글자·테두리·태그 배경·태그 글자·점·메타 색·메타 불투명도·막대 바탕·채움 10개 속성이 정확히 일치했다. dark→light 전환 시 기존 잉크 마감 카드 복원도 확인했다. 로그 `/tmp/lestly-web-dark-b-parity-chrome.log`, `/tmp/lestly-web-dark-b-parity-webkit.log`.
- `node tests/auth-login-background-browser.mjs` 및 `PLAYWRIGHT_BROWSER=webkit node tests/auth-login-background-browser.mjs` — 각각 라이트·다크 20개 화면 조합 통과. 1024–5120px, 높은 화면·실시간 리사이즈·카드 고정 크기·영역 채움·끊김 없는 반복·속도·교대 방향·움직임 줄이기·모바일 숨김을 확인했다.
- `node tests/auth-login-browser.mjs` — 320–1440px 로그인·테마·유효성·포커스·가입 플래그·초대 만료·기억한 조직·저장 실패·줄인 모션 통과. `/tmp/lestly-web-dark-b-login-regression.log`.
- 실행 중인 `http://127.0.0.1:5173/login`과 `concept-login.css?direct`는 HTTP 200이며 다크 B stylesheet를 반환했다.
- `npm run spec -- validate apply-web-login-dark-b --strict`와 `git diff --check` — 통과. 기존 AUTH-006의 CSS 근거에 다크 B anchor를 추가했다.

## 범위와 상태

정책 질문 없음. CSS만 바뀐 작은 시각 변경이므로 기존 브라우저 회귀와 별도 읽기 전용 도안 대조로 검증했고 새 상시 테스트 파일은 추가하지 않았다. 실제 DB·메일·OAuth 통합 또는 배포 검증을 주장하지 않는다. 원본 로컬 서버는 사용자 요청에 따라 유지하고 검증 fixture·브라우저는 종료했다. 도안·인증 로직은 변경하지 않았으며 커밋·푸시·preview 배포는 하지 않았다.

`npm run spec -- archive apply-web-login-dark-b --yes --json` 성공. 이후 `npm run spec:check`와 `npm run spec:changed -- HEAD` 모두 exit 0으로 최종 명세 연결을 확인했다.
