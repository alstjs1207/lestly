## MODIFIED Requirements

### Requirement: ATT-001 출결 상태와 이력

시스템 SHALL 출결을 PENDING/PRESENT/ABSENT로 관리하고 시작 전 수업의 입력을 거절한다. ABSENT는 예약 행을 보존하면서 cancelled_at을 설정하고 정원·일반 일정·학습 집계에서 제외한다. 변경마다 담당자·버전·당시 수업 정보 이력을 보존한다.

#### Scenario: 결석 처리

- **WHEN** 시작된 수업을 ABSENT로 저장한다
- **THEN** 예약과 출결 이력을 유지하며 자리를 비우고 미발송 안내를 중단한다.

#### Scenario: 출결 회차 시간 범위

- **WHEN** 관리자가 모바일에서 출결 회차를 확인한다
- **THEN** 제목에 시작·종료 시각과 클래스 이름을 함께 표시한다.
