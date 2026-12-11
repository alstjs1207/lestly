import { useState } from "react";

type Group = { days: number[]; times: string[] };
function initial(entries: string[]): Group[] {
  const byDay = Array.from({ length: 7 }, (_, d) =>
    entries
      .filter((t) => t.startsWith(d + "@"))
      .map((t) => t.slice(2))
      .sort(),
  );
  const groups = new Map<string, Group>();
  for (const [day, times] of byDay.entries()) {
    if (!times.length) continue;
    const key = times.join();
    const g = groups.get(key) ?? { days: [], times };
    g.days.push(day);
    groups.set(key, g);
  }
  return groups.size ? [...groups.values()] : [{ days: [], times: ["09:00"] }];
}
export function ClassTimeGroups({ entries }: { entries: string[] }) {
  const [groups, setGroups] = useState(() => initial(entries));
  function update(index: number, value: Group) {
    setGroups(groups.map((g, i) => (i === index ? value : g)));
  }
  const values = groups.flatMap((g) =>
    g.days.flatMap((day) =>
      g.times.filter(Boolean).map((time) => day + "@" + time),
    ),
  );
  return (
    <div className="six-form">
      <input
        type="hidden"
        name="weekly_starts"
        value={JSON.stringify([...new Set(values)].sort())}
      />
      {groups.map((g, i) => (
        <div className="six-time-group" key={i}>
          <div className="panel-head">
            <b>요일 묶음 {i + 1}</b>
            <button
              type="button"
              className="link"
              onClick={() => setGroups(groups.filter((_, j) => i !== j))}
            >
              삭제
            </button>
          </div>
          <div className="six-chips">
            {[1, 2, 3, 4, 5, 6, 0].map((d) => (
              <button
                type="button"
                key={d}
                aria-label={"일월화수목금토"[d] + "요일"}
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
                {"일월화수목금토"[d]}
              </button>
            ))}
          </div>
          <div className="six-times">
            {g.times.map((t, j) => (
              <label key={j}>
                <input
                  type="time"
                  aria-label={"묶음 " + (i + 1) + " 시작 시각 " + (j + 1)}
                  required
                  value={t}
                  onChange={(e) =>
                    update(i, {
                      ...g,
                      times: g.times.map((v, k) =>
                        k === j ? e.target.value : v,
                      ),
                    })
                  }
                />
                <button
                  type="button"
                  aria-label={"시간 삭제 " + t}
                  onClick={() =>
                    update(i, {
                      ...g,
                      times: g.times.filter((_, k) => k !== j),
                    })
                  }
                >
                  ×
                </button>
              </label>
            ))}
            <button
              className="btn"
              type="button"
              onClick={() => update(i, { ...g, times: [...g.times, ""] })}
            >
              + 시작 시각
            </button>
          </div>
        </div>
      ))}
      <button
        type="button"
        className="btn"
        onClick={() => setGroups([...groups, { days: [], times: ["09:00"] }])}
      >
        + 요일 묶음 추가
      </button>
    </div>
  );
}
