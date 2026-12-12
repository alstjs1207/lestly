## 작업

- [x] WebKit에서 변경 전 날짜 입력기의 최소 너비에 따른 가로 넘침 재현
- [x] 달력 터치 영역과 검색 입력 크기 수정
- [x] 모바일 브라우저 검증 및 전체 로컬 검사

`npm run verify:local` 통과. 빌드 후 `PLAYWRIGHT_BROWSER=webkit node tests/admin-schedule-dock-browser.mjs`와 `PLAYWRIGHT_CHANNEL=chrome node tests/admin-schedule-dock-browser.mjs`를 각각 통과했다. 날짜 입력기에 90px 최소 너비를 준 390px 화면에서 문서 폭이 430px에서 390px로 줄었다. 달력 버튼을 누를 수 있고 날짜 줄 마지막 항목을 선택해도 문서의 가로 스크롤 위치는 0이었다. 검증에는 모바일 브라우저 에뮬레이션과 로컬 테스트 데이터를 사용했다.
