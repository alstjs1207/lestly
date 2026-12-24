import {
  ChevronRightIcon,
  CircleAlertIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { type ChangeEvent, useEffect, useId, useRef, useState } from "react";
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
import { Input } from "~/core/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/core/components/ui/select";
import { Textarea } from "~/core/components/ui/textarea";
import { useFormValidation } from "~/core/hooks/use-form-validation";
import { reserveMobileDockSpace } from "~/features/admin/components/mobile-dock-space";

import {
  type StudentTypeOption,
  getDefaultStudentType,
} from "../../organizations/student-types";
import {
  formatStudentPhone,
  kstMonthDay,
  kstToday,
} from "../utils/students-format";
import { MobileNav } from "./mobile-nav";
import StudentCourseDates from "./student-course-dates";

interface StudentFormProps {
  mode: "create" | "edit";
  studentTypes: StudentTypeOption[];
  /** Page title (web h1 and mobile nav). */
  title: string;
  /** Where 취소 and the mobile back button go. */
  backTo: string;
  /** Mobile nav right label (student name on the edit screen). */
  navRight?: string;
  defaultValues?: {
    profile_id?: string;
    email?: string;
    name?: string;
    type?: string;
    region?: string;
    birth_date?: string;
    description?: string;
    class_start_date?: string;
    class_end_date?: string;
    phone?: string;
    parent_name?: string;
    parent_phone?: string;
    color?: string;
  };
}

type StudentFormField =
  | "name"
  | "phone"
  | "email"
  | "type"
  | "region"
  | "birth_date"
  | "parent_phone"
  | "class_start_date"
  | "class_end_date"
  | "color";

type StudentFormActionData = {
  success: false;
  error?: string;
  confirmation?: { token: string; cancel_count: number; dates?: string[] };
  fieldErrors?: Partial<Record<StudentFormField, string[]>>;
};

function FieldError({ errors }: { errors?: string[] }) {
  if (!errors?.length) return null;
  return (
    <p className="errm" role="alert">
      {errors[0]}
    </p>
  );
}

function formatPhoneInput(event: ChangeEvent<HTMLInputElement>) {
  const value = event.currentTarget.value;
  const raw = value.replace(/\D/g, "").slice(0, 11);
  const prefix = raw.startsWith("02") ? 2 : 3;
  const tail = raw.slice(prefix);
  event.currentTarget.value = [
    raw.slice(0, prefix),
    tail.length > 4 ? tail.slice(0, -4) : tail,
    tail.length > 4 ? tail.slice(-4) : "",
  ]
    .filter(Boolean)
    .join("-");
  event.currentTarget.setCustomValidity(
    raw && raw.length < 9 ? "전화번호 숫자 9~11자리를 입력해 주세요." : "",
  );
}

export default function StudentForm({
  mode,
  defaultValues,
  studentTypes,
  title,
  backTo,
  navRight,
}: StudentFormProps) {
  const formId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const availableTypes = studentTypes.filter(
    (type) =>
      type.is_active || (mode === "edit" && type.code === defaultValues?.type),
  );
  const fetcher = useFetcher<StudentFormActionData>();
  const isSubmitting = fetcher.state !== "idle";
  const [color, setColor] = useState(defaultValues?.color || "#3B82F6");
  const fieldErrors = fetcher.data?.fieldErrors;
  const confirmation = fetcher.data?.confirmation;
  const hasMoreErrors = Boolean(
    fieldErrors?.region ||
      fieldErrors?.birth_date ||
      fieldErrors?.parent_phone ||
      fieldErrors?.color,
  );
  // Start expanded when the student already has optional info, so saved
  // guardian/region values are visible on mobile without an extra tap.
  const [moreOpen, setMoreOpen] = useState(() =>
    Boolean(
      defaultValues?.region ||
        defaultValues?.birth_date ||
        defaultValues?.parent_name ||
        defaultValues?.parent_phone ||
        defaultValues?.description,
    ),
  );
  const showMore = moreOpen || hasMoreErrors;
  const validation = useFormValidation((field) => {
    if (field.closest(".stu-more")) setMoreOpen(true);
  });
  const [startValue, setStartValue] = useState(
    defaultValues?.class_start_date || "",
  );
  const [registrationMode, setRegistrationMode] = useState("course_period");
  const endRequired =
    registrationMode !== "lesson_pass" &&
    (mode === "create" || Boolean(startValue));
  const requiredCount = endRequired ? 4 : 3;

  // Mobile dock summary: 필수 4개 (이름·전화번호·유형·종료일).
  const defaultType =
    defaultValues?.type || getDefaultStudentType(studentTypes) || "";
  const [filled, setFilled] = useState({
    name: Boolean(defaultValues?.name),
    phone: Boolean(defaultValues?.phone),
    type: Boolean(defaultType),
    end: Boolean(defaultValues?.class_end_date),
  });
  // A field rejected by the server counts as missing until it is edited again.
  const [editedSinceResult, setEditedSinceResult] = useState<string[]>([]);
  useEffect(() => {
    setEditedSinceResult([]);
  }, [fetcher.data]);
  const rejected = (field: StudentFormField) =>
    Boolean(fieldErrors?.[field]?.length) && !editedSinceResult.includes(field);
  const filledCount = [
    filled.name && !rejected("name"),
    filled.phone && !rejected("phone"),
    filled.type && !rejected("type"),
    endRequired && filled.end && !rejected("class_end_date"),
  ].filter(Boolean).length;

  // Confirmation sheet for an end-date change that cancels bookings.
  const [endValue, setEndValue] = useState(defaultValues?.class_end_date || "");
  const [confirmOpen, setConfirmOpen] = useState(false);
  useEffect(() => {
    if (confirmation) setConfirmOpen(true);
  }, [confirmation]);
  useEffect(() => {
    if (isSubmitting) setConfirmOpen(false);
  }, [isSubmitting]);

  const randomizeColor = () => {
    const hex =
      "#" +
      Math.floor(Math.random() * 0xffffff)
        .toString(16)
        .padStart(6, "0");
    setColor(hex);
  };

  const actionUrl =
    mode === "create"
      ? "/api/admin/students/create"
      : `/api/admin/students/${defaultValues?.profile_id}/update`;

  const submitLabel = isSubmitting
    ? "저장 중…"
    : mode === "create"
      ? "수강생 등록"
      : confirmation
        ? "확인하고 저장"
        : "수정 완료";
  const dockLabel = isSubmitting
    ? "저장 중…"
    : mode === "create"
      ? "등록"
      : confirmation
        ? "확인하고 저장"
        : "수정 완료";

  return (
    <div className="six-ui pg six-stu stu-form">
      <MobileNav back={backTo} title={title} right={navRight ?? ""} />

      <div className="pg-head stu-w">
        <div>
          <h1>{title}</h1>
        </div>
        <div className="actions">
          <Link className="btn" to={backTo}>
            취소
          </Link>
          <button
            type="submit"
            form={formId}
            className={"btn primary" + (isSubmitting ? " dis" : "")}
            disabled={isSubmitting}
          >
            {submitLabel}
          </button>
        </div>
      </div>

      {fetcher.data?.error && !confirmation && (
        <div className="badbox" role="alert">
          <CircleAlertIcon aria-hidden="true" />
          <span>
            <b>저장하지 못했어요.</b> {fetcher.data.error}
          </span>
        </div>
      )}

      {validation.error && (
        <p className="badbox" role="alert">
          {validation.error}
        </p>
      )}
      <fetcher.Form
        onInvalidCapture={validation.onInvalidCapture}
        onChangeCapture={validation.clear}
        id={formId}
        ref={formRef}
        method="post"
        action={actionUrl}
        className="card2 stu-form-card"
        onChange={(event) => {
          const form = event.currentTarget;
          const changed = (event.target as HTMLInputElement).name;
          if (changed && !editedSinceResult.includes(changed))
            setEditedSinceResult((current) => [...current, changed]);
          const value = (name: string) =>
            String(new FormData(form).get(name) ?? "").trim();
          setFilled((current) => ({
            ...current,
            name: Boolean(value("name")),
            phone: Boolean(value("phone")),
            end: Boolean(value("class_end_date")),
          }));
        }}
      >
        {confirmation && (
          <input
            type="hidden"
            name="lifecycle_confirmation"
            value={confirmation.token}
          />
        )}
        <div className="stu-fgrid">
          <div className="field stu-o-name">
            <label htmlFor="name">
              이름{" "}
              <span className="req" aria-hidden="true">
                *
              </span>
            </label>
            <Input
              id="name"
              name="name"
              required
              defaultValue={defaultValues?.name}
              placeholder="이름"
              aria-invalid={Boolean(fieldErrors?.name?.length)}
            />
            <FieldError errors={fieldErrors?.name} />
          </div>

          <div className="field stu-o-phone">
            <label htmlFor="phone">
              전화번호{" "}
              <span className="req" aria-hidden="true">
                *
              </span>
            </label>
            <Input
              id="phone"
              name="phone"
              type="tel"
              inputMode="numeric"
              className="tnum"
              required
              defaultValue={formatStudentPhone(defaultValues?.phone)}
              onChange={formatPhoneInput}
              placeholder="010-1234-5678"
              autoComplete="tel"
              aria-invalid={Boolean(fieldErrors?.phone?.length)}
              aria-describedby={
                fieldErrors?.phone?.length ? undefined : "phone-help"
              }
            />
            {fieldErrors?.phone?.length ? (
              <FieldError errors={fieldErrors.phone} />
            ) : (
              <p id="phone-help" className="help stu-m">
                숫자만 입력하면 하이픈이 붙어요
              </p>
            )}
          </div>

          <div className="field stu-o-type">
            <label htmlFor="type">
              유형{" "}
              <span className="req" aria-hidden="true">
                *
              </span>
            </label>
            <Select
              name="type"
              defaultValue={defaultType || undefined}
              required
              onValueChange={(value) => {
                setFilled((current) => ({ ...current, type: Boolean(value) }));
                setEditedSinceResult((current) => [...current, "type"]);
              }}
            >
              <SelectTrigger
                id="type"
                className="w-full"
                aria-invalid={Boolean(fieldErrors?.type?.length)}
              >
                <SelectValue placeholder="유형 선택" />
              </SelectTrigger>
              <SelectContent>
                {availableTypes.map((type) => (
                  <SelectItem key={type.code} value={type.code}>
                    {type.label}
                    {!type.is_active ? " (현재 유형 · 사용 중지)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError errors={fieldErrors?.type} />
          </div>

          {mode === "create" && (
            <div className="field">
              <label htmlFor="registration-mode">등록 방식</label>
              <select
                className="input full"
                id="registration-mode"
                name="registration_mode"
                value={registrationMode}
                onChange={(e) => setRegistrationMode(e.target.value)}
              >
                <option value="course_period">
                  기간제 · 수강 기간으로 예약
                </option>
                <option value="lesson_pass">수강권 · 횟수로 예약</option>
              </select>
              {registrationMode === "lesson_pass" && (
                <p className="help">
                  수강 기간 없이 등록해요. 등록 후 수강권을 따로 발급해 주세요.
                </p>
              )}
            </div>
          )}
          {registrationMode !== "lesson_pass" && (
            <StudentCourseDates
              creating={mode === "create"}
              startDate={defaultValues?.class_start_date}
              endDate={defaultValues?.class_end_date}
              errors={fieldErrors}
              onStartChange={setStartValue}
              onEndChange={(value) => {
                setEndValue(value);
                setFilled((current) => ({ ...current, end: Boolean(value) }));
                setEditedSinceResult((current) => [
                  ...current,
                  "class_end_date",
                ]);
              }}
            />
          )}

          <div className="field stu-o-email">
            <label htmlFor="email">
              이메일 <span className="optl">선택</span>
            </label>
            <Input
              id="email"
              name="email"
              type="email"
              defaultValue={defaultValues?.email}
              placeholder="이메일"
              autoComplete="email"
              aria-invalid={Boolean(fieldErrors?.email?.length)}
            />
            <FieldError errors={fieldErrors?.email} />
          </div>

          <button
            type="button"
            className="hint stu-more-toggle stu-m"
            aria-expanded={showMore}
            aria-controls={formId + "-more"}
            onClick={() => setMoreOpen((open) => !open)}
          >
            <ChevronRightIcon className="ic sm" aria-hidden="true" />
            지역 · 생년월일 · 보호자 · 캘린더 색상 · 설명
          </button>

          <div
            id={formId + "-more"}
            className="stu-more"
            data-open={showMore ? "" : undefined}
          >
            <div className="field stu-o-region">
              <label htmlFor="region">
                지역 <span className="optl">선택</span>
              </label>
              <Input
                id="region"
                name="region"
                defaultValue={defaultValues?.region}
                placeholder="예: 서울 마포구"
                aria-invalid={Boolean(fieldErrors?.region?.length)}
              />
              <FieldError errors={fieldErrors?.region} />
            </div>
            <div className="field stu-o-birth">
              <label htmlFor="birth_date">
                생년월일 <span className="optl">선택</span>
              </label>
              <Input
                id="birth_date"
                name="birth_date"
                type="text"
                inputMode="numeric"
                autoComplete="bday"
                placeholder="예: 2000-03-15"
                pattern="[0-9]{4}-[0-9]{2}-[0-9]{2}"
                title="생년월일 숫자 8자리를 입력해 주세요"
                onChange={(event) => {
                  const digits = event.currentTarget.value
                    .replace(/\D/g, "")
                    .slice(0, 8);
                  const value = [
                    digits.slice(0, 4),
                    digits.slice(4, 6),
                    digits.slice(6),
                  ]
                    .filter(Boolean)
                    .join("-");
                  event.currentTarget.value = value;
                  const time = Date.parse(value + "T00:00:00Z");
                  const valid =
                    Number.isFinite(time) &&
                    new Date(time).toISOString().startsWith(value + "T") &&
                    value <= kstToday();
                  event.currentTarget.setCustomValidity(
                    value && !valid
                      ? "오늘까지의 올바른 생년월일을 입력해 주세요."
                      : "",
                  );
                }}
                className="tnum"
                defaultValue={defaultValues?.birth_date}
                aria-invalid={Boolean(fieldErrors?.birth_date?.length)}
              />
              <FieldError errors={fieldErrors?.birth_date} />
            </div>
            <div
              className="field stu-o-parent"
              role="group"
              aria-labelledby={formId + "-parent"}
            >
              <label id={formId + "-parent"} htmlFor="parent_name">
                보호자 정보 <span className="optl">선택</span>
              </label>
              <div className="fgrid stu-parent">
                <Input
                  id="parent_name"
                  name="parent_name"
                  aria-label="보호자 이름"
                  defaultValue={defaultValues?.parent_name}
                  placeholder="보호자 이름"
                />
                <Input
                  id="parent_phone"
                  name="parent_phone"
                  type="tel"
                  className="tnum"
                  inputMode="numeric"
                  autoComplete="section-guardian tel"
                  onChange={formatPhoneInput}
                  aria-label="보호자 연락처"
                  aria-invalid={Boolean(fieldErrors?.parent_phone?.length)}
                  defaultValue={formatStudentPhone(defaultValues?.parent_phone)}
                  placeholder="보호자 연락처"
                />
              </div>
              <FieldError errors={fieldErrors?.parent_phone} />
            </div>
            <div className="field stu-o-color">
              <label htmlFor="color">캘린더 색상</label>
              <div className="fbar">
                <input
                  id="color"
                  name="color"
                  type="color"
                  className="stu-swatch"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  aria-invalid={Boolean(fieldErrors?.color?.length)}
                />
                <button
                  type="button"
                  className="btn sm"
                  onClick={randomizeColor}
                >
                  랜덤
                </button>
              </div>
              <FieldError errors={fieldErrors?.color} />
            </div>
            <div className="field stu-o-desc">
              <label htmlFor="description">설명</label>
              <Textarea
                id="description"
                name="description"
                defaultValue={defaultValues?.description}
                placeholder="메모"
                rows={3}
              />
            </div>
          </div>
        </div>

        <div ref={reserveMobileDockSpace} className="m-dock stu-m">
          <div className="sum">
            <b className="tnum">
              필수 {requiredCount}개 중 {filledCount}개
            </b>
            <span>이름·전화번호·유형{endRequired ? "·종료일" : ""}</span>
          </div>
          <Button type="submit" disabled={isSubmitting}>
            {dockLabel}
          </Button>
        </div>
      </fetcher.Form>

      {confirmation && (
        <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
          <DialogContent className="admin-sheet stu-state">
            <DialogHeader>
              <DialogTitle>예약 자동 취소 확인</DialogTitle>
              <DialogDescription className="tnum">
                수업 종료일 {defaultValues?.class_end_date || "없음"} →{" "}
                {endValue || "없음"}
              </DialogDescription>
            </DialogHeader>
            <div className="badbox">
              <TriangleAlertIcon aria-hidden="true" />
              <span className="tnum">
                종료일 뒤 예약 {confirmation.cancel_count}건
                {confirmation.dates?.length
                  ? `(${confirmation.dates.map((d) => kstMonthDay(d)).join(", ")})`
                  : ""}
                이 취소돼요
              </span>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setConfirmOpen(false)}
              >
                다시 수정
              </Button>
              <Button
                type="submit"
                form={formId}
                variant="destructive"
                disabled={isSubmitting}
              >
                확인하고 저장
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
