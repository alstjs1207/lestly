import {
  ChevronRightIcon,
  InfoIcon,
  PlusIcon,
  UploadIcon,
  XIcon,
} from "lucide-react";
import {
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
} from "react";
import { Link, useBlocker, useFetcher } from "react-router";

import { Button } from "~/core/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "~/core/components/ui/dialog";
import { Input } from "~/core/components/ui/input";
import { Label } from "~/core/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "~/core/components/ui/select";
import { Textarea } from "~/core/components/ui/textarea";
import { useFormValidation } from "~/core/hooks/use-form-validation";
import { reserveMobileDockSpace } from "~/features/admin/components/mobile-dock-space";

import { PROGRAM_STATUS, durationLabel } from "../utils/classes-format";
import {
  ClassTimeGroups,
  initialTimeGroups,
  timeGroupValues,
} from "./class-time-groups";
import InlineInstructorDialog from "./inline-instructor-dialog";
import { MobileNav } from "./mobile-nav";
import { useAdminNotice } from "./schedule-toast";

interface CurriculumItem {
  session: number;
  title: string;
  description?: string;
}

interface Instructor {
  instructor_id: number;
  name: string;
}

interface ProgramFormProps {
  mode: "create" | "edit";
  instructors?: Instructor[];
  /** Where 취소 and the mobile back button go. */
  backTo: string;
  defaultValues?: {
    program_id?: number;
    instructor_id?: number;
    title?: string;
    subtitle?: string;
    description?: string;
    status?: string;
    level?: string;
    price?: number;
    slug?: string;
    cover_image_url?: string;
    location_type?: string;
    location_address?: string;
    duration_minutes?: number;
    weekly_starts?: string[] | null;
    booking_duration_minutes?: number[];
    total_sessions?: number | null;
    curriculum?: CurriculumItem[];
    max_capacity?: number;
    is_public?: boolean;
    booking_entitlement_mode?: string;
  };
}

const ADD_INSTRUCTOR = "__add_instructor";

function digits(value: string) {
  return value.replace(/[^0-9]/g, "").replace(/^0+(?=\d)/, "");
}

