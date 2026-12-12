import { CalendarDays, Clock, Search } from "lucide-react";
import {
  type CSSProperties,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link, useFetcher } from "react-router";

import { reserveMobileDockSpace } from "~/features/admin/components/mobile-dock-space";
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
  type RegistrationBooking,
  registrationSlot,
} from "../utils/registration-roster";
import {
  addDays,
  classTone,
  monday,
  teacherLabel,
} from "../utils/session-board";
import { md, mdw, weekdayOf } from "./schedule-move-format";

interface Student {
  class_start_date: string | null;
  class_end_date: string | null;
  type: string;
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
/**
 * 일정 등록 (canvas m-sch-new · 공1): class cards → date pills → time tiles
 * (several allowed, or a time outside the class times) → repeat → student roster.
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
  const policy = useMemo(
    () =>
      program
        ? resolveProgramBookingPolicy(organizationPolicy, program)
        : organizationPolicy,
    [program, organizationPolicy],
  );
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
  const [requestedIds, setPicked] = useState<string[]>(
    defaultStudentId ? [defaultStudentId] : [],
  );
  const [query, setQuery] = useState("");
  const [repeat, setRepeat] = useState(false);
  const { load, data: seats } = useFetcher<{
    date: string;
    bookings: RegistrationBooking[];
  }>();
  useEffect(() => {
    if (date) load("/api/admin/schedules/registration-day?date=" + date);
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

  const slots = useMemo(
    () => (date ? bookingStartTimes(policy, date) : []),
    [policy, date],
  );
  const durations = bookingDurationOptions(policy);
  const end = (start: string) =>
    minuteClock((clockMinutes(start) + Number(duration)) % 1440);
  const capacity = program?.max_capacity ?? 0;
  const chosen = manual ? (manualTime ? [manualTime] : []) : times;
  const validDuration =
    Number.isInteger(Number(duration)) &&
    Number(duration) >= 1 &&
    Number(duration) <= 1440;
  const bookings = seats?.date === date ? seats.bookings : undefined;
  const slotByTime = useMemo(() => {
    const result = new Map<string, ReturnType<typeof registrationSlot>>();
    if (!bookings || !validDuration) return result;
    for (const time of new Set(manualTime ? [...slots, manualTime] : slots)) {
      result.set(
        time,
        registrationSlot(
          bookings,
          Number(programId),
          capacity,
          date,
          time,
          Number(duration),
        ),
      );
    }
    return result;
  }, [
    bookings,
    programId,
    capacity,
    date,
    duration,
    validDuration,
    slots,
    manualTime,
  ]);
  const selectedSlots = chosen.flatMap((time) => slotByTime.get(time) ?? []);
  const loaded = chosen.length > 0 && selectedSlots.length === chosen.length;
  const overlapping = selectedSlots.some(
    (slot, i) => i > 0 && slot.startTime < selectedSlots[i - 1].endTime,
  );
  const available =
    loaded && !overlapping
      ? Math.min(...selectedSlots.map((s) => s.remaining))
      : 0;
  const members = new Map(
    selectedSlots.flatMap((s) => s.members.map((m) => [m.id, m] as const)),
  );
  const conflicts = new Set(selectedSlots.flatMap((s) => [...s.conflicts]));
  const pills = useMemo(() => {
    const first = monday(defaultDate);
    const span = Array.from({ length: 35 }, (_, i) => addDays(first, i));
    return span.includes(date) ? span : [...span, date].sort();
  }, [defaultDate, date]);
  const q = query.trim(),
    digits = q.replace(/\D/g, "");
  const matches = (name: string, phone?: string | null) =>
    name.includes(q) ||
    (!!digits && !!phone?.replace(/\D/g, "").includes(digits));
  const enrolled = students.filter(
    (s) =>
      s.class_start_date &&
      s.class_end_date &&
      s.class_start_date <= date &&
      date <= s.class_end_date &&
      !members.has(s.profile_id),
  );
  const eligible = new Set(
    enrolled
      .filter((s) => !conflicts.has(s.profile_id))
      .map((s) => s.profile_id),
  );
  const picked = requestedIds
    .filter((id) => eligible.has(id))
    .slice(0, available);
  useEffect(() => {
    if (loaded && picked.length !== requestedIds.length) setPicked(picked);
  }, [loaded, picked, requestedIds]);
  const visible = enrolled.filter((s) => matches(s.name, s.phone));
  const phones = new Map(students.map((s) => [s.profile_id, s.phone]));
  const toggle = (id: string) =>
    setPicked(
      picked.includes(id) ? picked.filter((v) => v !== id) : [...picked, id],
    );
  const teacher = program?.instructor?.name ?? "";
  const weekday = date ? weekdayOf(date) : "";
  const ready =
    !!program && !!date && picked.length > 0 && chosen.length > 0 && !busy;
  const summary =
    (picked.length ? picked.length + "명" : "수강생 미선택") +
    " · " +
    (date ? mdw(date) : "날짜 미선택") +
    (chosen.length ? " " + chosen.map(t => validDuration ? t + "–" + end(t) : t).join(", ") : "");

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
                const s = slotByTime.get(t);
                const on = times.includes(t);
                const full = s?.remaining === 0;
                const booked = s?.members.length ?? 0;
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
                      disabled={full && !on}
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
                              Math.min(
                                100,
                                (100 * booked) / Math.max(1, capacity),
                              ) + "%",
                          } as CSSProperties
                        }
                      />
                    </span>
                    <span className="lbl">
                      {s
                        ? `${booked}/${capacity} · ${full ? "마감" : s.remaining + "자리"}`
                        : "남은 자리 확인 중"}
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

        <section className="sf-roster" aria-labelledby="sf-roster-heading">
          <h2 className="step-lbl" id="sf-roster-heading">
            수강생
            <span className="tnum">
              {loaded &&
                !overlapping &&
                `${capacity - available}/${capacity} · ${available - picked.length}명 더 고를 수 있어요`}
            </span>
          </h2>
          {!loaded || overlapping ? (
            <p className="hint" role="status">
              {!chosen.length
                ? "타임을 먼저 골라 주세요."
                : !validDuration
                  ? "수업 길이를 확인해 주세요."
                  : overlapping
                    ? "서로 겹치지 않는 타임을 골라 주세요."
                    : "명단을 불러오는 중"}
            </p>
          ) : (
            <>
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
              <h3 className="stu-group">예약됨 {members.size}명</h3>
              <div className="ngrid">
                {[...members.values()]
                  .filter((m) => matches(m.name, phones.get(m.id)))
                  .map((m) => (
                    <button key={m.id} type="button" disabled>
                      {m.name}
                      <small>
                        {m.recurring ? "매주 " + weekday : "이번만"}
                      </small>
                    </button>
                  ))}
              </div>
              <h3 className="stu-group">수강 중 · 예약 안 됨</h3>
              <div className="ngrid">
                {visible.map((s) => {
                  const on = picked.includes(s.profile_id);
                  const reason = conflicts.has(s.profile_id)
                    ? "시간 겹침"
                    : !on && picked.length >= available
                      ? "정원 참"
                      : "";
                  return (
                    <button
                      type="button"
                      key={s.profile_id}
                      className={"free" + (on ? " on" : reason ? " dis" : "")}
                      aria-pressed={on}
                      disabled={!!reason}
                      onClick={() => toggle(s.profile_id)}
                    >
                      {s.name}
                      <small>{reason || s.type}</small>
                    </button>
                  );
                })}
              </div>
              {!visible.length && (
                <p className="hint">
                  {q ? "검색 결과가 없어요" : "예약 안 된 수강생이 없어요"}
                </p>
              )}
            </>
          )}
        </section>

        <div ref={reserveMobileDockSpace} className="m-dock sf-dock">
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
