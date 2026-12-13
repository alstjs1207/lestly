## 실행 근거 — 2026-12-13

- 원본 `/Users/msyu/study/lestly`, 작업 시작 `preview` HEAD `4d8ce11`. 별도 작업 폴더는 만들지 않았다. 작업 시작 전부터 변경된 `.doan/canvases/lestly-concept-6-blend.html`은 수정하지 않았다. 최초 DB 복구 시 커밋·푸시는 하지 않았으며, 후속 사용자 요청에 따라 이번 수정 파일만 preview 커밋·푸시·배포 대상으로 준비했다.
- 실제 Supabase REST 조회: 적용 전 `403`, `42501`, `permission denied for table student_invites`. information_schema와 has_table_privilege에서 service_role의 SELECT·INSERT·UPDATE 부재를 확인했다.
- `npm run spec:index`: 새 migration은 identity/access-control, 운영 스크립트는 platform 분류를 확인했다.
- `PATH=/Users/msyu/.npm/_npx/ef8b185be06dfeb4/node_modules/node/bin:$PATH npm run verify:local`: exit 0, Node 24.22.1. 명세, 명세 도구 10건, 단위 272건, 격리 SQL 291건, 타입, 빌드, SSR 7종 통과. 처음 사용한 앱 번들 Node 24.22.3은 macOS 네이티브 모듈 서명 제한으로 타입 생성에서 중단되어 일반 Node 24.22.1로 전체 명령을 다시 실행해 통과했다.
- 격리 SQL: 기본 service_role 테이블 권한을 제거해 조회·폐기 실패를 재현하고, 0048을 두 번 적용한 뒤 발급·재발급과 조직 불일치 거절을 확인했다. 일반 사용자 권한 불변 및 DELETE 권한 미추가를 검증했다.
- `npm run spec -- validate fix-student-invite-server-privileges --strict`: 통과.
- `node sql/operations/20261213_student_invite_privileges.mjs`: 읽기 전용 preflight 통과. 선행 마이그레이션 해시가 일치하고 세 권한이 없는 것을 확인했다.
- `node sql/operations/20261213_student_invite_privileges.mjs --apply`: 0048 적용 완료. `.vercel/backups/0048-invite-privileges-before-1797149153400.json`을 mode 0600으로 저장하고 읽어 검증했다. 같은 트랜잭션에서 마이그레이션 ledger 기록과 모든 public 테이블 행·RLS·cron·관련 없는 권한의 전후 불변을 확인했다. 예약 1,087건과 기존 초대 0건 등 데이터는 그대로다.
- 적용 후 REST 조회 `200`. 실제 service_role에서 기존 NORMAL·미연결 수강생의 초대 생성 → 폐기 → 재발급을 한 트랜잭션에서 검증한 뒤 의도적으로 전체 롤백했다. 검증 후 초대 데이터가 원본과 같음을 확인했다. 근거: `sql/operations/20261213_student_invite_privileges_{preflight,apply,live}.result.json`.
- `npm run spec -- archive fix-student-invite-server-privileges --yes`로 현재 명세를 반영하고 archive했다. archive 후 완료 체크 기록을 갱신하고 `npm run spec:check`로 다시 확인했다.

## 범위와 한계

앱 재배포 없이 서버 역할 권한만 복구했다. 브라우저의 현재 로그인 조직에는 수강 중 수강생이 없어 해당 세션에서 버튼 클릭 완료를 검증하지는 못했다. 원인인 REST 권한 오류 해소와 실제 DB 생성·재발급을 별도로 확인했다. 소셜 계정으로 링크를 소비하는 과정은 이번 실제 검증에서 실행하지 않았다. 새 정책 질문은 없다.
