import type { LessonPassTemplate, PassProgram } from "./types";

import { useState } from "react";
import { Link, useRevalidator } from "react-router";

import { useAdminNotice } from "~/features/admin/components/schedule-toast";

import { PassName } from "./issue-form";
import { PassRequestError, usePassCommand } from "./use-pass-command";

export default function TemplateForm({
  organizationId,
  programs,
  template,
  onClose,
}: {
  organizationId: string;
  programs: PassProgram[];
  template?: LessonPassTemplate;
  onClose: () => void;
}) {
  const [programId, setProgramId] = useState(
    template?.program_ids[0]?.toString() ?? "",
  );
  const autoName = programs.find(
    (p) => p.program_id === Number(programId),
  )?.title;
  const [custom, setCustom] = useState(
    !!template && template.name !== `${autoName} 수강권`,
  );
  const [customName, setCustomName] = useState(template?.name ?? "");
  const [credits, setCredits] = useState(template?.credits.toString() ?? "");
  const [months, setMonths] = useState(template?.valid_months.toString() ?? "");
  const [stale, setStale] = useState(false);
  const cmd = usePassCommand(organizationId),
    revalidator = useRevalidator(),
    notice = useAdminNotice();
  const name = custom ? customName : autoName ? `${autoName} 수강권` : "";
  async function save(archived = template?.archived ?? false) {
    try {
      const result = await cmd.send(
        {
          operation: "template",
          ...(template
            ? { template_id: template.template_id, version: template.version }
            : {}),
          values: {
            name,
            credits: Number(credits),
            valid_months: Number(months),
            program_ids: [Number(programId)],
            archived,
          },
        },
        false,
      );
      if (result) {
        notice(archived ? "양식을 보관했어요" : "양식을 저장했어요");
        await revalidator.revalidate();
        onClose();
      }
    } catch (e) {
      if (e instanceof PassRequestError && e.status === 409) {
        setStale(true);
        await revalidator.revalidate();
      }
    }
  }
  return (
    <form
      className="lp-card lp-template-form"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <fieldset disabled={cmd.busy || stale}>
        <div className="lp-between">
          <h2>{template ? "양식 수정" : "새 양식 만들기"}</h2>
          {template && (
            <button
              type="button"
              className="lp-link"
              onClick={() => void save(!template.archived)}
            >
              {template.archived ? "보관 해제" : "보관"}
            </button>
          )}
        </div>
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
        <div className="lp-fields">
          <label className="lp-field">
            횟수
            <input
              required
              type="number"
              min={1}
              max={999}
              placeholder="1~999회"
              value={credits}
              onChange={(e) => setCredits(e.target.value)}
            />
          </label>
          <label className="lp-field">
            기간
            <input
              required
              type="number"
              min={1}
              max={120}
              placeholder="1~120개월"
              value={months}
              onChange={(e) => setMonths(e.target.value)}
            />
            <small>개월</small>
          </label>
        </div>
        {template && (
          <p className="lp-info">
            이미 발급한 수강권은 바뀌지 않아요. 다음 발급부터 적용돼요.
          </p>
        )}
      </fieldset>
      {cmd.error && (
        <p className="lp-alert" role="alert">
          {cmd.error}
        </p>
      )}
      {stale && (
        <p className="lp-info">
          다른 곳에서 바뀐 양식이에요. 닫고 다시 열어 최신 값을 확인해 주세요.
        </p>
      )}
      <div className="lp-actions">
        <button
          type="button"
          className="btn"
          disabled={cmd.busy}
          onClick={onClose}
        >
          취소
        </button>
        <button
          className="btn primary"
          disabled={
            cmd.busy ||
            stale ||
            !name.trim() ||
            !programId ||
            !credits ||
            !months
          }
        >
          {cmd.busy ? "저장 중…" : template ? "양식 저장" : "양식 만들기"}
        </button>
      </div>
    </form>
  );
}
