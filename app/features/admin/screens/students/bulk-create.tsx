import type {
  BulkStudentActionData,
  BulkStudentRow,
} from "../../lib/student-bulk";
import type { EditableStudentRow } from "../../lib/student-bulk-draft";
import type { Route } from "./+types/bulk-create";

import {
  CheckIcon,
  CircleAlertIcon,
  InfoIcon,
  PlusIcon,
  XIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useFetcher } from "react-router";

import { Input } from "~/core/components/ui/input";
import { Textarea } from "~/core/components/ui/textarea";
import makeServerClient from "~/core/lib/supa-client.server";

import {
  getDefaultStudentType,
  studentTypeLabelMap,
} from "../../../organizations/student-types";
import { getStudentTypes } from "../../../organizations/student-types.server";
import { useAdminNotice } from "../../components/schedule-toast";
import StudentCourseDates from "../../components/student-course-dates";
import StudentInviteDialog from "../../components/student-invite-dialog";
import { requireAdminRole } from "../../guards.server";
import {
  MAX_BULK_STUDENTS,
  parseBulkStudents,
  parseStudentClipboard,
} from "../../lib/student-bulk";
import {
  hasStudentInput,
  readStudentBulkDraft,
} from "../../lib/student-bulk-draft";
import { getDefaultStudentClassDates } from "../../lib/student-class-dates";

type EditableRow = EditableStudentRow;
const makeEmptyRow = (id: string, defaultType: string): EditableRow => ({
  id,
  name: "",
  phone: "",
  region: "",
  type: defaultType,
});
const hasInput = hasStudentInput;

export async function loader({ request }: Route.LoaderArgs) {
  const [client] = makeServerClient(request);
  const { profileId, organizationId } = await requireAdminRole(client);
  const studentTypes = await getStudentTypes(client, organizationId);
  return {
    ...getDefaultStudentClassDates(),
    studentTypes,
    draftKey: `lestly:student-bulk:${profileId}:${organizationId}:v1`,
  };
}

