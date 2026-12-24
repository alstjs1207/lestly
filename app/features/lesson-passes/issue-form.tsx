import type {
  AdminLessonPassSummary,
  LessonPassTemplate,
  PassPerson,
  PassProgram,
} from "./types";

import { useId, useState } from "react";
import { Link, useNavigate, useRevalidator } from "react-router";

import { useAdminNotice } from "~/features/admin/components/schedule-toast";

import { addPassMonths, passState } from "./presentation";
import { usePassCommand } from "./use-pass-command";

export function PassName({
  programs,
  programId,
  setProgramId,
  name,
  setName,
  custom,
  setCustom,
}: {
  programs: PassProgram[];
  programId: string;
  setProgramId: (id: string) => void;
  name: string;
  setName: (name: string) => void;
  custom: boolean;
  setCustom: (custom: boolean) => void;
}) {
  const nameId = useId();
  return (
    <>
      <label className="lp-field">
        클래스 <span className="lp-required">*</span>
        <select
          required
          value={programId}
          onChange={(e) => setProgramId(e.target.value)}
        >
          <option value="">클래스를 선택해 주세요</option>
          {programs
            .filter(
              (p) =>
                p.status === "ACTIVE" || String(p.program_id) === programId,
            )
            .map((p) => (
              <option key={p.program_id} value={p.program_id}>
                {p.title}
                {p.status !== "ACTIVE" ? " (비활성)" : ""}
              </option>
            ))}
        </select>
        <small>이 클래스를 예약할 때만 쓸 수 있어요</small>
      </label>
      <div className="lp-field">
        <div className="lp-between">
          <label htmlFor={nameId}>이름</label>
          <button
            type="button"
            className="lp-link"
            onClick={() => setCustom(!custom)}
          >
            {custom ? "자동 이름으로" : "이름 바꾸기"}
          </button>
        </div>
        {custom ? (
          <input
            id={nameId}
            required
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="수강권 이름"
          />
        ) : (
          <b>{name || "클래스를 고르면 자동으로 정해져요"}</b>
        )}
        <small>수강생에게도 보여요. 횟수는 빼고 적어 주세요</small>
      </div>
    </>
  );
}

