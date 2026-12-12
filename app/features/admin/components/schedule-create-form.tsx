import { CalendarDays, Clock, Plus, Search } from "lucide-react";
import {
  type CSSProperties,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link, useFetcher } from "react-router";

import { Button } from "~/core/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/core/components/ui/dialog";

import {
  type BookingPolicy,
  DEFAULT_BOOKING_POLICY,
  bookingDurationOptions,
  bookingStartTimes,
  clockMinutes,
  minuteClock,
} from "../../app-settings/booking-policy";
import {
  type ProgramBookingFields,
  resolveProgramBookingPolicy,
} from "../../programs/booking-policy";
import {
  addDays,
  classTone,
  clock,
  monday,
  teacherLabel,
} from "../utils/session-board";
import { md, mdw, weekdayOf } from "./schedule-move-format";

interface Student {
  profile_id: string;
  name: string;
  color: string | null;
  phone: string | null;
}
interface Program extends ProgramBookingFields {
  program_id: number;
  title: string;
  subtitle: string | null;
  instructor?: { name: string } | null;
}
type SeatRow = {
  program_id: number;
  start_time: string;
  end_time: string;
  booked: number;
  capacity: number;
  remaining: number;
};

/**
 * 일정 등록 (canvas m-sch-new · 공1): class cards → date pills → time tiles
 * (several allowed, or a time outside the class times) → students → repeat.
 * Posts the same fields as before to /api/admin/schedules/create.
 */
