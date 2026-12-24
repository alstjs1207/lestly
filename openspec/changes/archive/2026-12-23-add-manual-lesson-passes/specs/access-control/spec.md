## MODIFIED Requirements

### Requirement: SEC-001 조직 역할과 서비스 관리자

시스템 SHALL 조직 멤버십의 ADMIN/STUDENT와 NORMAL/GRADUATE/DELETED를 구분한다. 조직 관리자는 해당 조직의 NORMAL ADMIN이어야 하며 서비스 전체 관리자는 현재 인증 서비스의 app_metadata.role=super_admin으로 확인한다. 별도 owner 조직 역할을 가정하지 않는다.


시스템 SHALL 수강권 원장·발급권은 직접 클라이언트 읽기·쓰기를 차단하고 인증한 조직 관리자 또는 본인의 공개용 RPC만 제공한다. 학생 공개 이력에는 관리자 메모·내부 사유·담당자 정보를 노출하지 않는다.

#### Scenario: 권한 회수

- **WHEN** 과거 토큰에 서비스 관리자 값이 있으나 현재 인증 정보에서 회수되었다
- **THEN** 과거 메타데이터만으로 서비스 관리 기능을 허용하지 않는다.

#### Scenario: 수강권 조직 격리

- **WHEN** 다른 업체 관리자 또는 회원이 타 조직·타인의 수강권에 접근한다
- **THEN** 조회·발급·조정·취소를 거절하고 원장을 유지한다.
