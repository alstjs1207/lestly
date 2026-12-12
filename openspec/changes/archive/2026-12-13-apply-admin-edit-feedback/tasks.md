## 구현 및 검증

- [x] 클래스 수정 확인 시트와 신규 회차 제거를 적용한다.
- [x] 관리자 쓰기 결과와 일정 등록 오류 표시를 도안에 맞춘다.
- [x] 로컬 Chrome에서 변경 취소·저장·알림과 일정 등록 실패 시 선택 유지를 확인했다.

검증 통과: `npm run verify:local` (단위 265개, 격리 SQL, 타입, 빌드, SSR 포함), `PLAYWRIGHT_CHANNEL=chrome node tests/admin-schedule-dock-browser.mjs` (저장 후 도착 화면, 중복 표시 방지, 출결 건수·취소 안내, 누르기·시간 종료). 예약 되돌리기와 관리자 밖 알림 모양은 도안의 미결 항목으로 유지한다.
