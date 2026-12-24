# 수강권 관리 DB·preview·운영 릴리스

사용자가 2026-12-25(KST) DB 적용, 커밋·푸시, preview 검증, main 병합과 운영 배포를 승인했다. 원본 `/Users/msyu/study/lestly`의 `preview`에서 진행하며 별도 worktree·clone을 만들지 않는다.

## DB 적용

- `sql/operations/20261225_apply_lesson_passes.mjs`는 기본값이 읽기 전용이다. `--apply`는 0047·0048의 이력·해시와 교체할 기존 함수 본문을 확인한 뒤 0049·0050만 한 트랜잭션에서 적용한다.
- 기존 public 테이블 전체를 잠그고 데이터, 함수, 칼럼, 제약, 트리거, 인덱스, 권한, 시퀀스, 마이그레이션 이력을 `.vercel/backups/`에 0600 권한으로 저장·재확인했다. 비공개 원본 백업은 Git에 포함하지 않는다.
- 최초 시도는 RLS 결과의 배열 프로토타입 비교 오류로 전체 롤백됐다. 비교기를 고친 후 2026-12-24 17:43 UTC에 0049·0050 적용을 커밋했다. 기존 public 22개 테이블의 데이터 지문, 예약 2,547건과 기존 RLS 정책이 동일하다. 기존 클래스·예약은 기간제로 유지하며 소급 차감하지 않았다.
- 새 수강권 테이블 5개의 RLS와 직접 조회 차단, 공개 RPC의 익명 차단·로그인 실행 권한을 검증했다. 기존 관리자 권한으로 조회 RPC를 읽기 전용 실행했고 PostgREST 익명 요청은 401이었다. 실제 수강권이나 예약을 시험 발급·생성하지 않았다.
- 실행 결과: `sql/operations/20261225_lesson_passes_{preflight,apply,postflight}.result.json`.
- 적용 SQL SHA-256: 0049 `232b69babbe69544b3b2c3ac0f626e5fcff71caeea3289df25901086c19f7abe`, 0050 `85facb875b691ffba48727827cd52ae1b6b49e7046fa32a45ab412d960fb93c8`.

## 앱 검증과 배포

구현·로컬 검증은 `openspec/changes/archive/2026-12-25-implement-lesson-pass-design/verification.md`를 따른다. 배포 준비 시 `npm run verify:local`을 다시 실행한다. GitHub CI 및 Vercel의 commit SHA·Ready 상태를 각각 확인한 후 preview 검증본을 main에 병합한다. 배포 완료 SHA·URL·검사 결과는 원본 밖 `output/lestly-lesson-passes-release-20261225/`에 보존한다.

이 릴리스는 PASS-001~011의 기존 정책을 배포하며 새 정책을 추가하지 않는다. main 배포 시 DB 마이그레이션을 다시 적용하지 않는다. 기존 예약, 출석 집계, 회고, 상담 중단과 결제 데모 제한을 유지한다.
