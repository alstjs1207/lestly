## 구현 및 검증

- [x] 주간 스와이프와 방향 전환 효과를 적용한다.
- [x] 모바일 브라우저에서 주 이동, 세로 제스처, 회차 탭과 가로 폭을 검증한다.

검증 통과: `npm run build`, `npm run test:booking-policy:ssr`, `PLAYWRIGHT_CHANNEL=chrome node tests/admin-schedule-dock-browser.mjs`. Chrome 터치 입력으로 앞뒤 이동, 작은 움직임, 세로 제스처, 클래스 필터, 회차 탭, 움직임 줄이기 및 화살표를 확인했다. 미결 정책 질문 없음.
