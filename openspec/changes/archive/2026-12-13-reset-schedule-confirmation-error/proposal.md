## Why

예약 이동 실패 후 그만두고 다시 시도하면 이전 요청의 오류가 새 확인창에도 표시됐다.

## What Changes

이동·취소 확인창을 열 때 직전 요청 결과를 초기화한다.

## Capabilities

### Modified Capabilities
- recurring-schedules (SER-005)

## Impact

관리자 일정표의 예약 확인창과 모바일 브라우저 회귀 검사.
