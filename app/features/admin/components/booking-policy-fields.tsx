import { useState } from "react";

import {
  type BookingPolicy,
  bookingPolicySchema,
  formatDuration,
} from "~/features/app-settings/booking-policy";
import type { CancellationPolicy } from "~/features/app-settings/cancellation-policy";

import { allowedLengthsWithDefault } from "../utils/settings-format";
import { CancellationPolicyFields } from "./cancellation-policy-fields";

export function ClassDefaultsFields({
  policy,
  capacity,
}: {
  policy: BookingPolicy;
  capacity: number;
}) {
  const [defaultMinutes, setDefaultMinutes] = useState(
    String(policy.defaultDurationMinutes),
  );
  const minutes = defaultMinutes === "" ? NaN : Number(defaultMinutes);
  const lengths = allowedLengthsWithDefault(policy.durationMinutes, minutes);
  const parsed = bookingPolicySchema.safeParse({
    ...policy,
    durationMinutes: lengths,
    defaultDurationMinutes: minutes,
  });
  const valid = parsed.success || Number.isNaN(minutes);
  return (
    <div className="fgrid set-defaults">
      <input type="hidden" name="durationMinutes" value={lengths.join(", ")} />
      <div className="field">
        <label htmlFor="defaultDurationMinutes">
          <span>
            기본 수업 시간<span className="set-web"> </span>(분)
          </span>
        </label>
        <span className="input full val set-num">
          <input
            id="defaultDurationMinutes"
            name="defaultDurationMinutes"
            type="number"
            inputMode="numeric"
            required
            min="1"
            max="1440"
            value={defaultMinutes}
            aria-invalid={!valid || undefined}
            aria-describedby="defaultDurationMinutes-help"
            onChange={(e) => setDefaultMinutes(e.target.value)}
          />
          {Number.isInteger(minutes) && minutes > 0 && (
            <span className="dur-h set-m">{formatDuration(minutes)}</span>
          )}
        </span>
        <div
          className="durq"
          role="group"
          aria-label="기본 수업 시간 빠른 입력"
        >
          {[30, 60].map((step) => (
            <button
              type="button"
              key={step}
              onClick={() =>
                setDefaultMinutes(
                  String(
                    Math.min(
                      1440,
                      Math.max(1, (Number.isNaN(minutes) ? 0 : minutes) + step),
                    ),
                  ),
                )
              }
            >
              {step === 60 ? "+1시간" : "+30분"}
            </button>
          ))}
          <button
            type="button"
            className="rst"
            onClick={() =>
              setDefaultMinutes(String(policy.defaultDurationMinutes))
            }
          >
            초기화
          </button>
        </div>
        <span className="help" id="defaultDurationMinutes-help">
          <span className="set-web">새 클래스의 타임 길이</span>
          <span className="set-m">누를 때마다 더해져요</span>
        </span>
        {!valid && (
          <span role="alert" className="errm">
            1~1440분 사이로 입력해 주세요.
          </span>
        )}
      </div>
      <div className="field">
        <label htmlFor="max_concurrent_students">
          <span>
            기본 정원<span className="set-web"> (명)</span>
          </span>
        </label>
        <input
          id="max_concurrent_students"
          name="max_concurrent_students"
          className="input full"
          type="number"
          inputMode="numeric"
          required
          min="1"
          max="100"
          defaultValue={capacity}
        />
      </div>
    </div>
  );
}

/**
 * 예약 규칙 = 신청 마감 (booking_times) + 취소 기한 (cancellation_policy).
 * The "예약 시간" UI is gone (decision), so its stored values ride along as
 * hidden inputs and are re-posted unchanged with the booking_times section.
 */
export function BookingRulesFields({
  policy,
  disabledTimes,
  cancellation,
}: {
  policy: BookingPolicy;
  disabledTimes: string[];
  cancellation: CancellationPolicy;
}) {
  const [lead, setLead] = useState(String(policy.leadMinutes));
  return (
    <>
      <input type="hidden" name="firstStart" value={policy.firstStart} />
      <input type="hidden" name="lastStart" value={policy.lastStart} />
      <input
        type="hidden"
        name="startIntervalMinutes"
        value={policy.startIntervalMinutes}
      />
      <input type="hidden" name="booking_times_present" value="1" />
      <input
        type="hidden"
        name="disabled_start_times"
        value={JSON.stringify(disabledTimes)}
      />
      <div className="field">
        <label htmlFor="leadMinutes">신청 마감</label>
        <span className="set-inline set-lead">
          <span>수업 시작</span>
          <input
            id="leadMinutes"
            name="leadMinutes"
            className="input tnum"
            type="number"
            inputMode="numeric"
            min="0"
            max="43200"
            required
            value={lead}
            onChange={(e) => setLead(e.target.value)}
          />
          <span>분 전까지</span>
        </span>
      </div>
      <CancellationPolicyFields policy={cancellation} />
    </>
  );
}
