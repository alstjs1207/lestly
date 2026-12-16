# Verification — 2026-12-16

원본 `/Users/msyu/study/lestly`, `preview` 작업 트리, 시작 HEAD `0bfcbed`의 기존 변경을 보존했다. Node v24.22.1을 사용했다. 실제 Supabase·메일·OAuth 제공자는 호출하지 않았다.

## 실행 결과

- `npm run verify:local` — exit 0. spec-tools 10, 단위 285, 격리 SQL 291, 타입, 프로덕션 빌드, SSR 7종 통과. 로그 `/tmp/lestly-login-background-verify.log`.
- `CAPTURE=1 node tests/auth-login-background-browser.mjs` — Chrome 통과. 라이트·다크 20개 조합, 1024×800부터 5120×1440 및 3840×2160·1024×2400 포함. 실제 카드 크기와 텍스트 넘침, 열·행 증가, 축소 후 복원, 테마 적용, 루프 6시점의 영역 채움, 두 묶음 동일성, 정확한 한 묶음 이동, 고정 속도·교대 방향, 줄인 모션과 모바일 숨김 확인.
- `PLAYWRIGHT_BROWSER=webkit node tests/auth-login-background-browser.mjs` — 동일 항목 WebKit 통과. 로그 `/tmp/lestly-login-background-webkit.log`.
- `node tests/auth-login-browser.mjs` — 320–1440px 로그인·초대·라이트·다크, 검증 오류·포커스·가입 플래그·초대 만료·기억한 조직·저장 거부·줄인 모션 회귀 통과. 로그 `/tmp/lestly-login-background-regression.log`.
- `npm run spec:index` — 629개 파일. 새 브라우저 검증은 identity로 분류하고 AUTH-006에 연결했다.
- `git diff --check` — 통과.

## 관찰

카드 레이아웃은 모든 크기에서 160×156px로 같았다. 900px 높이에서 1440px 너비는 5열, 3440px는 9열, 5120×1440은 14열로 필요한 여유분까지 생성했다. 동일 1440px 너비에서 900→1800px 높이로 늘리면 한 묶음은 8→12행으로 증가했다. 회전으로 가장자리 일부는 자연스럽게 잘린다. 라이트·다크 Chrome 캡처를 시각 검토했다.

## 범위와 후속

정책 질문 없음. 인증·DB 계약을 변경하지 않았다. 브라우저는 실제 빌드와 로컬 fixture로 검증했으며 운영 통합 검증을 주장하지 않는다. 커밋·푸시·preview 배포는 하지 않았다. 별도 worktree/clone을 생성하지 않았고 브라우저·fixture 서버는 종료했다.

`npm run spec -- validate resize-login-card-background --strict` 및 archive가 성공했다. 이후 `npm run spec:check`와 `npm run spec:changed -- HEAD` 모두 exit 0으로 최종 명세 연결을 확인했다.
