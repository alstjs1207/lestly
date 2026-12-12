import { PlusIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useFetcher } from "react-router";

import {
  MAX_STUDENT_TYPES,
  parseStudentTypePolicy,
} from "~/features/organizations/student-type-policy";
import type { StudentTypeOption } from "~/features/organizations/student-types";

import { useAdminNotice } from "./schedule-toast";
import { SettingsCardHead, SettingsFeedback } from "./settings-section";

export function StudentTypeSettings({ types }: { types: StudentTypeOption[] }) {
  const showNotice = useAdminNotice();
  const [rows, setRows] = useState(types);
  const [expected, setExpected] = useState(types);
  const [localError, setLocalError] = useState("");
  const [notice, setNotice] = useState("");
  const fetcher = useFetcher<{ success: boolean; error: string | null }>();
  const reload = useFetcher<{
    studentTypes?: StudentTypeOption[];
    error?: string;
  }>();
  const handled = useRef(fetcher.data);
  const dismissedError = useRef(fetcher.data);
  const handledReload = useRef(reload.data);
  useEffect(() => {
    if (
      fetcher.state === "idle" &&
      fetcher.data?.success &&
      handled.current !== fetcher.data
    ) {
      handled.current = fetcher.data;
      showNotice("수강생 유형 설정을 저장했어요");
      setRows(types);
      setExpected(types);
    }
    if (
      reload.state === "idle" &&
      reload.data !== handledReload.current &&
      reload.data?.studentTypes
    ) {
      handledReload.current = reload.data;
      dismissedError.current = fetcher.data;
      setLocalError("");
      setRows(reload.data.studentTypes);
      setExpected(reload.data.studentTypes);
    }
  }, [types, fetcher.data, fetcher.state, reload.data, reload.state, showNotice]);
  const busy = fetcher.state !== "idle" || reload.state !== "idle";
  const serverError =
    dismissedError.current === fetcher.data ? null : fetcher.data?.error;
  const ordered = rows.map((type, sort_order) => ({ ...type, sort_order }));
  const dirty = JSON.stringify(ordered) !== JSON.stringify(expected);
  const change = (code: string, values: Partial<StudentTypeOption>) => {
    setRows((current) =>
      current.map((type) =>
        type.code === code ? { ...type, ...values } : type,
      ),
    );
    setLocalError("");
    setNotice("");
  };
  const move = (index: number, offset: number) => {
    setRows((current) => {
      const next = [...current];
      [next[index], next[index + offset]] = [next[index + offset], next[index]];
      return next;
    });
  };
  const name = (type: StudentTypeOption, index: number) =>
    type.label || `${index + 1}번 유형`;
  return (
    <section
      id="student-types"
      aria-labelledby="student-types-title"
      className="card2 set-card"
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (busy) return;
          if (!dirty) {
            setNotice("바뀐 내용이 없어요.");
            return;
          }
          setNotice("");
          const parsed = parseStudentTypePolicy({ types: ordered, expected });
          if (!parsed.success) {
            setLocalError(parsed.error.issues[0].message);
            return;
          }
          setLocalError("");
          void fetcher.submit(parsed.data, {
            method: "post",
            action: "/api/admin/student-types",
            encType: "application/json",
          });
        }}
      >
        <SettingsCardHead
          id="student-types"
          title="수강생 유형"
          scope="삭제 대신 사용 중지"
          saveLabel="유형 설정 저장"
          busy={busy}
        />
        <fieldset disabled={busy} className="set-body">
          <legend className="sr-only">수강생 유형 목록</legend>
          <div className="tbl set-types" role="table" aria-label="수강생 유형">
            <div className="tr th" role="row">
              <span role="columnheader">유형 이름</span>
              <span role="columnheader">사용</span>
              <span role="columnheader">기본값</span>
              <span role="columnheader">순서</span>
            </div>
            {rows.map((type, index) => (
              <div
                key={type.code}
                role="row"
                className={"tr" + (type.is_active ? "" : " dim")}
              >
                <span role="cell" className="set-type-name">
                  <label
                    htmlFor={`type-label-${type.code}`}
                    className="sr-only"
                  >
                    {index + 1}번 유형 이름
                  </label>
                  <span className="input full val">
                    <input
                      className={
                        type.is_active ? undefined : "set-type-input-off"
                      }
                      id={`type-label-${type.code}`}
                      value={type.label}
                      required
                      maxLength={80}
                      placeholder="유형 이름"
                      onChange={(event) =>
                        change(type.code, { label: event.target.value })
                      }
                    />
                    {!type.is_active && (
                      <span className="set-type-off">(사용 중지)</span>
                    )}
                  </span>
                </span>
                <span role="cell">
                  <button
                    type="button"
                    role="switch"
                    className="toggle"
                    aria-checked={type.is_active}
                    aria-label={`${name(type, index)} 사용`}
                    title={
                      type.is_default
                        ? "기본 유형은 사용 중지할 수 없어요"
                        : undefined
                    }
                    disabled={type.is_default}
                    onClick={() =>
                      change(type.code, { is_active: !type.is_active })
                    }
                  />
                </span>
                <span role="cell" className="set-type-default">
                  <button
                    type="button"
                    aria-pressed={type.is_default}
                    aria-label={`${name(type, index)} 기본값`}
                    disabled={!type.is_active}
                    onClick={() =>
                      setRows((current) =>
                        current.map((row) => ({
                          ...row,
                          is_default: row.code === type.code,
                        })),
                      )
                    }
                  >
                    {type.is_default ? (
                      <span className="st ok">기본</span>
                    ) : (
                      <span className="mut">–</span>
                    )}
                  </button>
                </span>
                <span role="cell" className="set-type-order">
                  <button
                    type="button"
                    aria-label={`${name(type, index)} 위로 이동`}
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    aria-label={`${name(type, index)} 아래로 이동`}
                    disabled={index === rows.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    ↓
                  </button>
                  {!expected.some((saved) => saved.code === type.code) && (
                    <button
                      type="button"
                      aria-label={`${name(type, index)} 추가 취소`}
                      disabled={type.is_default}
                      onClick={() =>
                        setRows((current) =>
                          current.filter((row) => row.code !== type.code),
                        )
                      }
                    >
                      <XIcon aria-hidden="true" />
                    </button>
                  )}
                </span>
              </div>
            ))}
          </div>
          <div className="fbar set-types-tools">
            <button
              type="button"
              className="btn sm set-type-add"
              disabled={rows.length >= MAX_STUDENT_TYPES}
              onClick={() =>
                setRows((current) => [
                  ...current,
                  {
                    code: `TYPE_${crypto.randomUUID()}`,
                    label: "",
                    is_active: true,
                    is_default: false,
                    sort_order: current.length,
                  },
                ])
              }
            >
              <PlusIcon aria-hidden="true" />
              유형 추가
            </button>
            <button
              type="button"
              className={"btn sm set-type-reload" + (serverError ? " err" : "")}
              disabled={busy}
              onClick={() => {
                if (
                  !dirty ||
                  window.confirm("입력한 변경을 버리고 최신 목록을 불러올까요?")
                ) {
                  void reload.load("/api/admin/student-types");
                }
              }}
            >
              최신 목록 불러오기
            </button>
          </div>
          {rows.length >= MAX_STUDENT_TYPES && (
            <p className="help">
              유형은 최대 {MAX_STUDENT_TYPES}개까지 관리할 수 있어요.
            </p>
          )}
        </fieldset>
        {!dirty && notice && <p role="status" className="help">{notice}</p>}
        <SettingsFeedback
          error={localError || reload.data?.error || serverError}
        />
      </form>
    </section>
  );
}