export default function StudentBulkCreateScreen({
  loaderData,
}: Route.ComponentProps) {
  const showNotice = useAdminNotice();
  const studentTypes = loaderData.studentTypes;
  const defaultType = getDefaultStudentType(studentTypes);
  const studentTypeLabels = studentTypeLabelMap(studentTypes);
  const activeTypes = studentTypes.filter((type) => type.is_active);
  const emptyRow = (id: string) => makeEmptyRow(id, defaultType);
  const fetcher = useFetcher<BulkStudentActionData>();
  const busy = fetcher.state !== "idle";
  const nextId = useRef(3);
  const [rows, setRows] = useState<EditableRow[]>(
    [0, 1, 2].map((id) => emptyRow(String(id))),
  );
  const [clipboard, setClipboard] = useState("");
  const [registrationMode, setRegistrationMode] = useState("course_period");
  const [message, setMessage] = useState("");
  // Row-level failures are already labelled in the 상태 column (design); announce them only.
  const [rowNotice, setRowNotice] = useState("");
  const pending = rows.filter((row) => !row.saved && hasInput(row));
  const savedCount = rows.filter((row) => row.saved).length;
  const [loadedDraftKey, setLoadedDraftKey] = useState<string | null>(null);
  const draftReady = loadedDraftKey === loaderData.draftKey;
  const handledResult = useRef<BulkStudentActionData | undefined>(undefined);
  const [draftNotice, setDraftNotice] = useState("");
  const [inviteStudent, setInviteStudent] = useState<{
    id: string;
    name: string;
  } | null>(null);

  useEffect(() => {
    try {
      const draft = readStudentBulkDraft(
        sessionStorage.getItem(loaderData.draftKey),
      );
      if (draft) {
        setRows(draft.rows);
        setClipboard(draft.clipboard);
        nextId.current = Math.max(
          3,
          ...draft.rows
            .map((row) => Number(row.id) + 1)
            .filter(Number.isFinite),
        );
        setDraftNotice("이 탭에 임시 저장된 명단을 복원했어요.");
      } else {
        setRows([0, 1, 2].map((id) => emptyRow(String(id))));
        setClipboard("");
        nextId.current = 3;
      }
    } catch {
      setDraftNotice(
        "임시 저장을 쓸 수 없어요. 화면을 닫기 전에 등록해 주세요.",
      );
    }
    setLoadedDraftKey(loaderData.draftKey);
  }, [loaderData.draftKey]);

  useEffect(() => {
    if (!draftReady) return;
    try {
      if (clipboard.trim() || rows.some((row) => row.saved || hasInput(row))) {
        sessionStorage.setItem(
          loaderData.draftKey,
          JSON.stringify({ updatedAt: Date.now(), rows, clipboard }),
        );
      } else sessionStorage.removeItem(loaderData.draftKey);
    } catch {
      setDraftNotice(
        "임시 저장을 쓸 수 없어요. 화면을 닫기 전에 등록해 주세요.",
      );
    }
  }, [rows, clipboard, draftReady, loaderData.draftKey]);

  useEffect(() => {
    if (
      fetcher.state !== "idle" ||
      !fetcher.data ||
      fetcher.data === handledResult.current
    )
      return;
    handledResult.current = fetcher.data;
    const result = fetcher.data;
    setRows((current) =>
      current.map((row) => {
        const status = result.results?.find((item) => item.id === row.id);
        return status
          ? {
              ...row,
              saved: status.success,
              profileId: status.profileId,
              error: status.error,
            }
          : row;
      }),
    );
    const failed = result.results?.filter((row) => !row.success) ?? [];
    if (!result.error && !failed.length && result.results?.length) {
      showNotice(`수강생 ${result.results.length}명을 등록했어요`);
    }
    const partial =
      failed.length > 0
        ? "일부 수강생을 등록하지 못했어요. 오류를 확인한 뒤 다시 등록해 주세요. 완료된 행은 다시 등록되지 않아요."
        : "";
    const labelled = failed.length > 0 && failed.every((row) => row.error);
    setMessage(result.error ?? (labelled ? "" : partial));
    setRowNotice(!result.error && labelled ? partial : "");
  }, [fetcher.data, fetcher.state]);

  const updateRow = (
    id: string,
    field: keyof BulkStudentRow,
    value: string,
  ) => {
    setRows((current) =>
      current.map((row) =>
        row.id === id ? { ...row, [field]: value, error: undefined } : row,
      ),
    );
  };

  const pasteRows = () => {
    try {
      const pasted = parseStudentClipboard(clipboard, studentTypes);
      if (!pasted.length) {
        setMessage("붙여넣을 명단을 입력해 주세요.");
        return;
      }
      const existing = rows.filter((row) => row.saved || hasInput(row));
      if (existing.length + pasted.length > MAX_BULK_STUDENTS) {
        setMessage(`한 번에 ${MAX_BULK_STUDENTS}명까지 입력할 수 있어요.`);
        return;
      }
      setRows([
        ...existing,
        ...pasted.map((row) => ({ ...row, id: String(nextId.current++) })),
      ]);
      setClipboard("");
      setMessage("");
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "붙여넣은 명단을 확인해 주세요.",
      );
    }
  };

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const parsed = parseBulkStudents(pending, studentTypes);
    if (!parsed.success) {
      setMessage(
        parsed.error.issues.find((issue) => !issue.path.length)?.message ??
          "입력 오류를 수정한 후 다시 등록해 주세요.",
      );
      setRows((current) =>
        current.map((row) => ({
          ...row,
          error:
            parsed.error.issues
              .filter((issue) => pending[Number(issue.path[0])]?.id === row.id)
              .map((issue) => issue.message)
              .join(" ") || undefined,
        })),
      );
      return;
    }
    setRowNotice("");
    setMessage("");
    setRows((current) => current.map((row) => ({ ...row, error: undefined })));
    void fetcher.submit(
      {
        students: JSON.stringify(parsed.data),
        registration_mode: registrationMode,
        class_start_date: String(
          new FormData(event.currentTarget).get("class_start_date") ?? "",
        ),
        class_end_date: String(
          new FormData(event.currentTarget).get("class_end_date") ?? "",
        ),
      },
      { method: "post", action: "/api/admin/students/bulk-create" },
    );
  };

  const resetRows = () => {
    setRows(
      Array.from({ length: 3 }, () => emptyRow(String(nextId.current++))),
    );
    setClipboard("");
    setMessage("");
    setDraftNotice("");
    setRowNotice("");
  };

  const errorField = (error?: string) =>
    !error
      ? null
      : /전화|번호/.test(error)
        ? "phone"
        : /이름/.test(error)
          ? "name"
          : /유형/.test(error)
            ? "type"
            : "all";

  return (
    <div className="six-ui pg six-stu stu-bulk">
      <form id="student-bulk-form" onSubmit={submit} className="contents">
        <fieldset disabled={busy || !draftReady} className="contents">
          <div className="pg-head">
            <div>
              <h1>수강생 일괄 등록</h1>
            </div>
            <div className="actions">
              <Link className="btn" to="/admin/students">
                수강생 목록
              </Link>
              <button
                type="submit"
                className={
                  "btn primary" + (busy || !pending.length ? " dis" : "")
                }
                disabled={busy || !pending.length}
              >
                {busy ? "등록 중…" : `${pending.length}명 일괄 등록`}
              </button>
            </div>
          </div>

          {draftNotice && (
            <p role="status" className="hint">
              <InfoIcon aria-hidden="true" />
              {draftNotice}
            </p>
          )}
          {savedCount > 0 && (
            <div className="rec-info" role="status">
              <CheckIcon className="ic sm" aria-hidden="true" />
              <span>
                <b>{savedCount}명 등록 완료</b> · 등록 완료 행에서 상세 정보를
                보거나 초대 링크를 바로 만들 수 있어요.
              </span>
            </div>
          )}
          <p role="status" className="sr-only">
            {rowNotice}
          </p>
          {message && (
            <div className="badbox" role="alert">
              <CircleAlertIcon aria-hidden="true" />
              <span>
                <b>명단을 확인해 주세요.</b> {message}
              </span>
            </div>
          )}

          <section className="card2">
            <div className="hd">
              <h3>공통 수강 기간</h3>
            </div>
            <label className="field">
              등록 방식
              <select
                className="input full"
                value={registrationMode}
                onChange={(e) => setRegistrationMode(e.target.value)}
              >
                <option value="course_period">기간제</option>
                <option value="lesson_pass">수강권</option>
              </select>
            </label>
            {registrationMode === "lesson_pass" ? (
              <p className="help">
                기간 없이 등록해요. 등록 후 수강권 관리에서 여러 명에게 함께
                발급할 수 있어요. 수강권은 자동 발급되지 않아요.
              </p>
            ) : (
              <StudentCourseDates
                creating
                variant="bulk"
                startDate={loaderData.classStartDate}
              />
            )}
          </section>

          <section className="card2">
            <div className="hd">
              <h3>엑셀 명단 붙여넣기</h3>
              <span className="hint" id="student-clipboard-help">
                이름 · 전화번호 · 지역 · 유형 순서
              </span>
            </div>
            <div className="row-between stu-paste">
              <Textarea
                id="student-clipboard"
                aria-label="복사한 명단"
                aria-describedby="student-clipboard-help"
                value={clipboard}
                onChange={(event) => setClipboard(event.target.value)}
                rows={1}
                placeholder="여기에 붙여넣기"
                title={`지역은 비워둘 수 있고, 유형을 생략하면 ${studentTypeLabels[defaultType] ?? "기본"} 유형으로 등록돼요.`}
              />
              <button type="button" className="btn" onClick={pasteRows}>
                명단에 추가
              </button>
            </div>
          </section>

          <div
            className={
              "tbl stu-bulk-tbl" + (savedCount > 0 ? " has-saved" : "")
            }
            role="table"
            aria-label="등록할 명단"
          >
            <div className="tr th" role="row">
              <span role="columnheader">#</span>
              <span role="columnheader">이름 *</span>
              <span role="columnheader">전화번호 *</span>
              <span role="columnheader">지역</span>
              <span role="columnheader">유형 *</span>
              <span role="columnheader">상태</span>
            </div>
            {rows.map((row, index) => {
              const bad = errorField(row.error);
              return (
                <div className="tr" role="row" key={row.id}>
                  <span role="cell" className="tnum mut">
                    {index + 1}
                  </span>
                  {(["name", "phone", "region"] as const).map((field) => (
                    <span role="cell" key={field}>
                      <Input
                        aria-label={`${index + 1}번 ${field === "name" ? "이름" : field === "phone" ? "전화번호" : "지역"}`}
                        type={field === "phone" ? "tel" : "text"}
                        className={field === "phone" ? "tnum" : undefined}
                        placeholder={
                          field === "name"
                            ? "이름"
                            : field === "phone"
                              ? "전화번호"
                              : "지역"
                        }
                        value={row[field]}
                        onChange={(event) =>
                          updateRow(row.id, field, event.target.value)
                        }
                        disabled={row.saved}
                        aria-invalid={bad === field || bad === "all"}
                        aria-describedby={
                          row.error ? `row-error-${row.id}` : undefined
                        }
                      />
                    </span>
                  ))}
                  <span role="cell">
                    <select
                      aria-label={`${index + 1}번 유형`}
                      value={row.type}
                      onChange={(event) =>
                        updateRow(row.id, "type", event.target.value)
                      }
                      disabled={row.saved}
                      className="stu-select"
                      aria-invalid={bad === "type" || bad === "all"}
                    >
                      {!activeTypes.some((type) => type.code === row.type) && (
                        <option value={row.type}>
                          {studentTypeLabels[row.type] || row.type}{" "}
                          {row.saved ? " (사용 중지)" : " (선택 변경 필요)"}
                        </option>
                      )}
                      {activeTypes.map(({ code, label }) => (
                        <option key={code} value={code}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </span>
                  <span role="cell" className="stu-row-status">
                    {row.saved ? (
                      <span className="stu-saved">
                        <span className="st ok">등록 완료</span>
                        {row.profileId && (
                          <span className="stu-saved-links">
                            <Link
                              className="stu-saved-detail"
                              aria-label={`${row.name} 상세`}
                              to={`/admin/students/${row.profileId}`}
                            >
                              상세
                            </Link>
                            <button
                              type="button"
                              className="btn sm"
                              aria-label={`${row.name} 초대 링크`}
                              onClick={() =>
                                setInviteStudent({
                                  id: row.profileId!,
                                  name: row.name,
                                })
                              }
                            >
                              초대 링크
                            </button>
                          </span>
                        )}
                      </span>
                    ) : row.error ? (
                      <span
                        id={`row-error-${row.id}`}
                        className="st bad"
                        role="alert"
                      >
                        {row.error}
                      </span>
                    ) : (
                      <span className="st off" title={row.description}>
                        {hasInput(row) ? "등록 대기" : "빈 행"}
                      </span>
                    )}
                    {!row.saved && (
                      <button
                        type="button"
                        className="stu-row-del"
                        aria-label={`${index + 1}번 행 삭제`}
                        onClick={() =>
                          setRows((current) =>
                            current.filter((item) => item.id !== row.id),
                          )
                        }
                      >
                        <XIcon className="ic sm" aria-hidden="true" />
                      </button>
                    )}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="row-between">
            <div className="fbar">
              <button
                type="button"
                className="btn sm"
                disabled={rows.length >= MAX_BULK_STUDENTS}
                onClick={() =>
                  setRows((current) => [
                    ...current,
                    emptyRow(String(nextId.current++)),
                  ])
                }
              >
                <PlusIcon className="ic sm" aria-hidden="true" />행 추가
              </button>
              <button type="button" className="btn sm" onClick={resetRows}>
                명단 초기화
              </button>
            </div>
            <span className="hint">최대 {MAX_BULK_STUDENTS}명</span>
          </div>
        </fieldset>
      </form>
      {inviteStudent && (
        <StudentInviteDialog
          key={inviteStudent.id}
          student={inviteStudent}
          onClose={() => setInviteStudent(null)}
        />
      )}
    </div>
  );
}
