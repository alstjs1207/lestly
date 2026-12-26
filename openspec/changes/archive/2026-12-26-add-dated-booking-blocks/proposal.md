## Why
사용자가 특정 날짜·클래스·회차의 신규 학생 예약 차단과 3회 코드 리뷰, DB 적용·preview 검증·main 운영 배포를 요청했다. 현재 BOOK-004는 반복 요일만 차단한다.

## What Changes
- 날짜 전체·클래스 하루·클래스 시작 시각별 차단을 설정과 일정표에서 등록·조회·해제한다.
- 기존 BOOK-004·SER-004대로 관리자 직접 등록은 안내 후 허용한다. 기존 예약·출결·취소 스냅샷·수강권 원장·알림은 변경하지 않는다.
- BOOK-008에 DB 동시성·권한·일관된 조회·저장 판정을 추가한다. SET-001·SER-005·SEC-001의 조직 경계를 유지한다.

## Capabilities
### New Capabilities
없음.
### Modified Capabilities
- `booking`: BOOK-008 특정 날짜·클래스·시작 시각 차단.

검토 연결: BOOK-003·BOOK-004·BOOK-008, SER-004·SER-005, SET-001·SET-003, SEC-001, ATT-002, NOT-002, STU-001, PLAT-001·PLAT-003, SPEC-001. 격리 SQL의 ATT-002 변경 충돌 검증은 UTC 자정에도 실제 편집 가능한 당일 예약을 사용하도록 fixture만 보정한다.

## Impact
새 booking_blocks 테이블과 제한된 관리자 RPC, 신규 INSERT 트리거, 기존 예약 가능 조회를 새 마이그레이션 0051로 확장한다. 고객 예약 데이터 변경 없이 기존 앱과 호환된다. 관리자 메모는 학생·익명에 공개하지 않는다.
