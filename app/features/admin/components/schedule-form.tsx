import { CalendarDaysIcon, Clock3Icon, UsersIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useFetcher } from "react-router";

import { Button } from "~/core/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/core/components/ui/dialog";
import { Input } from "~/core/components/ui/input";
import { Label } from "~/core/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/core/components/ui/select";
import { reserveMobileDockSpace } from "~/features/admin/components/mobile-dock-space";
import type { LessonPassSummary } from "~/features/lesson-passes/types";

import {
  type BookingPolicy,
  DEFAULT_BOOKING_POLICY,
  bookingDurationOptions,
  bookingStartTimes,
  clockMinutes,
  formatDuration,
  minuteClock,
} from "../../app-settings/booking-policy";
import {
  type ProgramBookingFields,
  resolveProgramBookingPolicy,
} from "../../programs/booking-policy";
import { addDays, clock, monday } from "../utils/session-board";
import { BookingBlockWarning } from "./booking-block-manager";

interface Student {
  profile_id: string;
  name: string;
  color: string | null;
  phone: string | null;
}

interface Program extends ProgramBookingFields {
  booking_entitlement_mode?: string;
  program_id: number;
  title: string;
  subtitle: string | null;
  instructor?: { name: string } | null;
}

interface ScheduleFormProps {
  passes?: LessonPassSummary[];
  mode: "create" | "edit";
  students: Student[];
  bookingPolicy?: BookingPolicy;
  programs?: Program[];
  defaultValues?: {
    schedule_id?: number;
    lesson_pass_id?: string | null;
    student_id?: string;
    program_id?: number;
    date?: string;
    start_time?: string;
    duration?: string;
    is_recurring?: boolean;
  };
}

