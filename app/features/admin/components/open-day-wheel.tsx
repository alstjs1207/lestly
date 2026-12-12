import { useEffect, useLayoutEffect, useRef, useState } from "react";

const ROW = 30;
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);
const useIsoLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * Canvas `.wheel.inline` (m-set-open-day): a scroll-snap column with a muted
 * band behind the centred value, a fade mask and "매월 … 일" around it.
 * Keyboard: ↑/↓/Home/End on the listbox.
 */
export function OpenDayWheel({
  id,
  value,
  onChange,
  labelledBy,
}: {
  id: string;
  value: number;
  onChange: (day: number) => void;
  labelledBy: string;
}) {
  const col = useRef<HTMLDivElement>(null);
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [center, setCenter] = useState(value - 1);
  useIsoLayoutEffect(() => {
    const el = col.current;
    if (el && Math.round(el.scrollTop / ROW) !== value - 1) {
      el.scrollTop = (value - 1) * ROW;
      setCenter(value - 1);
    }
    // Only sync when the value changes from outside (keyboard / click).
  }, [value]);
  useEffect(() => () => clearTimeout(settle.current), []);
  const scrollTo = (index: number) => {
    const i = Math.max(0, Math.min(DAYS.length - 1, index));
    const el = col.current;
    setCenter(i);
    // The scroll handler commits the value once the column settles.
    if (el && Math.round(el.scrollTop / ROW) !== i)
      el.scrollTo({ top: i * ROW, behavior: "smooth" });
    else if (i !== value - 1) onChange(i + 1);
  };
  return (
    <div className="wheel tnum inline">
      <div className="band" aria-hidden="true" />
      <span className="pre" aria-hidden="true">
        매월
      </span>
      <div
        ref={col}
        id={id}
        className="col"
        role="listbox"
        tabIndex={0}
        aria-labelledby={labelledBy}
        aria-activedescendant={`${id}-${value}`}
        onScroll={(event) => {
          const i = Math.round(event.currentTarget.scrollTop / ROW);
          setCenter(i);
          clearTimeout(settle.current);
          settle.current = setTimeout(() => {
            const day = Math.max(1, Math.min(31, i + 1));
            if (day !== value) onChange(day);
          }, 120);
        }}
        onKeyDown={(event) => {
          const step =
            event.key === "ArrowDown"
              ? 1
              : event.key === "ArrowUp"
                ? -1
                : event.key === "Home"
                  ? -99
                  : event.key === "End"
                    ? 99
                    : 0;
          if (!step) return;
          event.preventDefault();
          scrollTo(center + step);
        }}
      >
        {DAYS.map((day, i) => {
          const d = i - center;
          const cls =
            d === 0
              ? "on"
              : Math.abs(d) === 1
                ? "f1"
                : Math.abs(d) === 2
                  ? "f2"
                  : "f3";
          return (
            <span
              key={day}
              id={`${id}-${day}`}
              role="option"
              aria-selected={day === value}
              className={cls + (d > 0 ? " dn" : "")}
              onClick={() => scrollTo(i)}
            >
              {day}
            </span>
          );
        })}
      </div>
      <span className="suf" aria-hidden="true">
        일
      </span>
    </div>
  );
}
