## MODIFIED Requirements

### Requirement: PAY-001 운영 결제 데모 비활성

시스템 SHALL production에서 결제 데모 checkout·success를 404로 차단한다. 비운영 환경에서도 테스트 secret 형식이 유효할 때만 데모를 허용한다. 실제 수강료 청구·금전 환불 기능을 제공한다고 간주하지 않는다. 수동 발급 수강권의 회차 관리는 결제 데모와 독립된 lesson-passes 계약을 따른다.

#### Scenario: 운영 요청

- **WHEN** 테스트 키가 있어도 production에서 데모 결제를 요청한다
- **THEN** 404로 거절하고 외부 결제 승인을 호출하지 않는다.
