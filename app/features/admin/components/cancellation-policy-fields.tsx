import { useState } from "react";

import {
  type CancellationPolicy,
  DEFAULT_CANCELLATION_POLICY,
} from "~/features/app-settings/cancellation-policy";

const MODES = [
  { value: "previous_day", label: "수업 전날까지" },
  { value: "hours_before", label: "시작 N시간 전까지" },
] as const;

/** 취소 기한: canvas `.chipf` radio chips + the hours input (dimmed when unused). */
export function CancellationPolicyFields({
  policy = DEFAULT_CANCELLATION_POLICY,
}: {
  policy?: CancellationPolicy;
}) {
  const [mode, setMode] = useState(policy.mode);
  const [hours, setHours] = useState(
    policy.mode === "hours_before" ? String(policy.hours) : "24",
  );
  const on = mode === "hours_before";
  return (
    <fieldset className="field set-cancel">
      <legend className="set-legend">취소 기한</legend>
      <div className="fbar set-chips-row">
        {MODES.map((option) => (
          <label
            key={option.value}
            className={"chipf" + (mode === option.value ? " on" : "")}
          >
            <input
              type="radio"
              name="cancellationMode"
              value={option.value}
              className="sr-only"
              checked={mode === option.value}
              onChange={() => setMode(option.value)}
              required
            />
            {option.label}
          </label>
        ))}
        <span
          className={"input tnum set-hours" + (on ? " val" : " off")}
          aria-hidden={!on || undefined}
        >
          {on ? (
            <input
              id="cancellationHours"
              name="cancellationHours"
              type="number"
              inputMode="numeric"
              min="0"
              max="720"
              required
              aria-label="취소 가능한 시간 (수업 시작 몇 시간 전까지, 0~720)"
              value={hours}
              onChange={(e) => setHours(e.target.value)}
            />
          ) : (
            // One text run like the canvas "24 시간 (0~720)".
            <span className="set-hours-v">{hours} 시간 (0~720)</span>
          )}
          {on && <span>시간 (0~720)</span>}
        </span>
      </div>
    </fieldset>
  );
}
