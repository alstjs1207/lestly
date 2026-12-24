## 작업 범위

- 원본 프로젝트: `/Users/msyu/study/lestly`, 로컬 `preview`.
- 시작 커밋: `4dcf94ee6b53f106c6f3a4737526edc6cd2ecf3e`.
- 기존 미추적 정책 제안은 같은 채팅에서 작성한 것이며 이번에 승인된 서버·DB 기능으로 이어서 구현했다.
- 화면·컴포넌트는 수정하지 않는다. 기존 서버 API와 query helper·스키마·라우트·타입·신규 SQL·테스트·명세만 변경한다.
- 커밋·푸시·실제 DB 적용·배포·외부 발송은 수행하지 않는다. 별도 worktree·clone·전체 복사본을 생성하지 않아 폴더 정리 대상은 없다.

## 구현 증거

`0049_manual_lesson_passes.sql`은 기존 예약을 기간제로 유지하고 수강권 테이블·RPC·권한과 신규 예약 차감 트리거를 추가한다. 수강권 양식·수동 발급·다수 발급·잔여 조회·관리·조정·기간 단축/연장·발급 취소·원장을 제공한다.

학생/관리자 예약·취소 API에 연결하고 반복·이동·재배정·회원 lifecycle·출결의 횟수 처리를 DB 트랜잭션 안에서 수행한다. 예약 물리 삭제 후에도 배분·이벤트 스냅샷을 유지한다. 회원 조회는 본인·조직 범위와 내부 메모 분리를 강제한다. 도안용 계약은 `api.md`와 `app/features/lesson-passes/types.ts`에 있다.

## 실행 환경과 명령

Node `v24.24.0`을 임시 경로에 준비해 프로젝트가 요구하는 Node 24.x에서 검증했다. 프로젝트 `package.json`·`package-lock.json`은 변경하지 않았다. 앱 번들의 Node는 macOS 네이티브 모듈 서명 제약 때문에 빌드용으로 사용하지 않고 별도 임시 Node 런타임을 사용했다.

```sh
npm run spec:index
npm run spec:check
npm run test:unit
npm run test:db
npm run typecheck
npm run verify:local
npm run spec -- validate add-manual-lesson-passes --strict --no-interactive
```

최종 `verify:local`은 종료 코드 0으로 성공했다. 명세 도구 테스트 10개, 단위 테스트 292개, 격리 SQL 검사 305개, 타입·프로덕션 빌드, 기존 SSR 7종이 통과했다. archive 후 현재 명세 15개·변경 이력 58개와 76개 요구사항·233개 시나리오·643개 파일의 근거 연결 검사도 통과했다.

전체 검증 이후 명시적으로 선택한 유효 수강권으로 이동할 때 권 교체를 반영하도록 보완했으며, 해당 교체·재배분을 포함한 최종 `test:db` 305개를 다시 실행해 종료 코드 0을 확인했다. `spec:changed -- HEAD`와 `git diff --check`도 성공했다.

보존 로그:
- `/Users/msyu/study/output/lestly-lesson-passes-20261223/verify-local.log`
- `/Users/msyu/study/output/lestly-lesson-passes-20261223/final-db.log`
- `/Users/msyu/study/output/lestly-lesson-passes-20261223/spec-changed.log`

change는 `2026-12-23-add-manual-lesson-passes`로 archive하고 현재 명세에 동기화했다. HEAD는 시작 커밋과 동일하고 모든 변경은 커밋하지 않은 작업 트리에 남겨 뒀다. 화면/컴포넌트 파일 변경이 없음을 확인했다.

## 검증한 핵심 사례

- 기존 예약의 시간·출결·취소 규칙 보존, 소급 차감 없음, 최종 마이그레이션 이후 기간제 생성·이동·직접 취소 유지.
- 권한·조직·본인 범위, 원장 직접 접근 및 수강권 예약 일반 DELETE 차단, 내부 메모 비노출.
- 발급·예약·관리 재시도 멱등성, 명시한 권 소진 시 다른 권 임의 차감 금지.
- 잔여 부족·다중 행 쓰기·반복 전체 롤백, 시각순 권 배분, 2타임×5주=10회, 첫 회차 취소 뒤 묶음 유지.
- 기한 내 복원·기한 이후 차감 유지·사유 있는 예외·업체 사유 복원, 만료권 복원과 연장.
- 결석 차감 유지, 명시적 복원, 잔여 부족 시 출결 정정 전체 롤백, 확인 뒤 재차감과 재시도.
- 프로필 기간 단축 시 수강권 예약 보존, 수강 종료/복귀 시 횟수 복원 및 예약 자동 복구 없음.
- 이동 시 차감 유지, 회원 재배정 실패 시 원래 예약/잔액 유지, 양식 변경 뒤 발급 스냅샷 유지, 만료 단축/취소의 최신 영향 확인.
- KST 유효 기간 양 끝 포함, 미래 시작권, 범위 밖 거절, 종료일 당일 시작하는 자정 넘는 수업.

## 한계와 후속 작업

PGlite는 격리된 단일 연결 DB다. 마지막 1회에 대한 다중 행 원자성·잠금 사용은 확인했지만 실제 별도 PostgreSQL 연결의 동시 경합·PostgREST schema cache/관계 추론은 검증하지 않았다. 실제 DB 적용·연결 경합·배포는 별도 요청 범위다.

기존 SSR은 기존 화면의 회귀 검증이다. 신규 수강권 화면·브라우저 상호작용·결제·금전 환불·실기기 알림을 검증했다고 주장하지 않는다. 수강권 UI는 사용자 요청대로 도안에서 후속 구현한다.
