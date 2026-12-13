## 구현 및 검증

- [x] 확인창을 새로 열 때 직전 요청의 결과를 초기화한다.
- [x] 로컬 회차 데이터로 모바일 이동 실패 → 닫기 → 그만두기 → 새 이동 확인창 열기를 검증한다. 실패 직후에는 충돌 안내가 보이고 다시 열린 창에는 안내가 없다.

Node 24.22.2에서 npm run test:unit (265건), Sentry 외부 업로드를 끈 npm run build, PLAYWRIGHT_CHANNEL=chrome node tests/admin-schedule-dock-browser.mjs, npm run spec:check 통과. 미결 정책 질문 없음.