export default function ScheduleForm({
  mode,
  students,
  programs = [],
  bookingPolicy: organizationPolicy = DEFAULT_BOOKING_POLICY,
  defaultValues,
  passes = [],
}: ScheduleFormProps) {
  const fetcher = useFetcher<{
    success: boolean;
    error?: string;
  }>();
  const isSubmitting = fetcher.state !== "idle";
  const [isRecurring, setIsRecurring] = useState(
    defaultValues?.is_recurring || false,
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [selectedStudents, setSelectedStudents] = useState<Set<string>>(
    new Set(defaultValues?.student_id ? [defaultValues.student_id] : []),
  );
  const [selectedTime, setSelectedTime] = useState(
    defaultValues?.start_time || "",
  );
  const [extraTimes, setExtraTimes] = useState<string[]>([]);
  const [manualTime, setManualTime] = useState(false);
  const [selectedDate, setSelectedDate] = useState(defaultValues?.date || "");
  const [editingStudent, setEditingStudent] = useState(
    defaultValues?.student_id ?? "",
  );
  const [selectedPass, setSelectedPass] = useState(
    defaultValues?.lesson_pass_id ?? "",
  );
  const { load: loadSeats, data: seatData } = useFetcher<{
    date: string;
    rows: {
      program_id: number;
      start_time: string;
      end_time: string;
      booked: number;
      capacity: number;
      remaining: number;
    }[];
  }>();
  useEffect(() => {
    if (mode === "create" && selectedDate)
      loadSeats("/admin/schedules/sessions?date=" + selectedDate);
  }, [loadSeats, mode, selectedDate]);
  const [selectedDuration, setSelectedDuration] = useState(
    defaultValues?.duration ||
      String(
        programs.find(
          (p) =>
            p.program_id ===
            (defaultValues?.program_id ?? programs[0]?.program_id),
        )?.duration_minutes ?? organizationPolicy.defaultDurationMinutes,
      ),
  );
  const existingProgramInactive =
    mode === "edit" &&
    !!defaultValues?.program_id &&
    !programs.some((p) => p.program_id === defaultValues.program_id);
  const [selectedProgramId, setSelectedProgramId] = useState(
    existingProgramInactive
      ? ""
      : defaultValues?.program_id?.toString() ||
          (programs[0]?.program_id.toString() ?? ""),
  );
  const selectedProgram = programs.find(
    (program) => String(program.program_id) === selectedProgramId,
  );
  const bookingPolicy = selectedProgram
    ? resolveProgramBookingPolicy(organizationPolicy, selectedProgram)
    : organizationPolicy;
  useEffect(() => {
    setSelectedDuration(
      defaultValues?.program_id === Number(selectedProgramId) &&
        defaultValues?.duration
        ? defaultValues.duration
        : String(bookingPolicy.defaultDurationMinutes),
    );
  }, [selectedProgramId]);
  const [studentQuery, setStudentQuery] = useState("");
  const [hasTouchedStudents, setHasTouchedStudents] = useState(false);

  const allSelected =
    students.length > 0 && selectedStudents.size === students.length;
  const normalizedStudentQuery = studentQuery.trim().toLocaleLowerCase("ko-KR");
  const digitStudentQuery = studentQuery.replace(/\D/g, "");
  const visibleStudents = students.filter(
    (student) =>
      student.name
        .toLocaleLowerCase("ko-KR")
        .includes(normalizedStudentQuery) ||
      (digitStudentQuery.length > 0 &&
        student.phone?.replace(/\D/g, "").includes(digitStudentQuery)),
  );

  function toggleStudent(id: string) {
    setHasTouchedStudents(true);
    setSelectedStudents((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setHasTouchedStudents(true);
    if (allSelected) {
      setSelectedStudents(new Set());
    } else {
      setSelectedStudents(new Set(students.map((s) => s.profile_id)));
    }
  }

  useEffect(() => {
    if (fetcher.data && !fetcher.data.success && fetcher.data.error) {
      setErrorMessage(fetcher.data.error);
    }
  }, [fetcher.data]);

  const actionUrl =
    mode === "create"
      ? "/api/admin/schedules/create"
      : `/api/admin/schedules/${defaultValues?.schedule_id}/update`;

  const timeSlots = bookingStartTimes(bookingPolicy, selectedDate).map(
    (value) => ({
      label: value,
      value,
    }),
  );
  if (
    defaultValues?.start_time &&
    !timeSlots.some((s) => s.value === defaultValues.start_time)
  )
    timeSlots.push({
      label: `${defaultValues.start_time} (기존)`,
      value: defaultValues.start_time,
    });
  const DURATION_OPTIONS = bookingDurationOptions(bookingPolicy);
  if (
    defaultValues?.duration &&
    defaultValues?.program_id === Number(selectedProgramId) &&
    !DURATION_OPTIONS.some((d) => d.value === defaultValues.duration)
  )
    DURATION_OPTIONS.push({
      value: defaultValues.duration,
      label: `${formatDuration(Number(defaultValues.duration))} (기존)`,
      hours: Number(defaultValues.duration) / 60,
    });
  const quickTimeSlots = timeSlots.filter((slot) => slot.value.endsWith(":00"));
  const selectedStudentNames = useMemo(
    () =>
      students
        .filter((student) => selectedStudents.has(student.profile_id))
        .map((student) => student.name),
    [selectedStudents, students],
  );

  const selectedDurationLabel = DURATION_OPTIONS.find(
    (option) => option.value === selectedDuration,
  )?.label;
  const dateLabel = selectedDate
    ? new Date(`${selectedDate}T00:00:00`).toLocaleDateString("ko-KR", {
        month: "long",
        day: "numeric",
        weekday: "short",
      })
    : "날짜 미선택";
  const studentLabel =
    selectedStudentNames.length === 0
      ? "수강생 미선택"
      : selectedStudentNames.length === 1
        ? selectedStudentNames[0]
        : `${selectedStudentNames[0]} 외 ${selectedStudentNames.length - 1}명`;

  return (
    <>
      <fetcher.Form method="post" action={actionUrl} className="space-y-6">
        {existingProgramInactive && (
          <p role="status" className="text-muted-foreground text-sm">
            기존 클래스는 초안 또는 보관 상태입니다. 이동할 활성 클래스를 선택해
            주세요.
            {programs.length === 0 &&
              " 활성 클래스를 준비한 뒤 다시 수정할 수 있습니다."}
          </p>
        )}
        {selectedDate && selectedProgramId && (
          <BookingBlockWarning
            date={selectedDate}
            programId={Number(selectedProgramId)}
            times={[selectedTime, ...extraTimes]}
          />
        )}
        {selectedProgram && mode === "edit" && (
          <p className="text-muted-foreground text-sm">
            {selectedProgram.title} · 같은 시간대 최대{" "}
            {selectedProgram.max_capacity}명
          </p>
        )}
        {mode === "edit" &&
          (selectedProgram?.booking_entitlement_mode === "lesson_pass" ||
            !!defaultValues?.lesson_pass_id) && (
            <label className="field">
              사용할 수강권
              <select
                className="input full"
                name="lesson_pass_id"
                value={selectedPass}
                onChange={(e) => setSelectedPass(e.target.value)}
              >
                <option value="">
                  현재 수강권 유지 · 새 수강권은 직접 선택해 주세요
                </option>
                {passes
                  .filter(
                    (p) =>
                      p.student_id === editingStudent &&
                      p.program_ids.includes(Number(selectedProgramId)) &&
                      !p.cancelled_at &&
                      p.starts_on <= selectedDate &&
                      p.expires_on >= selectedDate &&
                      (p.remaining > 0 ||
                        (p.pass_id === defaultValues?.lesson_pass_id &&
                          editingStudent === defaultValues?.student_id)),
                  )
                  .map((p) => (
                    <option key={p.pass_id} value={p.pass_id}>
                      {p.name} · {p.remaining}회 · ~{p.expires_on}
                    </option>
                  ))}
              </select>
              <p className="help">
                현재 수강권의 기간 밖으로 옮기거나 재배정하면 새 수강권을 선택해
                주세요. 기존 1회 복원과 새 차감은 함께 저장돼요.
              </p>
            </label>
          )}
        <div className="grid gap-6 md:grid-cols-2">
          {mode === "create" ? (
            <div className="six-class-select md:col-span-2">
              <Label>클래스 *</Label>
              <input
                type="hidden"
                name="program_id"
                value={selectedProgramId}
              />
              <div>
                {programs.map((p) => (
                  <button
                    type="button"
                    key={p.program_id}
                    aria-pressed={selectedProgramId === String(p.program_id)}
                    onClick={() => {
                      setSelectedProgramId(String(p.program_id));
                      setExtraTimes([]);
                      setSelectedTime("");
                    }}
                  >
                    <b>{p.title}</b>
                    <small>정원 {p.max_capacity}명</small>
                  </button>
                ))}
              </div>
              {selectedProgram && (
                <p className="registration-teacher">
                  <span>강사</span>
                  <b>{selectedProgram.instructor?.name ?? "강사 미지정"}</b>
                  <small>클래스 담당</small>
                </p>
              )}
            </div>
          ) : programs.length > 1 || existingProgramInactive ? (
            <div className="space-y-2">
              <Label htmlFor="program_id">클래스 *</Label>
              <Select
                name="program_id"
                value={selectedProgramId}
                onValueChange={(id) => {
                  setSelectedProgramId(id);
                  setExtraTimes([]);
                  setSelectedTime("");
                }}
                required
              >
                <SelectTrigger id="program_id" className="h-11 w-full md:h-9">
                  <SelectValue placeholder="클래스 선택" />
                </SelectTrigger>
                <SelectContent>
                  {programs.map((program) => (
                    <SelectItem
                      key={program.program_id}
                      value={program.program_id.toString()}
                    >
                      <div>
                        {program.title}
                        {program.subtitle && (
                          <span className="text-muted-foreground ml-2 text-xs">
                            {program.subtitle}
                          </span>
                        )}
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : programs.length === 1 ? (
            <input
              type="hidden"
              name="program_id"
              value={programs[0].program_id.toString()}
            />
          ) : null}

          <div className="space-y-2">
            <Label htmlFor="date">날짜 *</Label>
            {mode === "create" && selectedDate && (
              <div className="registration-week md:hidden">
                {Array.from("월화수목금토일", (w, i) => {
                  const date = addDays(monday(selectedDate), i);
                  return (
                    <button
                      key={date}
                      type="button"
                      aria-pressed={date === selectedDate}
                      aria-label={date}
                      onClick={() => {
                        setSelectedDate(date);
                        setExtraTimes([]);
                      }}
                    >
                      <small>{w}</small>
                      <b>{Number(date.slice(-2))}</b>
                    </button>
                  );
                })}
              </div>
            )}
            <span className="flex min-w-0">
              <Input
                id="date"
                name="date"
                type="date"
                required
                value={selectedDate}
                onChange={(event) => {
                  setSelectedDate(event.target.value);
                  setExtraTimes([]);
                }}
                className="h-11 min-w-0 flex-1"
              />
            </span>
          </div>

          <div className="space-y-2 md:col-span-2">
            <Label>시작 시간 *</Label>
            {mode === "create" ? (
              <>
                <label className="block">
                  <input
                    type="checkbox"
                    checked={manualTime}
                    onChange={(e) => {
                      setManualTime(e.target.checked);
                      setSelectedDuration(
                        String(bookingPolicy.defaultDurationMinutes),
                      );
                      setSelectedTime("");
                      setExtraTimes([]);
                    }}
                  />{" "}
                  타임 외 시간 직접 입력
                </label>
                <input
                  type="hidden"
                  name="time_mode"
                  value={
                    bookingPolicy.weeklyStarts && !manualTime
                      ? "regular"
                      : "manual"
                  }
                />
                {manualTime ? (
                  <Input
                    type="time"
                    required
                    name="start_time"
                    value={selectedTime}
                    onChange={(e) => setSelectedTime(e.target.value)}
                  />
                ) : (
                  <div className="six-slot-grid">
                    {timeSlots.map(({ value }) => {
                      const seat =
                        seatData?.date === selectedDate
                          ? seatData.rows.find(
                              (r) =>
                                r.program_id === Number(selectedProgramId) &&
                                clock(r.start_time) === value &&
                                Date.parse(r.end_time) -
                                  Date.parse(r.start_time) ===
                                  Number(selectedDuration) * 60000,
                            )
                          : undefined;
                      return (
                        <label key={value} className="rounded border p-2">
                          <input
                            type="checkbox"
                            name="start_time"
                            disabled={seat?.remaining === 0}
                            value={value}
                            checked={extraTimes.includes(value)}
                            onChange={(e) =>
                              setExtraTimes(
                                e.target.checked
                                  ? [...extraTimes, value]
                                  : extraTimes.filter((t) => t !== value),
                              )
                            }
                          />{" "}
                          <b>
                            {value}–
                            {minuteClock(
                              (clockMinutes(value) + Number(selectedDuration)) %
                                1440,
                            )}
                          </b>
                          {seat && (
                            <small>
                              {seat.booked}/{seat.capacity}명 ·{" "}
                              {seat.remaining
                                ? seat.remaining + "자리"
                                : "마감"}
                            </small>
                          )}
                        </label>
                      );
                    })}
                    {timeSlots.length === 0 && (
                      <p>이 요일에는 정규 타임이 없어요.</p>
                    )}
                  </div>
                )}
              </>
            ) : (
              <>
                {" "}
                <div className="space-y-3 md:hidden">
                  <div>
                    <p className="text-muted-foreground mb-2 text-xs font-medium">
                      빠른 시간 선택
                    </p>
                    <div className="grid grid-cols-4 gap-2">
                      {quickTimeSlots.map((slot) => (
                        <Button
                          key={slot.value}
                          type="button"
                          variant={
                            selectedTime === slot.value ? "default" : "outline"
                          }
                          size="sm"
                          onClick={() => setSelectedTime(slot.value)}
                          className="min-h-11 px-2 tabular-nums"
                        >
                          {slot.label}
                        </Button>
                      ))}
                    </div>
                  </div>
                  <p className="text-muted-foreground text-center text-xs">
                    또는
                  </p>
                  <Select value={selectedTime} onValueChange={setSelectedTime}>
                    <SelectTrigger className="h-11 w-full">
                      <SelectValue placeholder="전체 시작 시간 보기" />
                    </SelectTrigger>
                    <SelectContent>
                      {timeSlots.map((slot) => (
                        <SelectItem key={slot.value} value={slot.value}>
                          {slot.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="hidden grid-cols-8 gap-2 md:grid">
                  {timeSlots.map((slot) => (
                    <Button
                      key={slot.value}
                      type="button"
                      variant={
                        selectedTime === slot.value ? "default" : "outline"
                      }
                      size="sm"
                      onClick={() => setSelectedTime(slot.value)}
                    >
                      {slot.label}
                    </Button>
                  ))}
                </div>
                <p className="text-muted-foreground text-xs">
                  시작 시간: {bookingPolicy.firstStart} ~{" "}
                  {bookingPolicy.lastStart} ·{" "}
                  {bookingPolicy.startIntervalMinutes}분 간격
                </p>
                <input type="hidden" name="start_time" value={selectedTime} />
              </>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="duration">수업 길이 *</Label>
            {mode === "create" && manualTime && bookingPolicy.weeklyStarts ? (
              <Input
                id="duration"
                type="number"
                min="1"
                max="1440"
                name="duration_minutes"
                value={selectedDuration}
                onChange={(e) => setSelectedDuration(e.target.value)}
                required
              />
            ) : (
              <Select
                name="duration_minutes"
                value={selectedDuration}
                onValueChange={setSelectedDuration}
                required
              >
                <SelectTrigger id="duration" className="h-11 w-full md:h-9">
                  <SelectValue placeholder="수업 길이 선택" />
                </SelectTrigger>
                <SelectContent>
                  {DURATION_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <p className="text-muted-foreground text-xs">
              허용된 수업 길이를 선택해 주세요. 기존 일정은 이전 길이를 유지할
              수 있습니다.
            </p>
          </div>

          {mode === "create" ? (
            <div className="space-y-2 md:col-span-2">
              <Label>
                수강생 *{" "}
                {selectedStudents.size > 0 && (
                  <span className="text-muted-foreground text-xs font-normal">
                    ({selectedStudents.size}명 선택됨)
                  </span>
                )}
              </Label>
              {selectedStudents.size > 0 && (
                <div className="registration-picked">
                  {students
                    .filter((student) =>
                      selectedStudents.has(student.profile_id),
                    )
                    .map((student) => (
                      <button
                        key={student.profile_id}
                        type="button"
                        aria-label={student.name + " 선택 해제"}
                        onClick={() => toggleStudent(student.profile_id)}
                      >
                        {student.name} ×
                      </button>
                    ))}
                </div>
              )}
              <details className="registration-picker">
                <summary>＋ 추가</summary>
                <Input
                  type="search"
                  value={studentQuery}
                  onChange={(event) => setStudentQuery(event.target.value)}
                  placeholder="수강생 이름 또는 전화번호 검색"
                  className="h-11 md:max-w-72"
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant={allSelected ? "default" : "outline"}
                    size="sm"
                    onClick={toggleAll}
                    className="min-h-11 md:min-h-8"
                  >
                    전체 선택
                  </Button>
                  {visibleStudents.map((student) => (
                    <Button
                      key={student.profile_id}
                      type="button"
                      variant={
                        selectedStudents.has(student.profile_id)
                          ? "default"
                          : "outline"
                      }
                      size="sm"
                      onClick={() => toggleStudent(student.profile_id)}
                      className="flex min-h-11 items-center gap-1.5 md:min-h-8"
                    >
                      <div
                        className="h-2.5 w-2.5 rounded-full ring-1 ring-black/15 dark:ring-white/30"
                        style={{ backgroundColor: student.color || "#3B82F6" }}
                      />
                      <span>{student.name}</span>
                      {student.phone && (
                        <span className="text-muted-foreground text-xs font-normal">
                          {student.phone}
                        </span>
                      )}
                    </Button>
                  ))}
                </div>
                {visibleStudents.length === 0 && (
                  <p className="text-muted-foreground text-sm">
                    검색 결과가 없어요.
                  </p>
                )}
              </details>
              {selectedStudents.size === 0 && (
                <p
                  className={
                    hasTouchedStudents
                      ? "text-destructive text-xs"
                      : "text-muted-foreground text-xs"
                  }
                >
                  {hasTouchedStudents
                    ? "수강생을 1명 이상 선택해주세요."
                    : "일정을 등록할 수강생을 선택하세요."}
                </p>
              )}
              {Array.from(selectedStudents).map((id) => (
                <input key={id} type="hidden" name="student_ids" value={id} />
              ))}
            </div>
          ) : (
            <div className="space-y-2">
              <Label htmlFor="student_id">수강생 *</Label>
              <Select
                name="student_id"
                defaultValue={defaultValues?.student_id}
                onValueChange={(value) => {
                  setEditingStudent(value);
                  setSelectedPass("");
                }}
                required
              >
                <SelectTrigger id="duration" className="h-11 w-full md:h-9">
                  <SelectValue placeholder="수강생 선택" />
                </SelectTrigger>
                <SelectContent>
                  {students.map((student) => (
                    <SelectItem
                      key={student.profile_id}
                      value={student.profile_id}
                    >
                      <div className="flex items-center gap-2">
                        <div
                          className="h-3 w-3 rounded-full"
                          style={{
                            backgroundColor: student.color || "#3B82F6",
                          }}
                        />
                        <span>{student.name}</span>
                        {student.phone && (
                          <span className="text-muted-foreground ml-1 text-xs">
                            {student.phone}
                          </span>
                        )}
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {mode === "create" ? (
            <div className="space-y-2">
              <div className="registration-repeat">
                <b>반복</b>
                <span className="seg">
                  {[false, true].map((repeat) => (
                    <button
                      type="button"
                      key={String(repeat)}
                      aria-pressed={isRecurring === repeat}
                      onClick={() => setIsRecurring(repeat)}
                    >
                      {repeat
                        ? selectedDate
                          ? "매주 " +
                            "일월화수목금토"[
                              new Date(selectedDate + "T12:00:00Z").getUTCDay()
                            ] +
                            "요일"
                          : "매주 반복"
                        : "한 번만"}
                    </button>
                  ))}
                </span>
              </div>
              {isRecurring && (
                <p className="text-muted-foreground text-xs">
                  수강생의 수강 종료일까지 매주 같은 요일에 등록됩니다. 클래스의
                  총 회차로 제한하지 않습니다.
                </p>
              )}
              {isRecurring &&
                programs.find(
                  (p) => String(p.program_id) === String(selectedProgramId),
                )?.booking_entitlement_mode === "lesson_pass" && (
                  <label className="field">
                    총 예약 건수
                    <input
                      type="number"
                      name="repeat_count"
                      min={1}
                      max={999}
                      required
                      defaultValue={4}
                    />
                    <small>
                      한 명당 전체 타임을 합친 건수예요. 횟수가 부족하면 모두
                      저장하지 않아요.
                    </small>
                  </label>
                )}
              <input
                type="hidden"
                name="is_recurring"
                value={isRecurring ? "true" : "false"}
              />
            </div>
          ) : (
            <p className="text-muted-foreground text-sm">
              {defaultValues?.is_recurring
                ? "반복 일정입니다. 아래에서 수정할 회차 범위를 선택해 주세요. 수강생을 변경하는 일정은 기존 반복 묶음에서 분리됩니다."
                : "단건 일정입니다. 반복 일정은 새 일정 등록에서 만들 수 있습니다."}
            </p>
          )}
        </div>

        {mode === "edit" && (
          <div className="space-y-2">
            <Label>수정 범위</Label>
            <div className="flex flex-col gap-2 md:flex-row md:gap-4">
              <div className="flex items-center space-x-2">
                <input
                  type="radio"
                  id="update_single"
                  name="update_scope"
                  value="single"
                  defaultChecked
                />
                <label htmlFor="update_single" className="text-sm">
                  선택한 일정만 수정
                </label>
              </div>
              <div className="flex items-center space-x-2">
                <input
                  type="radio"
                  id="update_future"
                  name="update_scope"
                  value="future"
                />
                <label htmlFor="update_future" className="text-sm">
                  이후 일정 일괄 수정
                </label>
              </div>
            </div>
          </div>
        )}

        <div
          ref={reserveMobileDockSpace}
          className="registration-dock bg-card/95 fixed inset-x-0 z-30 border-t px-4 py-3 backdrop-blur md:static md:flex md:justify-end md:gap-3 md:border-0 md:bg-transparent md:p-0"
        >
          <div className="mb-3 min-w-0 md:hidden">
            <div className="text-muted-foreground flex items-center gap-3 text-xs">
              <span className="flex min-w-0 items-center gap-1">
                <UsersIcon className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{studentLabel}</span>
              </span>
              <span className="flex shrink-0 items-center gap-1">
                <CalendarDaysIcon className="size-3.5" aria-hidden="true" />
                {dateLabel}
              </span>
            </div>
            <div className="mt-1 flex items-center gap-1 text-sm font-semibold">
              <Clock3Icon className="text-primary size-4" aria-hidden="true" />
              <span>
                {(mode === "create" && !manualTime
                  ? extraTimes.join(", ")
                  : selectedTime) || "시간 미선택"}
              </span>
              {selectedDurationLabel && <span>· {selectedDurationLabel}</span>}
              {selectedProgram && (
                <span className="text-muted-foreground truncate font-normal">
                  · {selectedProgram.title}
                </span>
              )}
            </div>
          </div>
          <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2 md:flex md:gap-3">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => history.back()}
            >
              취소
            </Button>
            <Button
              type="submit"
              className="min-h-11"
              disabled={
                isSubmitting ||
                (mode === "create" && selectedStudents.size === 0) ||
                (mode === "create" && !manualTime
                  ? !extraTimes.length
                  : !selectedTime) ||
                !selectedDate ||
                !selectedProgram
              }
            >
              {isSubmitting
                ? "저장 중..."
                : mode === "create"
                  ? selectedStudents.size > 1
                    ? `${selectedStudents.size}명 일정 등록`
                    : "일정 등록"
                  : "수정 완료"}
            </Button>
          </div>
        </div>
      </fetcher.Form>

      <Dialog open={!!errorMessage} onOpenChange={() => setErrorMessage(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {mode === "create" ? "등록 실패" : "수정 실패"}
            </DialogTitle>
            <DialogDescription className="whitespace-pre-line">
              {errorMessage}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button onClick={() => setErrorMessage(null)}>확인</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
