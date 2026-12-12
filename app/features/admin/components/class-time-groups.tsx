import { PlusIcon } from "lucide-react";

import {
  DAY_NAMES,
  WEEK_ORDER,
  endTime,
  groupWeeklyStarts,
} from "../utils/classes-format";

/** Select value that removes the slot (the mobile chip has no × button). */
const REMOVE = "__remove";

export type TimeGroup = { days: number[]; times: string[] };

/** 10-minute start options (00:00–23:50). */
const TIME_OPTIONS = Array.from({ length: 144 }, (_, i) => {
  const minutes = i * 10;
  return (
    String(Math.floor(minutes / 60)).padStart(2, "0") +
    ":" +
    String(minutes % 60).padStart(2, "0")
  );
});

export function initialTimeGroups(entries: readonly string[] | null) {
  const groups = groupWeeklyStarts(entries ?? []);
  return groups.length ? groups : [{ days: [], times: ["09:00"] }];
}

export function timeGroupValues(groups: TimeGroup[]) {
  return [
    ...new Set(
      groups.flatMap((g) =>
        g.days.flatMap((day) =>
          g.times.filter(Boolean).map((time) => day + "@" + time),
        ),
      ),
    ),
  ].sort();
}

function nextTime(times: string[], duration: number) {
  const last = [...times].filter(Boolean).sort().at(-1);
  if (last) {
    const [h, m] = last.split(":").map(Number);
    const total = h * 60 + m + (duration > 0 ? duration : 60);
    if (total < 1440) {
      const value =
        String(Math.floor(total / 60)).padStart(2, "0") +
        ":" +
        String(total % 60).padStart(2, "0");
      if (!times.includes(value)) return value;
    }
  }
  return times.includes("09:00") ? "" : "09:00";
}

/**
 * 타임 editor: weekday groups × start times. End times follow the class
 * duration. Submits `weekly_starts` as JSON; a class that used the
 * organization's common start times (`entries === null`) keeps submitting
 * "null" until a weekday is chosen, so saving without touching the timetable
 * does not change booking behaviour.
 */
export function ClassTimeGroups({
  entries,
  groups,
  onGroupsChange,
  duration,
}: {
  entries: readonly string[] | null;
  groups: TimeGroup[];
  onGroupsChange: (groups: TimeGroup[]) => void;
  duration: number;
}) {
  function update(index: number, value: TimeGroup) {
    onGroupsChange(groups.map((g, i) => (i === index ? value : g)));
  }
  const values = timeGroupValues(groups);
  const keepCommon = entries === null && values.length === 0;

  return (
    <div className="six-tg">
      <input
        type="hidden"
        name="weekly_starts"
        value={keepCommon ? "null" : JSON.stringify(values)}
      />
      {keepCommon && (
        <p className="help six-tg-common">
          지금은 조직 공통 예약 시간을 써요 · 요일을 고르면 이 클래스 타임으로
          바뀌어요
        </p>
      )}
      {groups.map((g, i) => (
        <div className="tg-edit" key={i}>
          <div className="top">
            <span className="lbl">적용 요일</span>
            <div
              className="dayck sm"
              role="group"
              aria-label={"요일 묶음 " + (i + 1) + " 적용 요일"}
            >
              {WEEK_ORDER.map((d) => (
                <button
                  type="button"
                  key={d}
                  aria-label={DAY_NAMES[d] + "요일"}
                  aria-pressed={g.days.includes(d)}
                  onClick={() =>
                    update(i, {
                      ...g,
                      days: g.days.includes(d)
                        ? g.days.filter((n) => n !== d)
                        : [...g.days, d],
                    })
                  }
                >
                  {DAY_NAMES[d]}
                </button>
              ))}
            </div>
            <span className="sp" />
            <button
              type="button"
              className="del"
              onClick={() => onGroupsChange(groups.filter((_, j) => i !== j))}
            >
              묶음 삭제
            </button>
          </div>
          <div className="tg-boxes tnum">
            {g.times.map((t, j) => {
              const end = t ? endTime(t, duration) : "";
              return (
                <div className="tbox ed" key={j}>
                  <div className="r">
                    <span className="n">{j + 1}회차</span>
                    <button
                      type="button"
                      className="x"
                      aria-label={j + 1 + "회차 삭제"}
                      onClick={() =>
                        update(i, {
                          ...g,
                          times: g.times.filter((_, k) => k !== j),
                        })
                      }
                    >
                      ×
                    </button>
                  </div>
                  <select
                    className="input full select val tnum"
                    aria-label={"묶음 " + (i + 1) + " " + (j + 1) + "회차 시작 시각"}
                    required
                    value={t}
                    onChange={(e) =>
                      update(i, {
                        ...g,
                        times:
                          e.target.value === REMOVE
                            ? g.times.filter((_, k) => k !== j)
                            : g.times.map((v, k) =>
                                k === j ? e.target.value : v,
                              ),
                      })
                    }
                  >
                    <option value="" disabled>
                      시작 시각
                    </option>
                    {t && !TIME_OPTIONS.includes(t) && (
                      <option value={t}>{t}</option>
                    )}
                    {TIME_OPTIONS.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                    <option value={REMOVE}>이 회차 삭제</option>
                  </select>
                  <small>
                    {end ? "~ " + end : ""} <i>자동</i>
                  </small>
                </div>
              );
            })}
            <button
              type="button"
              className="btn sm six-tg-add-time"
              onClick={() =>
                update(i, { ...g, times: [...g.times, nextTime(g.times, duration)] })
              }
            >
              <PlusIcon className="ic" aria-hidden="true" />
              회차 추가
            </button>
          </div>
        </div>
      ))}
      <button
        type="button"
        className="tg-add"
        onClick={() =>
          onGroupsChange([...groups, { days: [], times: ["09:00"] }])
        }
      >
        <PlusIcon className="ic sm" aria-hidden="true" />
        요일 묶음 추가
      </button>
    </div>
  );
}
