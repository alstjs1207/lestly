## 구현 및 검증

- [x] 행 제목·회차 테두리와 시간 경계 갱신을 구현한다.
- [x] 로컬 브라우저에서 시작·종료, 겹치는 회차 및 두 화면의 표시를 검증한다.

검증 통과: `npm run build`, `npm run test:unit` (265개), `npm run test:booking-policy:ssr`, `PLAYWRIGHT_CHANNEL=chrome node tests/admin-schedule-dock-browser.mjs`. 로컬 시계로 시작 전·진행 중·마지막 회차 종료를 재현해 홈·일정 및 다크 모드 테두리를 확인했다. 미결 정책 질문 없음.
