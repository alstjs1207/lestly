## 1. 구현
- [x] 명세·DB·서버·설정·일정표·학생 예약 안내를 연결한다.
- [x] 권한·범위·기존 예약/원장/알림 보존·재시도·해제를 검증한다.

## 2. 검증과 리뷰
- [x] 코드 리뷰 1회: 정책·DB·권한·동시성 개선.
- [x] 코드 리뷰 2회: 서버·UI·오래된 응답·모바일 개선.
- [x] 코드 리뷰 3회: 전체 변경·회귀·배포 준비 개선.
- [x] npm run verify:local 실행 성공: 명세·도구 테스트, 단위 306개, 격리 SQL 312개, 타입·빌드·SSR 7종. Chromium·WebKit 브라우저도 통과.
- [x] 현재 명세 승격과 함께 BOOK-008 policy-map을 연결하고 source-index·spec:check·change 검증·archive를 마친다.

## 3. 배포 준비
- [x] 0051만 적용하는 백업·트랜잭션·데이터 보존 검증 도구와 읽기 전용/rollback postflight를 준비하고 현재 DB 0050·함수 일치를 읽기 전용 확인한다.

사용자가 승인한 실제 DB 적용·preview·main 배포는 `docs/booking-blocks-release-20261226.md`의 순서로 수행한다. 실제 배포 결과는 원본 밖 `output/lestly-booking-blocks-release-20261226/`에 기록하며 이 구현 archive를 배포 완료 증거로 간주하지 않는다.
