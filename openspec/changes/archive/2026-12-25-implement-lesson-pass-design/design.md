## Context
기준 시안은 `.doan/canvases/lestly-lesson-pass-admin.html`, `lestly-lesson-pass-admin-mobile.html`, `lestly-lesson-pass-student.html` 및 첨부 검토 문서이다.

## Decisions
관리자 화면은 기존 시안 6 레이아웃과 토큰을 사용한다. 수강권 하나에 클래스 하나를 선택한다. 이름은 클래스 이름+수강권으로 자동 생성하며 수동 이름은 보존한다. 상태는 발급 취소→만료→사용 전→예약 가능→전량 예약 중→소진 순서로 KST 기준 계산한다. 20회 이하는 개별 칸, 초과는 비율 막대다.

발급과 관리는 동일 payload 재시도에 같은 요청 키를 사용한다. 기간 단축·취소는 0건도 영향 token을 조회하고 409 후 최신 정보를 다시 확인한다. 회원 이름·전화번호는 관리자 인증 및 조직 범위를 확인한 loader에서 조회한다. 학생은 기존 공개 RPC projection만 사용한다.

## Risks
0049와 후속 마이그레이션이 실제 DB에 적용되지 않은 환경에서는 수강권 화면을 사용할 수 없다. 실연결 경합과 PostgREST 검증은 로컬 검증과 분리한다. 시안에 결과 화면이 없는 문의 전송 등은 임의로 추가하지 않는다.