export default function ProgramForm({
  mode,
  instructors = [],
  backTo,
  defaultValues,
}: ProgramFormProps) {
  const fetcher = useFetcher<{ error?: string }>();
  const isSubmitting = fetcher.state !== "idle";
  const fileInputRef = useRef<HTMLInputElement>(null);
  const instructorAddRef = useRef<HTMLButtonElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const original = useRef<string | null>(null);
  const [, markChanged] = useReducer((version: number) => version + 1, 0);
  const [dirty, setDirty] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const validation = useFormValidation((field) => {
    if (field.closest(".six-more-item")) setMoreOpen(true);
  });
  const [level, setLevel] = useState(defaultValues?.level ?? "");
  const [status, setStatus] = useState(defaultValues?.status || "DRAFT");
  const [locationType, setLocationType] = useState(
    defaultValues?.location_type || "offline",
  );
  const [price, setPrice] = useState(
    defaultValues?.price != null ? String(defaultValues.price) : "",
  );
  const [instructorId, setInstructorId] = useState(
    defaultValues?.instructor_id?.toString() ?? "",
  );
  const [addedInstructors, setAddedInstructors] = useState<Instructor[]>([]);
  const [instructorDialogOpen, setInstructorDialogOpen] = useState(false);
  const showNotice = useAdminNotice();
  const availableInstructors = [
    ...instructors,
    ...addedInstructors.filter(
      (added) =>
        !instructors.some((item) => item.instructor_id === added.instructor_id),
    ),
  ];

  const initialDuration = String(defaultValues?.duration_minutes ?? 180);
  const [defaultDuration, setDefaultDuration] = useState(initialDuration);
  const durationNumber = Number(defaultDuration);
  // The "추가 허용 수업 길이" field was removed from the design, but the saved
  // extra lengths are still submitted unchanged so saving the form does not
  // change which lengths bookings may use.
  const extraDurations = (defaultValues?.booking_duration_minutes ?? []).filter(
    (n) => n !== defaultValues?.duration_minutes,
  );
  const allowedDurations = [...new Set([durationNumber, ...extraDurations])];

  const timetableEntries =
    defaultValues?.weekly_starts === null
      ? null
      : (defaultValues?.weekly_starts ?? []);
  const [timeGroups, setTimeGroups] = useState(() =>
    initialTimeGroups(timetableEntries),
  );
  const weeklyCount = timeGroupValues(timeGroups).length;

  // 커리큘럼 동적 필드 상태
  const [curriculum, setCurriculum] = useState<CurriculumItem[]>(
    defaultValues?.curriculum || [],
  );

  // 커버 이미지 상태
  const [coverImagePreview, setCoverImagePreview] = useState<string | null>(
    defaultValues?.cover_image_url || null,
  );
  const [coverImageFile, setCoverImageFile] = useState<File | null>(null);

  // Compare the submitted fields and unfinished timetable groups. Undoing
  // an edit should also clear the leave prompt.
  useLayoutEffect(() => {
    if (mode !== "edit" || !formRef.current) return;
    const fields = new FormData(formRef.current);
    // Radix mounts the native select options after hydration. Use their
    // controlled values so that mounting them does not count as an edit.
    fields.delete("level");
    fields.delete("status");
    fields.delete("cover_image");
    const snapshot = JSON.stringify([
      [...fields],
      level,
      status,
      coverImageFile && [
        coverImageFile.name,
        coverImageFile.lastModified,
        coverImageFile.size,
      ],
      timeGroups.map((group) => [[...group.days].sort(), group.times]),
    ]);
    original.current ??= snapshot;
    const changed = original.current !== snapshot;
    if (dirty !== changed) setDirty(changed);
  });
  useEffect(() => {
    if (!dirty) return;
    const prevent = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", prevent);
    return () => window.removeEventListener("beforeunload", prevent);
  }, [dirty]);
  const blocker = useBlocker(mode === "edit" && dirty && !isSubmitting);
  const newTimes = timeGroups
    .flatMap((group) => group.times.slice(group.savedSlots))
    .filter(Boolean);
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setCoverImageFile(file);
      const reader = new FileReader();
      reader.onload = (event) => {
        setCoverImagePreview(event.target?.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleRemoveImage = () => {
    setCoverImagePreview(null);
    setCoverImageFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const actionUrl =
    mode === "create"
      ? "/api/admin/programs/create"
      : `/api/admin/programs/${defaultValues?.program_id}/update`;

  // 커리큘럼 추가/삭제
  const addCurriculum = () => {
    setCurriculum([
      ...curriculum,
      { session: curriculum.length + 1, title: "", description: "" },
    ]);
  };
  const removeCurriculum = (index: number) => {
    setCurriculum(
      curriculum
        .filter((_, i) => i !== index)
        .map((item, i) => ({ ...item, session: i + 1 })),
    );
  };
  const updateCurriculum = (
    index: number,
    field: keyof CurriculumItem,
    value: string | number,
  ) => {
    const updated = [...curriculum];
    updated[index] = { ...updated[index], [field]: value };
    setCurriculum(updated);
  };

  const statusLabel = PROGRAM_STATUS[status]?.label ?? status;
  const summary =
    mode === "edit" && !dirty
      ? { b: "변경 없음", sub: '상태를 "보관됨"으로 바꾸면 목록 아래로' }
      : {
          b: `주 ${weeklyCount}타임 · ${statusLabel}`,
          sub:
            mode === "edit"
              ? "저장하면 새 예약부터 적용돼요"
              : status === "ACTIVE"
                ? "등록하면 바로 예약에 쓸 수 있어요"
                : "활성으로 바꾸면 예약에 쓸 수 있어요",
        };
  // The add-instructor dialog is modal, so the form behind it cannot be
  // submitted while it is open; the buttons keep their normal look.
  const submitDisabled = isSubmitting;
  const more = "six-more-item" + (moreOpen ? " open" : "");

  return (
    <>
      <fetcher.Form
        ref={formRef}
        method="post"
        action={actionUrl}
        encType="multipart/form-data"
        className="six-ui pg six-cls six-cls-form"
        onChange={() => markChanged()}
        onChangeCapture={validation.clear}
        onInvalidCapture={validation.onInvalidCapture}
      >
        <MobileNav
          title={mode === "create" ? "클래스 등록" : "클래스 수정"}
          back={backTo}
          right={mode === "edit" ? defaultValues?.title : undefined}
        />
        <header className="pg-head six-w">
          <div>
            <h1>{mode === "create" ? "클래스 등록" : "클래스 수정"}</h1>
          </div>
          <div className="actions">
            <Link className="btn" to={backTo}>
              취소
            </Link>
            <button
              type="submit"
              className="btn primary"
              disabled={submitDisabled}
            >
              {isSubmitting
                ? "저장 중..."
                : mode === "create"
                  ? "클래스 등록"
                  : "수정 완료"}
            </button>
          </div>
        </header>
        {validation.error && (
          <p className="badbox six-form-error" role="alert">
            {validation.error}
          </p>
        )}
        {fetcher.data?.error && (
          <p className="badbox six-form-error" role="alert">
            {fetcher.data.error}
          </p>
        )}
        <input
          type="hidden"
          name="booking_duration_minutes"
          value={JSON.stringify(allowedDurations)}
        />
        {/* 공개 관리 UI를 숨겨도 기존 공개 상태와 주소는 수정 시 보존한다. */}
        <input type="hidden" name="slug" value={defaultValues?.slug ?? ""} />
        <input
          type="hidden"
          name="is_public"
          value={defaultValues?.is_public ? "on" : ""}
        />
        {/* JSONB 필드를 hidden input으로 전송 */}
        <input
          type="hidden"
          name="curriculum"
          value={JSON.stringify(curriculum)}
        />
        {/* 기존 커버 이미지 URL (수정 모드에서 이미지 변경 없을 때) */}
        {defaultValues?.cover_image_url &&
          !coverImageFile &&
          coverImagePreview && (
            <input
              type="hidden"
              name="existing_cover_image_url"
              value={defaultValues.cover_image_url}
            />
          )}
        <input type="hidden" name="location_type" value={locationType} />
        <input type="hidden" name="price" value={price} />
        <input type="hidden" name="instructor_id" value={instructorId} />

        <div className="six-split" data-cols="form">
          <div className="card2 six-cf-main">
            <h3 className="six-w">기본 정보</h3>
            <div className="fgrid">
              <div className="field span2" data-o="1">
                <Label htmlFor="title">
                  클래스명 <span className="req">*</span>
                </Label>
                <Input
                  id="title"
                  name="title"
                  required
                  defaultValue={defaultValues?.title ?? ""}
                  placeholder="클래스명"
                />
              </div>

              <div className={"field span2 " + more}>
                <Label htmlFor="subtitle">
                  부제목 <span className="optl">선택</span>
                </Label>
                <Input
                  id="subtitle"
                  name="subtitle"
                  defaultValue={defaultValues?.subtitle ?? ""}
                  placeholder="부제목"
                />
              </div>

              <div className="field" data-o="2">
                <Label htmlFor="status">
                  상태 <span className="req">*</span>
                </Label>
                <Select
                  name="status"
                  value={status}
                  onValueChange={(value) => {
                    setStatus(value);
                  }}
                  required
                >
                  <SelectTrigger id="status">
                    <SelectValue placeholder="상태 선택" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="DRAFT">초안</SelectItem>
                    <SelectItem value="ACTIVE">활성</SelectItem>
                    <SelectItem value="ARCHIVED">보관됨</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className={"field " + more}>
                <Label htmlFor="level">난이도</Label>
                <Select name="level" value={level} onValueChange={setLevel}>
                  <SelectTrigger id="level">
                    <SelectValue placeholder="난이도 선택" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="BEGINNER">초급</SelectItem>
                    <SelectItem value="INTERMEDIATE">중급</SelectItem>
                    <SelectItem value="ADVANCED">고급</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="field span2 six-ins-field" data-o="3">
                <Label htmlFor="instructor_id">
                  담당 강사 <span className="optl">선택</span>
                </Label>
                <div className="fbar">
                  <Select
                    value={instructorId || "unassigned"}
                    onValueChange={(value) => {
                      if (value === ADD_INSTRUCTOR) {
                        setInstructorDialogOpen(true);
                        return;
                      }
                      setInstructorId(value === "unassigned" ? "" : value);
                    }}
                  >
                    <SelectTrigger id="instructor_id">
                      <SelectValue placeholder="미지정">
                        {instructorId
                          ? (availableInstructors.find(
                              (item) =>
                                String(item.instructor_id) === instructorId,
                            )?.name ?? "강사 선택")
                          : "미지정"}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="unassigned">미지정</SelectItem>
                      {availableInstructors.map((instructor) => (
                        <SelectItem
                          key={instructor.instructor_id}
                          value={instructor.instructor_id.toString()}
                        >
                          {instructor.name}
                        </SelectItem>
                      ))}
                      <SelectSeparator />
                      <SelectItem value={ADD_INSTRUCTOR}>
                        + 강사 추가
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  <button
                    ref={instructorAddRef}
                    type="button"
                    className="btn sm six-w"
                    data-six="add-instructor"
                    disabled={isSubmitting}
                    onClick={() => setInstructorDialogOpen(true)}
                  >
                    <PlusIcon className="ic" aria-hidden="true" />
                    강사 추가
                  </button>
                </div>
              </div>
            </div>

            <h3 className="six-w six-h3-gap">수업 정보</h3>
            <div className="fgrid">
              <div className={"field " + more}>
                <span className="six-label" id="location-type-label">
                  수업 형태
                </span>
                <div
                  className="fbar"
                  role="group"
                  aria-labelledby="location-type-label"
                >
                  {(
                    [
                      ["offline", "오프라인"],
                      ["online", "온라인"],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      type="button"
                      key={value}
                      className="chipf"
                      aria-pressed={locationType === value}
                      onClick={() => {
                        setLocationType(value);
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="field six-capf" data-o="5">
                <Label htmlFor="max_capacity">
                  <span className="six-w">수업 정원</span>
                  <span className="six-m">정원</span>
                  <span className="req">*</span>
                </Label>
                <Input
                  id="max_capacity"
                  name="max_capacity"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  max="100"
                  required
                  defaultValue={defaultValues?.max_capacity ?? 5}
                  placeholder="5"
                  aria-describedby="program-capacity-help"
                />
                <span id="program-capacity-help" className="help">
                  1~100<span className="six-w">명</span>
                  {/* Policy guidance the design leaves out visually. */}
                  <span className="sr-only">
                    {" "}
                    이 클래스의 같은 시간대 수업에 참여할 수 있는 최대
                    인원이에요.
                  </span>
                </span>
              </div>

              <div className="field six-dur" data-o="4">
                <label htmlFor="booking-entitlement-mode">예약 방식</label>
                <select
                  className="input full"
                  id="booking-entitlement-mode"
                  name="booking_entitlement_mode"
                  defaultValue={
                    defaultValues?.booking_entitlement_mode ?? "course_period"
                  }
                >
                  <option value="course_period">
                    기간제 · 수강 기간으로 예약
                  </option>
                  <option value="lesson_pass">
                    수강권 · 예약할 때 1회 사용
                  </option>
                </select>
                <p className="help">
                  새 예약부터 적용해요. 이미 잡힌 예약에서 횟수를 빼지 않아요.
                  수강권은 따로 발급해 주세요.
                </p>
                <Label htmlFor="duration_minutes">
                  <span>
                    수업 시간<span className="six-w"> </span>(분){" "}
                  </span>
                  <span className="req">*</span>
                </Label>
                <div className="six-dur-box">
                  <Input
                    id="duration_minutes"
                    name="duration_minutes"
                    type="number"
                    inputMode="numeric"
                    min="1"
                    max="1440"
                    step="1"
                    required
                    value={defaultDuration}
                    onChange={(e) => setDefaultDuration(e.target.value)}
                    aria-describedby="program-duration-help"
                  />
                  <span className="dur-h six-m" aria-hidden="true">
                    {durationLabel(durationNumber)}
                  </span>
                </div>
                <div className="durq six-m">
                  {(
                    [
                      [30, "+30분"],
                      [60, "+1시간"],
                    ] as const
                  ).map(([add, label]) => (
                    <button
                      type="button"
                      key={add}
                      onClick={() => {
                        setDefaultDuration(
                          String(Math.min(1440, (durationNumber || 0) + add)),
                        );
                      }}
                    >
                      {label}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="rst"
                    onClick={() => setDefaultDuration(initialDuration)}
                  >
                    초기화
                  </button>
                </div>
                <span id="program-duration-help" className="help">
                  <span className="six-w">타임 하나의 길이</span>
                  <span className="six-m">누를 때마다 더해져요</span>
                  {/* Policy guidance (CAT): the design has no visible note,
                      so it is read with the field only. */}
                  <span className="sr-only">
                    {" "}
                    수업 시간과 정원은 이 클래스의 실제 예약에 적용돼요.
                    {mode === "create" &&
                      " 새 클래스에는 조직 기본값을 채워요. 나중에 조직 기본값을 바꿔도 기존 클래스는 유지돼요."}
                  </span>
                </span>
              </div>

              <div className={"field " + more}>
                <Label htmlFor="total_sessions">총 회차</Label>
                <Input
                  id="total_sessions"
                  name="total_sessions"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  defaultValue={
                    defaultValues?.total_sessions ??
                    (mode === "create" ? 4 : "")
                  }
                  aria-describedby="program-sessions-help"
                />
                <span id="program-sessions-help" className="sr-only">
                  클래스 소개용 회차예요. 반복 예약은 이 횟수가 아닌 수강생의
                  수강 종료일까지 만들어져요.
                </span>
              </div>

              <div className={"field " + more}>
                <Label htmlFor="price-display">가격 (원)</Label>
                <Input
                  id="price-display"
                  inputMode="numeric"
                  autoComplete="off"
                  value={price ? Number(price).toLocaleString("ko-KR") : ""}
                  onChange={(e) => setPrice(digits(e.target.value))}
                  placeholder="0"
                />
              </div>

              <div className={"field span2 " + more}>
                <Label htmlFor="description">
                  클래스 설명 <span className="optl">선택</span>
                </Label>
                <Textarea
                  id="description"
                  name="description"
                  defaultValue={defaultValues?.description}
                  placeholder="클래스에 대한 설명"
                  rows={3}
                />
              </div>
            </div>
          </div>

          <div className="six-col six-cf-side">
            <section className="card2 six-tg-card" data-o="6">
              <div className="hd">
                <div>
                  <h3 id="class-times-label">
                    타임 <span className="req">*</span>
                  </h3>
                  <div className="sub">
                    시작 시각만 고르면 끝 시각은 수업 시간에 맞춰 정해져요
                  </div>
                </div>
              </div>
              <ClassTimeGroups
                editing={mode === "edit"}
                entries={timetableEntries}
                groups={timeGroups}
                onGroupsChange={(groups) => {
                  setTimeGroups(groups);
                }}
                duration={durationNumber}
              />
            </section>

            <button
              type="button"
              className="hint six-more-toggle six-m"
              aria-expanded={moreOpen}
              onClick={() => setMoreOpen((open) => !open)}
            >
              <ChevronRightIcon aria-hidden="true" />
              난이도 · 가격 · 장소 · 이미지 · 설명 · 커리큘럼
            </button>

            <section className={"card2 " + more}>
              <h3>커버 이미지</h3>
              <div className="upl">
                {coverImagePreview ? (
                  <img className="thumb" src={coverImagePreview} alt="" />
                ) : (
                  <span className="thumb" />
                )}
                <div>
                  JPG·PNG·WebP · 5MB 이하
                  <br />
                  <span className="fbar six-upl-acts">
                    <button
                      type="button"
                      className="btn sm"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <UploadIcon className="ic" aria-hidden="true" />
                      파일 선택
                    </button>
                    {coverImagePreview && (
                      <button
                        type="button"
                        className="btn sm"
                        onClick={handleRemoveImage}
                      >
                        <XIcon className="ic" aria-hidden="true" />
                        제거
                      </button>
                    )}
                  </span>
                </div>
              </div>
              {coverImagePreview && (
                // CAT-005: the saved cover is previewed at the public page's
                // mobile (390:300) and PC (1200:400) crops. The design draws
                // the empty state only.
                <div className="six-cover-previews">
                  {(
                    [
                      ["모바일", "390 / 300"],
                      ["PC", "1200 / 400"],
                    ] as const
                  ).map(([label, ratio]) => (
                    <figure key={label}>
                      <figcaption>{label} 커버 미리보기</figcaption>
                      <img
                        src={coverImagePreview}
                        alt={`${label} 커버 미리보기`}
                        style={{ aspectRatio: ratio }}
                      />
                    </figure>
                  ))}
                </div>
              )}
              <input
                ref={fileInputRef}
                type="file"
                name="cover_image"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                aria-label="커버 이미지 파일"
                onChange={handleFileChange}
              />
            </section>

            <section className={"card2 " + more}>
              <h3>
                <label htmlFor="location_address">수업 장소</label>
              </h3>
              <Input
                id="location_address"
                name="location_address"
                defaultValue={defaultValues?.location_address}
                placeholder="서울시 강남구 테헤란로 123, 4층"
              />
            </section>

            <section className={"card2 " + more}>
              <div className="hd">
                <h3>커리큘럼</h3>
                <button
                  type="button"
                  className="btn sm"
                  onClick={addCurriculum}
                >
                  <PlusIcon className="ic" aria-hidden="true" />
                  회차 추가
                </button>
              </div>
              {curriculum.map((item, index) => (
                <div key={index} className="field six-cur-item">
                  <div className="six-cur-head">
                    <Label htmlFor={"curriculum-" + index}>
                      {item.session}회차
                    </Label>
                    <button
                      type="button"
                      className="six-x"
                      aria-label={item.session + "회차 삭제"}
                      onClick={() => removeCurriculum(index)}
                    >
                      ×
                    </button>
                  </div>
                  <Input
                    id={"curriculum-" + index}
                    value={item.title}
                    onChange={(e) =>
                      updateCurriculum(index, "title", e.target.value)
                    }
                    placeholder="회차 제목"
                  />
                  <Input
                    aria-label={item.session + "회차 설명"}
                    value={item.description || ""}
                    onChange={(e) =>
                      updateCurriculum(index, "description", e.target.value)
                    }
                    placeholder="설명 (선택)"
                  />
                </div>
              ))}
            </section>
          </div>
        </div>

        {mode === "edit" && (
          <div className="infobox six-m six-edit-info">
            <InfoIcon aria-hidden="true" />
            타임·정원을 바꿔도 이미 잡힌 예약은 그대로예요 · 새 예약부터 적용
          </div>
        )}

        <div ref={reserveMobileDockSpace} className="m-dock six-m">
          <div className="sum">
            <b className="tnum">{summary.b}</b>
            <span>{summary.sub}</span>
          </div>
          <Button type="submit" disabled={submitDisabled}>
            {isSubmitting
              ? "저장 중..."
              : mode === "create"
                ? "등록"
                : "수정 완료"}
          </Button>
        </div>
      </fetcher.Form>
      <Dialog
        open={blocker.state === "blocked"}
        onOpenChange={(open) => {
          if (!open && blocker.state === "blocked") blocker.reset();
        }}
      >
        <DialogContent className="schedule-sheet scope-sheet">
          <DialogHeader>
            <DialogTitle>저장하지 않고 나갈까요?</DialogTitle>
            <DialogDescription>
              {newTimes.length === 1
                ? `바꾼 내용(${newTimes[0]} 회차 추가)은 저장되지 않아요`
                : "바꾼 내용은 저장되지 않아요"}
            </DialogDescription>
          </DialogHeader>
          <div className="acts">
            <button
              type="button"
              className="btn"
              onClick={() => blocker.reset?.()}
            >
              계속 수정
            </button>
            <button
              type="button"
              className="btn danger"
              onClick={() => blocker.proceed?.()}
            >
              나가기
            </button>
          </div>
        </DialogContent>
      </Dialog>
      {instructorDialogOpen && (
        <InlineInstructorDialog
          onOpenChange={setInstructorDialogOpen}
          onCloseAutoFocus={() => instructorAddRef.current?.focus()}
          onCreated={(instructor) => {
            setAddedInstructors((current) => [
              ...current.filter(
                (item) => item.instructor_id !== instructor.instructor_id,
              ),
              instructor,
            ]);
            setInstructorId(String(instructor.instructor_id));
            showNotice(`${instructor.name} 강사를 추가하고 선택했어요`);
          }}
        />
      )}
    </>
  );
}