export default function IssueForm({
  organizationId,
  templates,
  people,
  programs,
  passes,
  today,
  preselect,
}: {
  organizationId: string;
  templates: LessonPassTemplate[];
  people: PassPerson[];
  programs: PassProgram[];
  passes: AdminLessonPassSummary[];
  today: string;
  preselect?: string | null;
}) {
  const navigate = useNavigate(),
    revalidator = useRevalidator(),
    notice = useAdminNotice();
  const cmd = usePassCommand(organizationId);
  const [templateId, setTemplateId] = useState("");
  const [programId, setProgramId] = useState("");
  const [custom, setCustom] = useState(false),
    [customName, setCustomName] = useState("");
  const [credits, setCredits] = useState(8);
  const [start, setStart] = useState(today),
    [end, setEnd] = useState("");
  const [reason, setReason] = useState("신규 결제"),
    [note, setNote] = useState("");
  const [selected, setSelected] = useState<string[]>(
    preselect ? [preselect] : [],
  );
  const [query, setQuery] = useState(""),
    [noPass, setNoPass] = useState(false),
    [expanded, setExpanded] = useState(false);
  const [peopleOpen, setPeopleOpen] = useState(!preselect);
  const template = templates.find(
    (t) => t.template_id === templateId && !t.archived,
  );
  const name =
    template?.name ??
    (custom
      ? customName
      : programs.find((p) => p.program_id === Number(programId))?.title
        ? `${programs.find((p) => p.program_id === Number(programId))!.title} 수강권`
        : "");
  const count = template?.credits ?? credits;
  const targetProgram = template?.program_ids[0] ?? Number(programId);
  const students = people.filter(
    (p) => p.role === "STUDENT" && p.state === "NORMAL",
  );
  const memberPasses = (id: string) =>
    passes.filter(
      (p) =>
        p.student_id === id &&
        p.program_ids.includes(targetProgram) &&
        !p.cancelled_at,
    );
  const remaining = (id: string) =>
    memberPasses(id)
      .filter(
        (p) =>
          p.starts_on <= start &&
          p.expires_on >= start &&
          p.expires_on >= today,
      )
      .reduce((n, p) => n + p.remaining, 0);
  const noUsablePass = (id: string) =>
    !memberPasses(id).some(
      (p) => p.expires_on >= today && (p.remaining > 0 || p.reserved > 0),
    );
  const visible = students
    .filter((p) =>
      query.trim()
        ? p.name.includes(query.trim()) ||
          (p.phone ?? "")
            .replace(/\D/g, "")
            .includes(query.replace(/\D/g, "") || "___")
        : !noPass || noUsablePass(p.id),
    )
    .sort(
      (a, b) =>
        Number(!noUsablePass(a.id)) - Number(!noUsablePass(b.id)) ||
        a.name.localeCompare(b.name, "ko"),
    );
  const chosen = selected
    .map((id) => students.find((p) => p.id === id))
    .filter((p): p is PassPerson => !!p)
    .sort((a, b) => remaining(b.id) - remaining(a.id));
  function chooseTemplate(id: string) {
    setTemplateId(id);
    const t = templates.find((t) => t.template_id === id);
    if (t) setEnd(addPassMonths(start, t.valid_months));
  }
  async function issue(e: React.FormEvent) {
    e.preventDefault();
    if (
      chosen.length !== selected.length ||
      chosen.length === 0 ||
      (templateId && !template)
    ) {
      cmd.setError("받는 사람과 양식을 다시 확인해 주세요");
      return;
    }
    try {
      const result = await cmd.send({
        operation: "issue",
        values: {
          student_ids: selected,
          ...(template
            ? { template_id: template.template_id }
            : { name, credits: count, program_ids: [targetProgram] }),
          starts_on: start,
          expires_on: end,
          reason: reason.trim(),
          internal_note: note,
        },
      });
      if (result) {
        notice(`${selected.length}명에게 수강권을 발급했어요`);
        setSelected([]);
        navigate("/admin/lesson-passes");
        await revalidator.revalidate();
      }
    } catch {
      /* Keep the draft and retry key. */
    }
  }
  return (
    <form onSubmit={issue} className="lp-issue">
      <fieldset disabled={cmd.busy} className="lp-issue-main">
        <section className="lp-card">
          <div className="lp-between">
            <h2>
              수강권 <span className="lp-required">*</span>
            </h2>
            <Link to="/admin/lesson-passes/templates" className="lp-link">
              양식 관리 ›
            </Link>
          </div>
          <div className="lp-options">
            {templates
              .filter((t) => !t.archived && t.program_ids.length === 1)
              .map((t) => (
                <button
                  type="button"
                  className={templateId === t.template_id ? "on" : ""}
                  aria-pressed={templateId === t.template_id}
                  key={t.template_id}
                  onClick={() => chooseTemplate(t.template_id)}
                >
                  <b>{t.name}</b>
                  <small>
                    {t.credits}회 · {t.valid_months}개월
                  </small>
                </button>
              ))}
            <button
              type="button"
              className={!templateId ? "on" : ""}
              aria-pressed={!templateId}
              onClick={() => chooseTemplate("")}
            >
              <b>직접 입력</b>
              <small>클래스·횟수·기간</small>
            </button>
          </div>
          {!templateId && (
            <>
              <PassName
                programs={programs}
                programId={programId}
                setProgramId={setProgramId}
                name={name}
                setName={setCustomName}
                custom={custom}
                setCustom={(value) => {
                  if (value) setCustomName(name);
                  setCustom(value);
                }}
              />
              <label className="lp-field">
                횟수
                <input
                  type="number"
                  min={1}
                  max={999}
                  required
                  value={credits}
                  onChange={(e) => setCredits(Number(e.target.value))}
                />
              </label>
            </>
          )}
          <div className="lp-fields">
            <label className="lp-field">
              시작일{" "}
              <input
                type="date"
                required
                value={start}
                onChange={(e) => {
                  setStart(e.target.value);
                  if (template)
                    setEnd(
                      addPassMonths(e.target.value, template.valid_months),
                    );
                }}
              />
            </label>
            <label className="lp-field">
              종료일{" "}
              <input
                type="date"
                min={start > today ? start : today}
                required
                value={end}
                onChange={(e) => setEnd(e.target.value)}
              />
              {template && (
                <small>
                  {template.valid_months}개월로 계산 · 바꿀 수 있어요
                </small>
              )}
            </label>
          </div>
          <div className="lp-field">
            <label htmlFor="issue-reason">
              발급 사유 <span className="lp-required">*</span>
            </label>
            <div className="lp-chips">
              {["신규 결제", "잔여 이관", "무료 제공", "직접 입력"].map((r) => (
                <button
                  type="button"
                  key={r}
                  aria-pressed={
                    reason === r ||
                    (r === "직접 입력" &&
                      !["신규 결제", "잔여 이관", "무료 제공"].includes(reason))
                  }
                  onClick={() => setReason(r === "직접 입력" ? "" : r)}
                >
                  {r}
                </button>
              ))}
            </div>
            <input
              id="issue-reason"
              required
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="사유를 적어 주세요"
            />
          </div>
          <label className="lp-field">
            운영 메모 <small>선택 · 관리자만 볼 수 있어요</small>
            <textarea
              maxLength={2000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <div className="lp-preview">
            <div>
              <small>수강생에게 보이는 내용</small>
              <b>{name || "수강권"}</b>
              <small>
                {end || "종료일을 정해 주세요"}
                {end && "까지"}
              </small>
            </div>
            <b>{count}회 가능</b>
          </div>
        </section>
        {chosen.length > 0 && (
          <section className="lp-card">
            <h2>발급하면 이렇게 돼요</h2>
            <div className="lp-before">
              <div>
                <span>받는 사람</span>
                <span>지금</span>
                <span>발급 후</span>
              </div>
              {(expanded ? chosen : chosen.slice(0, 3)).map((p) => (
                <div className={remaining(p.id) > 0 ? "warn" : ""} key={p.id}>
                  <b>{p.name}</b>
                  <span>{remaining(p.id)}회</span>
                  <b>{remaining(p.id) + count}회</b>
                  {remaining(p.id) > 0 && (
                    <small>
                      같은 클래스 수강권이 {remaining(p.id)}회 남아 있어요
                    </small>
                  )}
                </div>
              ))}
            </div>
            {chosen.length > 3 && (
              <button
                type="button"
                className="lp-link"
                onClick={() => setExpanded(!expanded)}
              >
                {expanded ? "접기" : `외 ${chosen.length - 3}명 보기`}
              </button>
            )}
          </section>
        )}
      </fieldset>
      <div className="lp-issue-side">
        <section className="lp-card lp-people">
          <div className="lp-between">
            <h2>
              받는 사람 <span className="lp-required">*</span>
            </h2>
            {preselect && (
              <button
                type="button"
                className="lp-link"
                onClick={() => setPeopleOpen(!peopleOpen)}
              >
                {peopleOpen ? "접기" : "변경"}
              </button>
            )}
          </div>
          {peopleOpen && (
            <>
              <input
                aria-label="받는 사람 검색"
                placeholder="이름 또는 전화번호"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <div className="lp-chips">
                <button
                  type="button"
                  aria-pressed={!noPass}
                  onClick={() => setNoPass(false)}
                >
                  전체 {students.length}
                </button>
                <button
                  type="button"
                  aria-pressed={noPass}
                  onClick={() => setNoPass(true)}
                >
                  수강권 없음{" "}
                  {students.filter((p) => noUsablePass(p.id)).length}
                </button>
              </div>
              <div className="lp-person-list">
                {visible.map((p) => (
                  <label
                    className={selected.includes(p.id) ? "on" : ""}
                    key={p.id}
                  >
                    <input
                      type="checkbox"
                      checked={selected.includes(p.id)}
                      disabled={cmd.busy}
                      onChange={(e) => {
                        if (e.target.checked && selected.length >= 50) {
                          cmd.setError("한 번에 50명까지 발급할 수 있어요");
                          return;
                        }
                        cmd.setError("");
                        setSelected(
                          e.target.checked
                            ? [...selected, p.id]
                            : selected.filter((id) => id !== p.id),
                        );
                      }}
                    />
                    <b>{p.name}</b>
                    <small>
                      {remaining(p.id) > 0
                        ? `${remaining(p.id)}회 남음`
                        : memberPasses(p.id)[0]
                          ? passState(memberPasses(p.id)[0], today).label
                          : "수강권 없음"}
                    </small>
                  </label>
                ))}
                {visible.length === 0 && (
                  <p className="lp-muted">검색 결과가 없어요</p>
                )}
              </div>
            </>
          )}
          <div className="lp-selected">
            <b>{selected.length}명 선택</b>
            <span>{chosen.map((p) => p.name).join(", ")}</span>
            <button
              type="button"
              disabled={cmd.busy}
              onClick={() => setSelected([])}
            >
              선택 해제
            </button>
          </div>
        </section>
        <p className="lp-muted">
          결제·입금은 확인하지 않아요. 한 명이라도 발급할 수 없으면 아무에게도
          발급하지 않아요.
        </p>
        {cmd.error && (
          <p role="alert" className="lp-alert">
            {cmd.error}
          </p>
        )}
        <div className="lp-submit">
          <span>
            {selected.length}명 × {count}회 = {selected.length * count}회
          </span>
          <button
            className="btn primary"
            disabled={
              cmd.busy ||
              selected.length === 0 ||
              !name ||
              !end ||
              (!!templateId && !template) ||
              (!template && !programId)
            }
          >
            {cmd.busy ? "발급 중…" : `${selected.length}명에게 발급`}
          </button>
        </div>
      </div>
    </form>
  );
}
