## 작업

- [x] 도안의 원형 크기·오프셋·흐림·투명도 복원 및 가로 넘침 방지.
- [x] 모바일 라이트·다크 및 재방문을 Chrome·WebKit에서 검증.
- [x] 검증 결과 기록·명세 archive 후 승인된 preview 반영.

## 검증 — 2026-12-15

- 도안 CSS의 top 70px/right -90px/width 360px/height 360px/border-radius 50%/blur 8px를 그대로 복원했다. 라이트·다크의 투명도 0.55·0.16을 맞췄다. 모바일 패널의 overflow-x clip으로 오른쪽 90px이 가로 스크롤을 만들지 않는다.
- Node 24.22.1 `npm run verify:local` 전체 통과: 단위 272개, 격리 SQL 291개, 타입·빌드·SSR 7종·명세 검사. 외부 DB와 실계정 인증은 사용하지 않았다.
- `CAPTURE=1 node tests/auth-login-browser.mjs` Chrome 및 `PLAYWRIGHT_BROWSER=webkit node tests/auth-login-browser.mjs` WebKit 통과. 320/390/768px에서 원의 모든 위치·크기·흐림·clip 값을 직접 확인하고, 1024/1280/1440px 웹과 함께 기존 로그인 동작도 검증했다.
- 390px 라이트·다크 캡처를 확인해 원의 중심이 화면 중앙이 아닌 오른쪽에 있고 오른쪽 가장자리를 넘어 걸치는 것을 검토했다. 재방문 원 숨김과 시스템 테마 전환, 입력 오류·초대·줄인 모션 회귀도 통과했다.
- 원본 `/Users/msyu/study/lestly`에서 작업했고 별도 worktree/clone은 만들지 않았다. 진행 중인 두 `.doan/canvases/lestly-concept-6-blend*.html` 변경은 이 커밋에서 제외한다. 검증 서버·브라우저는 종료했다.