export function ScheduleCreateForm({
  students,
  programs,
  bookingPolicy: organizationPolicy = DEFAULT_BOOKING_POLICY,
  defaultDate,
  defaultStudentId,
  today,
  daysOff = [],
}: {
  students: Student[];
  programs: Program[];
  bookingPolicy?: BookingPolicy;
  defaultDate: string;
  defaultStudentId?: string;
  today: string;
  daysOff?: number[];
}) {
  const fetcher = useFetcher<{ success: boolean; error?: string }>();
  const busy = fetcher.state !== "idle";
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (fetcher.data && !fetcher.data.success && fetcher.data.error)
      setError(fetcher.data.error);
  }, [fetcher.data]);
  const [programId, setProgramId] = useState(
    String(programs[0]?.program_id ?? ""),
  );
  const program = programs.find((p) => String(p.program_id) === programId);
  const policy = program
    ? resolveProgramBookingPolicy(organizationPolicy, program)
    : organizationPolicy;
  const [date, setDate] = useState(defaultDate);
  const [times, setTimes] = useState<string[]>([]);
  const [manual, setManual] = useState(false);
  const [manualTime, setManualTime] = useState("");
  const [duration, setDuration] = useState(
    String(policy.defaultDurationMinutes),
  );
  useEffect(() => {
    setDuration(String(policy.defaultDurationMinutes));
  }, [programId]);
  const [picked, setPicked] = useState<string[]>(
    defaultStudentId ? [defaultStudentId] : [],
  );
  const [picking, setPicking] = useState(false);
  const [query, setQuery] = useState("");
  const [repeat, setRepeat] = useState(false);
  const { load, data: seats } = useFetcher<{
    date: string;
    rows: SeatRow[];
  }>();
  useEffect(() => {
    if (date) load("/admin/schedules/sessions?date=" + date);
  }, [load, date]);
  // Bring the picked date into the horizontal pill row only when the date
  // changes. Scrolling the row itself (not scrollIntoView) keeps the page's
  // vertical position, so picking students further down does not jump up.
  const pillRow = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = pillRow.current;
    const pill = row?.querySelector<HTMLElement>(`[data-day="${date}"]`);
    if (!row || !pill) return;
    const left =
      pill.getBoundingClientRect().left - row.getBoundingClientRect().left;
    const fade = parseFloat(getComputedStyle(row).paddingRight) || 0;
    const shown = row.clientWidth - fade;
    if (left < 0) row.scrollLeft += left;
    else if (left + pill.offsetWidth > shown)
      row.scrollLeft += left + pill.offsetWidth - shown;
  }, [date]);

  const slots = date ? bookingStartTimes(policy, date) : [];
  const durations = bookingDurationOptions(policy);
  const end = (start: string) =>
    minuteClock((clockMinutes(start) + Number(duration)) % 1440);
  const seat = (start: string) =>
    seats?.date === date
      ? seats.rows.find(
          (r) =>
            r.program_id === Number(programId) &&
            clock(r.start_time) === start &&
            Date.parse(r.end_time) - Date.parse(r.start_time) ===
              Number(duration) * 60000,
        )
      : undefined;
  const capacity = program?.max_capacity;
  const pills = useMemo(() => {
    const first = monday(defaultDate);
    const span = Array.from({ length: 35 }, (_, i) => addDays(first, i));
    return span.includes(date) ? span : [...span, date].sort();
  }, [defaultDate, date]);
  const q = query.trim(),
    digits = q.replace(/\D/g, "");
  const visible = students.filter(
    (s) =>
      s.name.includes(q) ||
      (!!digits && !!s.phone?.replace(/\D/g, "").includes(digits)),
  );
  const pickedStudents = students.filter((s) => picked.includes(s.profile_id));
  const toggle = (id: string) =>
    setPicked((list) =>
      list.includes(id) ? list.filter((v) => v !== id) : [...list, id],
    );
  const chosen = manual ? (manualTime ? [manualTime] : []) : times;
  const teacher = program?.instructor?.name ?? "";
  const weekday = date ? weekdayOf(date) : "";
  const ready =
    !!program && !!date && picked.length > 0 && chosen.length > 0 && !busy;
  const summary =
    (picked.length ? picked.length + "명" : "수강생 미선택") +
    " · " +
    (date ? mdw(date) : "날짜 미선택") +
    (chosen.length ? " " + chosen.join(", ") : "");

  return (
    <>
      <fetcher.Form
        method="post"
        action="/api/admin/schedules/create"
        className="sf-new"
      >
        <input type="hidden" name="program_id" value={programId} />
        <input type="hidden" name="date" value={date} />
        <input
          type="hidden"
          name="time_mode"
          value={policy.weeklyStarts && !manual ? "regular" : "manual"}
        />
        {!manual &&
          times.map((t) => (
            <input key={t} type="hidden" name="start_time" value={t} />
          ))}
        {(!manual || !policy.weeklyStarts) && (
          <input type="hidden" name="duration_minutes" value={duration} />
        )}
        {picked.map((id) => (
          <input key={id} type="hidden" name="student_ids" value={id} />
        ))}
        <input type="hidden" name="is_recurring" value={String(repeat)} />

        <div>
          <div className="step-lbl" id="sf-class">
            클래스
          </div>
          <div className="cls-pick" role="group" aria-labelledby="sf-class">
            {programs.map((p) => (
              <button
                type="button"
                key={p.program_id}
                aria-pressed={programId === String(p.program_id)}
                onClick={() => {
                  setProgramId(String(p.program_id));
                  setTimes([]);
                }}
              >
                <b>
                  <i className={"dot " + classTone(p.program_id)} />
                  {p.title}
                </b>
                <small className="tnum">정원 {p.max_capacity}</small>
              </button>
            ))}
          </div>
          {program && (
            <div className="who-pick">
              <span className="lbl">강사</span>
              <span className="who-ro">
                <span className="avatar" aria-hidden="true">
                  {(teacher || "?").trim().slice(0, 1)}
                </span>
                {teacherLabel(teacher)}
              </span>
              <span className="auto">클래스 담당</span>
            </div>
          )}
        </div>

        <div>
          <div className="step-lbl">
            <span id="sf-date">날짜</span>
            <label className="sf-date-jump">
              <span className="sr-only">다른 날짜</span>
              <CalendarDays className="ic sm" aria-hidden="true" />
              <input
                type="date"
                value={date}
                onClick={(e) => {
                  try {
                    e.currentTarget.showPicker?.();
                  } catch {
                    /* picker opens natively where showPicker is missing */
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key !== "Enter" && e.key !== " ") return;
                  e.preventDefault();
                  try {
                    e.currentTarget.showPicker?.();
                  } catch {
                    /* keyboard users can still type the date segments */
                  }
                }}
                onChange={(e) => {
                  if (!e.target.value) return;
                  setDate(e.target.value);
                  setTimes([]);
                }}
              />
            </label>
          </div>
          <div
            ref={pillRow}
            className="prow tnum"
            role="group"
            aria-labelledby="sf-date"
          >
            {pills.map((day) => {
              const off = daysOff.includes(
                new Date(day + "T12:00:00Z").getUTCDay(),
              );
              return (
                <button
                  type="button"
                  key={day}
                  aria-pressed={day === date}
                  aria-label={mdw(day)}
                  className={[
                    "dpill",
                    day === today && "today",
                    off && "off",
                    day === date && "on",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  data-day={day}
                  onClick={() => {
                    setDate(day);
                    setTimes([]);
                  }}
                >
                  <span className="w">{weekdayOf(day)}</span>
                  <span className="n">{Number(day.slice(8))}</span>
                  <span className="s">
                    {day === today ? "오늘" : off ? "휴무" : ""}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="step-lbl">
            타임<span className="tnum">여러 개 선택 가능</span>
          </div>
          {manual ? (
            <div className="sf-manual">
              <label className="field">
                <span>시작 시각</span>
                <input
                  className="input val"
                  type="time"
                  required
                  name="start_time"
                  value={manualTime}
                  onChange={(e) => setManualTime(e.target.value)}
                />
              </label>
              <label className="field">
                <span>수업 길이(분)</span>
                {policy.weeklyStarts ? (
                  <input
                    className="input val"
                    type="number"
                    min="1"
                    max="1440"
                    name="duration_minutes"
                    value={duration}
                    onChange={(e) => setDuration(e.target.value)}
                    required
                  />
                ) : (
                  <span className="sf-durations">
                    {durations.map((o) => (
                      <button
                        type="button"
                        key={o.value}
                        className="chipf"
                        aria-pressed={duration === o.value}
                        onClick={() => setDuration(o.value)}
                      >
                        {o.label}
                      </button>
                    ))}
                  </span>
                )}
              </label>
            </div>
          ) : (
            <div className="tiles tnum">
              {slots.map((t) => {
                const s = seat(t);
                const on = times.includes(t);
                const full = s?.remaining === 0;
                const booked = s?.booked ?? 0;
                const cap = s?.capacity ?? capacity ?? 0;
                return (
                  <label
                    key={t}
                    className={
                      "tile" +
                      (on ? " on" : "") +
                      (full ? " dis" : "") +
                      (s && s.remaining > 0 && s.remaining <= 1 ? " few" : "")
                    }
                  >
                    <input
                      type="checkbox"
                      className="sr-only"
                      disabled={full}
                      checked={on}
                      onChange={(e) =>
                        setTimes(
                          e.target.checked
                            ? [...times, t].sort()
                            : times.filter((v) => v !== t),
                        )
                      }
                    />
                    <b>
                      {t}–{end(t)}
                    </b>
                    <span className="meter">
                      <span
                        className={"bar" + (full ? " full" : "")}
                        style={
                          {
                            "--p":
                              Math.min(100, (100 * booked) / Math.max(1, cap)) +
                              "%",
                          } as CSSProperties
                        }
                      />
                    </span>
                    <span className="lbl">
                      {booked}/{cap} ·{" "}
                      {full ? "마감" : (s?.remaining ?? cap) + "자리"}
                    </span>
                  </label>
                );
              })}
              {slots.length <= 1 && (
                <div className="tile dis" aria-hidden={slots.length > 0}>
                  <b>타임 없음</b>
                  <span className="lbl">
                    {slots.length
                      ? weekday + "요일은 " + slots[0] + "만"
                      : weekday + "요일은 정규 타임이 없어요"}
                  </span>
                </div>
              )}
            </div>
          )}
          {!manual && !policy.weeklyStarts && durations.length > 1 && (
            <div className="sf-durations" role="group" aria-label="수업 길이">
              {durations.map((o) => (
                <button
                  type="button"
                  key={o.value}
                  className="chipf"
                  aria-pressed={duration === o.value}
                  onClick={() => setDuration(o.value)}
                >
                  {o.label}
                </button>
              ))}
            </div>
          )}
          {policy.weeklyStarts && (
            <button
              type="button"
              className="hint sf-timeout"
              aria-pressed={manual}
              onClick={() => {
                setManual(!manual);
                setManualTime("");
                setTimes([]);
                setDuration(String(policy.defaultDurationMinutes));
              }}
            >
              <Clock className="ic sm" aria-hidden="true" />
              {manual ? "클래스 타임에서 고르기" : "타임 외 시간으로 등록"}
            </button>
          )}
        </div>

        <div>
          <div className="step-lbl">수강생</div>
          <div className="picked">
            {pickedStudents.map((s) => (
              <button
                type="button"
                key={s.profile_id}
                className="pk new"
                aria-label={s.name + " 선택 해제"}
                onClick={() => toggle(s.profile_id)}
              >
                {s.name}
                <span className="x" aria-hidden="true">
                  ×
                </span>
              </button>
            ))}
            <button
              type="button"
              className="pk add"
              aria-expanded={picking}
              onClick={() => setPicking(!picking)}
            >
              <Plus className="ic sm" aria-hidden="true" />
              추가
            </button>
          </div>
          {picking && (
            <div className="sf-picker">
              <label className="input full">
                <Search className="ic sm" aria-hidden="true" />
                <input
                  type="search"
                  aria-label="수강생 이름 또는 전화번호"
                  placeholder="이름 또는 전화번호"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
              <div className="sf-people">
                {visible.map((s) => (
                  <button
                    type="button"
                    key={s.profile_id}
                    className="chipf"
                    aria-pressed={picked.includes(s.profile_id)}
                    onClick={() => toggle(s.profile_id)}
                  >
                    {s.name}
                  </button>
                ))}
                {!visible.length && (
                  <p className="hint">검색 결과가 없어요</p>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="row-between registration-repeat">
          <div className="step-lbl">반복</div>
          <span className="seg" role="group" aria-label="반복">
            {[false, true].map((value) => (
              <button
                type="button"
                key={String(value)}
                aria-pressed={repeat === value}
                onClick={() => setRepeat(value)}
              >
                {value ? "매주 " + (weekday || "") + "요일" : "한 번만"}
              </button>
            ))}
          </span>
        </div>
        {repeat && (
          <p className="help">
            {date ? md(date) + "부터 " : ""}수강생의 수강 종료일까지 매주 같은
            요일에 등록돼요.
          </p>
        )}

        <div className="m-dock sf-dock">
          <div className="sum">
            <b className="tnum">{summary}</b>
            <span>
              {program
                ? program.title + (teacher ? " · " + teacherLabel(teacher) : "")
                : "클래스를 골라요"}
            </span>
          </div>
          <Link to="/admin/schedules" className="btn sf-cancel">
            취소
          </Link>
          <button className="btn primary" disabled={!ready}>
            {busy ? "등록 중…" : "등록"}
          </button>
        </div>
      </fetcher.Form>
      <Dialog open={!!error} onOpenChange={() => setError(null)}>
        <DialogContent className="schedule-sheet">
          <DialogHeader>
            <DialogTitle>등록하지 못했어요</DialogTitle>
            <DialogDescription className="whitespace-pre-line">
              {error}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button onClick={() => setError(null)}>확인</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
