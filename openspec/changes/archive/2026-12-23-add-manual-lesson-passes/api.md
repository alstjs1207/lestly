# 도안 화면 작업용 수강권 API

서버·DB 기능만 구현했다. 기존 화면은 기간제 입력을 전제로 하므로 도안에서 아래 계약을 연결해야 한다. 새 마이그레이션 `0049_manual_lesson_passes.sql`은 로컬 격리 검증만 수행하며 실제 Supabase에 적용하지 않았다. 실제 적용과 배포 전에는 연결된 서버에서 새 API를 사용할 수 없다.

인증은 기존 Supabase 세션 쿠키를 사용한다. 쓰기 요청은 같은 출처의 POST여야 하며 신규 수강권 관리 API는 `Content-Type: application/json`을 사용한다. 조회 응답은 `private, no-store`다. 조직 ID·회원 ID로 권한을 위임하지 않으며 서버와 DB가 권한을 다시 검사한다.

## 관리자 발급·관리

`GET /api/admin/lesson-passes`는 권한 있는 업체의 발급권 목록을 반환한다. `organization_id`를 생략하면 기존 관리자 조직 선택 규칙을 사용하고, 지정하면 그 조직의 관리자 권한을 검증한다.

| query | 응답 |
| --- | --- |
| `student_id=<uuid>` | 해당 회원의 권 목록 |
| `view=templates` | 발급 양식 목록 |
| `view=history&pass_id=<uuid>` | 권의 변경·사용 이력 |
| `view=impact&pass_id=<uuid>` | 발급 취소 영향과 확인 토큰 |
| `view=impact&pass_id=<uuid>&expires_on=2027-03-31` | 만료일 단축 영향과 확인 토큰 |

`POST /api/admin/lesson-passes`에 아래 명령을 보낸다. 성공 응답은 `{ "success": true, "result": ... }`다. `request_key`는 클라이언트에서 한 작업당 UUID 하나를 만들고 같은 내용의 재시도에 그대로 사용한다. 내용을 수정한 새 작업에는 새 키가 필요하다.

```json
{
  "operation": "issue",
  "request_key": "10000000-0000-4000-8000-000000000001",
  "values": {
    "student_ids": ["10000000-0000-4000-8000-000000000002"],
    "name": "요가 10회권",
    "credits": 10,
    "starts_on": "2027-01-01",
    "expires_on": "2027-03-31",
    "program_ids": [1, 2],
    "reason": "업체 결제 후 발급",
    "internal_note": "관리자에게만 공개"
  }
}
```

`student_ids`는 1~50명의 고유 UUID이며 다수 발급은 전체 성공/실패다. 결과는 발급권 UUID 배열이다. `values.template_id`가 있으면 양식의 이름·횟수·클래스를 복사한다. 종료일을 생략하면 양식의 개월 수로 계산한다. 직접 발급은 이름·횟수·클래스·시작/종료일을 모두 요구한다.

| operation | 추가 필드 | result |
| --- | --- | --- |
| `template` | `values: {name, credits, valid_months, program_ids, archived?}`, 수정 시 `template_id`, `version` | 양식 UUID |
| `program-mode` | `program_id`, `mode: "course_period" 또는 "lesson_pass"` | 없음 |
| `manage` | `pass_id`, 최신 `version`, `request_key`, 아래 `values` | 권 ID·최신 버전·잔여 |
| `refund-attendance` | `schedule_id`, 최신 `attendance_version`, `reason` | 없음 |

관리 `values`는 다음 중 하나다.

```json
{ "operation": "adjust", "delta": 1, "reason": "보상 1회" }
```

```json
{ "operation": "extend", "expires_on": "2027-04-30", "reason": "보상 연장" }
```

```json
{ "operation": "shorten", "expires_on": "2027-03-01", "confirmation": "영향 조회의 token", "reason": "기간 정정" }
```

```json
{ "operation": "revoke", "confirmation": "영향 조회의 token", "reason": "오발급 취소" }
```

단축·발급 취소는 영향이 0건이어도 최신 토큰을 제출한다. 다른 요청으로 권·예약이 바뀌면 409로 다시 확인한다. 차감과 복원도 권 버전을 올리므로 관리 명령 직전에 목록을 갱신해야 한다.

## 회원 잔여 횟수와 이력

`GET /api/lesson-passes?organization_id=<uuid>`는 인증한 본인의 권만 반환한다. `student_id`로 다른 회원을 지정할 수 없다.

