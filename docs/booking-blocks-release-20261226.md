# 특정 날짜 예약 차단 릴리스

사용자가 특정 날짜·클래스·회차의 학생 신규 예약 차단, 기존 예약 보존, 코드 리뷰 3회, DB 마이그레이션과 preview 검증 후 main 운영 배포를 승인했다. 원본 `/Users/msyu/study/lestly`의 `preview`에서 작업하며 별도 worktree·clone을 만들지 않는다.

## 구현·검증
구현 검증과 3회 리뷰 기록은 `openspec/changes/archive/2026-12-26-add-dated-booking-blocks/verification.md`를 따른다. BOOK-008은 날짜 전체·클래스 하루·클래스 시작 시각을 기준으로 새 학생 신청을 차단한다. 기존 예약·출결·취소 스냅샷·수강권 원장·예약 알림은 유지하고 관리자 직접 등록은 안내 후 허용한다. 클래스 시간표·요일 휴무와 별개이며 해제는 다른 예약 제한을 열지 않는다.

## DB 적용 절차
- `sql/operations/20261226_apply_booking_blocks.mjs`의 기본은 읽기 전용이다. 0049·0050 해시와 교체할 현재 예약 조회 함수 본문을 확인한다.
- `--apply`는 0051만 적용한다. 기존 public 전체 테이블을 잠근 뒤 데이터·정의·제약·트리거·인덱스·권한·시퀀스·이력을 `.vercel/backups/`의 0600 파일에 저장하고 읽어 검증한다. 비공개 백업은 Git에 포함하지 않는다.
- 하나의 트랜잭션에서 새 테이블/함수/INSERT 트리거/예약 조회를 적용하고 모든 기존 테이블 데이터 지문·기존 RLS·무관 함수 정의가 같음을 검증한 뒤 커밋한다. 차단 기본 데이터나 고객 예약을 변경하지 않는다.
- `20261226_verify_booking_blocks.mjs`는 관리자 읽기 RPC와 익명 차단을 확인한다. `--lock-probe`는 두 연결에서 조직 잠금 유지·해제를 검증하며 만든 차단은 항상 롤백한다.

## 앱 배포 절차
전체 로컬 검증과 3회 리뷰 후 DB를 적용한다. preview를 커밋·푸시하고 해당 SHA의 GitHub CI 및 Vercel 성공을 확인한다. preview 접근 보호를 유지하고 가능한 HTTP·배포 산출물 검사를 수행한다. 검증한 preview를 main에 병합하고 같은 방식으로 운영 배포와 `https://lestly.io`를 확인한다. main 배포에서 공유 DB 마이그레이션을 다시 실행하지 않는다.

실제 실행 결과·SHA·배포 URL·CI·HTTP·브라우저 증거는 `/Users/msyu/study/output/lestly-booking-blocks-release-20261226/`에 보존한다. 이 문서는 절차이며 실행 완료를 주장하지 않는다.

## DB 실제 실행 결과
2026-12-26 00:43 UTC에 0051만 적용했다. 기존 public 27개 테이블과 예약 2,547건의 전후 지문·기존 RLS가 동일하다. 새 차단 기본 데이터는 없고 고객 예약·수강권을 시험 생성하지 않았다. 관리자 읽기·익명 401·두 연결 잠금의 rollback-only 검증이 성공했다. 실행 결과는 `sql/operations/20261226_booking_blocks_{preflight,apply,postflight}.result.json`과 위 외부 릴리스 폴더에 보존한다.
