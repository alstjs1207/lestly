## 구현 및 검증

- [x] 320px에서 긴 클래스명과 날짜 입력으로 문서 폭이 724px이 되는 문제를 재현하고 모바일 레이아웃을 수정한다.
- [x] 브라우저에서 뷰포트별 너비와 날짜 선택·출결 저장을 검증한다.

검증 통과: `npm run build`, `npm run test:attendance:ssr`, `PLAYWRIGHT_CHANNEL=chrome node tests/admin-schedule-dock-browser.mjs`. 320·375·390·430px의 문서 폭과 가로 스크롤 위치, 320px의 미확인 목록·저장 확인창을 점검했다. 미결 정책 질문 없음.
