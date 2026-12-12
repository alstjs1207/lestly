## 구현 및 검증

- [x] 일정표 명단과 회차 목록에서 중복 날짜를 제거하고 시간 범위를 함께 표시한다.
- [x] SSR과 브라우저에서 긴 클래스명, 시간 줄바꿈, 전체 명단 날짜를 검증한다.

검증 통과: `npm run build`, `npm run test:booking-policy:ssr`, `PLAYWRIGHT_CHANNEL=chrome node tests/admin-schedule-dock-browser.mjs` (320·390·1280px). 미결 정책 질문 없음.
