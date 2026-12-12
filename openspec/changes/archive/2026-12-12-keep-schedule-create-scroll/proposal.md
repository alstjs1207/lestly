## Why

모바일 일정 등록에서 아래로 스크롤한 뒤 수강생을 고르거나 추가 목록을 열면 화면이 날짜 줄 근처로 다시 올라갔다. 선택한 날짜 버튼의 인라인 ref가 렌더마다 `scrollIntoView({ block: "nearest" })`를 호출해 페이지 세로 위치까지 움직였기 때문이다.

## What Changes

선택 날짜를 가로 날짜 줄 안으로 맞추는 동작은 날짜가 바뀔 때만 실행하고, 날짜 줄의 가로 스크롤만 조정한다. 페이지 세로 위치는 바꾸지 않는다. 예약 저장 규칙과 서버 동작은 바꾸지 않는다.

## Impact

SER-005의 모바일 일정 등록 화면 조작을 수정한다. `app/features/admin/components/schedule-create-form.tsx`만 변경한다. API·SQL·권한·예약 정책 변경 없음.
