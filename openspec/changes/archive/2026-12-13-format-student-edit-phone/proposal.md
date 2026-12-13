## Why

수강생 수정 화면의 전화번호와 보호자 연락처는 입력할 때만 하이픈을 붙여, 숫자로 저장된 기존 번호는 처음 열 때 하이픈 없이 표시됐다.

## What Changes

수정 폼의 초기 전화번호와 보호자 연락처에 기존 전화번호 표시 함수를 적용한다. 입력 중 포맷팅과 저장·중복 검사 정책은 유지한다.

## Capabilities

### Modified Capabilities
- student-management (STU-001)

## Impact

공용 수강생 폼의 초기 표시만 변경한다. DB 변경이나 외부 서비스 호출은 없다.