- `program_id=<id>&date=YYYY-MM-DD`: 선택 클래스·수업일에 맞는 `usable` 여부를 함께 반환한다.
- `pass_id=<uuid>`: 본인 권의 사용·변경 이력을 반환한다.
- `remaining`: 차감·복원·조정 후 남은 횟수. 만료·취소권도 역사적인 잔여 숫자는 유지한다.
- `reserved`: 아직 시작하지 않은 유효 차감 건수.
- `used`: 시작한 차감과 취소 시 차감 유지를 확정한 건수. 출석 횟수와 다르다.
- `usable`: 현재 회원 상태와 선택한 수업일·클래스·권 상태·잔여가 신규 예약 조건에 맞는지 표시한다. 시간표·정원·시간 중복은 예약 가능 시간 API에서 별도로 확인한다.

응답 타입은 `app/features/lesson-passes/types.ts`를 참조한다. 만료·취소권의 `remaining`을 예약 가능 횟수로 표시하지 않는다. 회원 목록·이력에는 관리자 메모·내부 사유·담당자 정보를 반환하지 않는다.

## 기존 예약 API에 추가한 필드

기존 예약 API는 계속 form data를 받는다. 기간제 필드·기본 동작은 유지한다.

| API | 추가 필드 |
| --- | --- |
| `POST /api/schedules/create` | `lesson_pass_id`, `request_key` |
| `POST /api/admin/schedules/create` | `lesson_pass_id`(단일 회원만), `request_key`, 반복 시 `repeat_until` 또는 `repeat_count` 중 하나 |
| `POST /api/admin/schedules/:id/update` | `lesson_pass_id`(권 교체 확인 후) |
| `POST /api/admin/schedules/:id/delete` | `cancellation_reason=member 또는 company`, `restore_credit=true 또는 false`(생략 시 정책 기본값), `cancellation_note` |
| `POST /api/schedules/:id/delete` | 기존 필드 유지. 권 연결 예약이면 취소 RPC로 원래 권에 복원 |

학생 예약은 기존 `cancellation_policy`와 `accept_no_cancellation` 확인을 계속 보낸다. 표시한 권과 저장할 권을 고정하려면 `lesson_pass_id`를 반드시 제출한다. 생략하면 DB가 자동 배분하며 명시한 권은 임의로 교체하지 않는다.

수강권제 반복의 `repeat_count`는 회원 한 명당 **전체 타임을 합한 실제 예약 건수**다. 예를 들어 타임 2개와 총 10건은 5주다. 기간제의 수강 종료일까지 반복하는 기존 동작은 유지한다. 회원 한 명의 어느 회차라도 실패하면 전체 요청을 저장하지 않는다.

관리자 취소의 업체 사유는 항상 복원한다. 회원 사유는 예약 당시 기한에 따라 기본값을 정하고, 그 기본값을 바꾸려면 메모가 필요하다. 결석 표시는 자동 복원하지 않으며 `refund-attendance`는 시작된 수강권 예약의 사유 있는 복원이다. 결석 예외 복원이나 업체 사유 보상에 사용하고 출결 상태 자체는 변경하지 않는다.

예외 복원한 결석을 출석·미확인으로 정정할 때는 `saveAttendance(client, organizationId, changes, true)` 서버 helper 또는 인증한 관리자용 `save_attendance_with_passes` RPC의 `p_confirm_recharge=true`를 사용한다. 잔여 부족이면 출결과 원장을 함께 롤백한다.

신규·일괄 회원 등록 form에 `registration_mode=lesson_pass`를 보내면 프로필 수강 기간을 생략할 수 있다. 기존 기본값은 기간제이며 이 선택 자체로 권을 발급하지 않는다.

## 오류와 화면 연결 주의점

409의 `lesson_pass_conflict`, `lesson_pass_request_conflict`, `lesson_pass_confirmation_required`는 최신 조회·재확인으로 처리한다. 후자는 `impact`에 최신 영향 정보를 포함한다. 예약 실패의 `lesson_pass_unavailable`은 권 없음·기간/클래스 불일치·잔여 부족을 의미한다. 실패 응답을 성공으로 처리하거나 자동으로 다른 권을 차감하지 않는다.

기존 화면의 기간 필수 안내·회원 날짜 필터·수강권 선택·취소 복원 확인·상태 표시는 도안 작업에서 예약 방식별로 연결한다. 이번 작업은 화면/컴포넌트를 구현하지 않는다. 결제·금전 환불 버튼도 추가하지 않는다.
