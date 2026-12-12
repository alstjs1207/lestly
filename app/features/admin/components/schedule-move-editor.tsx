import { ChevronLeft, ChevronRight, Info } from "lucide-react";
import { type CSSProperties, useEffect, useState } from "react";

import {
  type AdminSession,
  type BoardMember,
  classTone,
  clock,
  sessionKey,
  teacherLabel,
} from "../utils/session-board";
import { MobileNav } from "./mobile-nav";
import { md, mdw, topic, weekdayOf } from "./schedule-move-format";
import type { Scope } from "./session-roster";

type Program = { id: number; title: string; active: boolean };
type Meta = { id: number; capacity: number; teacher: string };

/**
 * Booking move editor (web SC-5 in the roster panel, mobile 월5 screen):
 * pick class → date → time, choose the range, then save (a confirm dialog
 * follows in the calendar screen).
 */
export function MoveEditor({
  variant,
  source,
  member,
  scope,
  onScope,
  sessions,
  programs,
  meta,
  days,
  month,
  today,
  daysOff,
  target,
  onTarget,
  possible,
  series,
  onClose,
  onSave,
  onMonth,
}: {
  variant: "web" | "mobile";
  source: AdminSession;
  member: BoardMember;
  scope: Scope;
  onScope: (scope: Scope) => void;
  sessions: AdminSession[];
  programs: Program[];
  meta: Meta[];
  /** Web: the board week. Mobile: the month grid (Monday-first). */
  days: string[];
  /** Mobile: any day of the shown month. */
  month?: string;
  today: string;
  daysOff: number[];
  target: AdminSession | null;
  onTarget: (s: AdminSession | null) => void;
  possible: (s: AdminSession) => boolean;
  series?: number;
  onClose: () => void;
  onSave: () => void;
  onMonth?: (offset: number) => void;
}) {
  const [program, setProgram] = useState(target?.program ?? source.program);
  const [date, setDate] = useState(target?.date ?? source.date);
  useEffect(() => {
    if (!target) return;
    setProgram(target.program);
    setDate(target.date);
  }, [target]);
  const active = programs
    .filter((p) => p.active || p.id === source.program)
    .sort((a, b) => a.title.localeCompare(b.title, "ko"));
  const info = (id: number) => {
    const m = meta.find((x) => x.id === id);
    const any = sessions.find((s) => s.program === id);
    return {
      capacity: m?.capacity ?? any?.capacity,
      teacher: m?.teacher ?? any?.teacher ?? "",
    };
  };
  const dayOff = (day: string) =>
    daysOff.includes(new Date(day + "T12:00:00Z").getUTCDay());
  const tiles = sessions
    .filter((s) => s.program === program && s.date === date)
    .sort((a, b) => a.start.localeCompare(b.start));
  const title = (id: number) => programs.find((p) => p.id === id)?.title ?? "";
  const when = (s: AdminSession) => mdw(s.date) + " " + clock(s.start);
  const recurring = member.recurring;
  const kind = "매주 " + weekdayOf(source.date) + " 반복";
  const pick = (id: number) => {
    setProgram(id);
    onTarget(null);
  };
  const pickDay = (day: string) => {
    setDate(day);
    onTarget(null);
  };
  const tileLabel = (s: AdminSession) =>
    s.booked +
    "/" +
    s.capacity +
    " · " +
    (sessionKey(s) === sessionKey(source)
      ? "지금 예약"
      : s.remaining
        ? s.remaining + "자리"
        : "마감");
  const noTime = topic(title(program)) + " 이 날 타임이 없어요";

  if (variant === "web")
    return (
      <div className="rp-edit">
        <div className="row-between">
          <div>
            <h3>{member.name} 예약 수정</h3>
            <div className="meta tnum">
              지금 {mdw(source.date)} {clock(source.start)}–{clock(source.end)}{" "}
              {source.title}
            </div>
          </div>
          <button type="button" className="btn sm" onClick={onClose}>
            닫기
          </button>
        </div>
        <div className="stp">클래스</div>
        <div className="clsbtn">
          {active.map((p) => (
            <button
              type="button"
              key={p.id}
              className={p.id === program ? "on" : ""}
              aria-pressed={p.id === program}
              onClick={() => pick(p.id)}
            >
              <span>
                <i className={"dot " + classTone(p.id)} /> {p.title}
              </span>
              {info(p.id).capacity != null && (
                <small>정원 {info(p.id).capacity}</small>
              )}
            </button>
          ))}
        </div>
        <div className="stp">날짜</div>
        <div className="dpills tnum">
          {days.map((day) => {
            const off = day < today || dayOff(day);
            return (
              <button
                type="button"
                key={day}
                className={(off ? "off " : "") + (day === date ? "on" : "")}
                aria-pressed={day === date}
                aria-label={mdw(day)}
                disabled={off}
                onClick={() => pickDay(day)}
              >
                {weekdayOf(day)}
                <b>{Number(day.slice(8))}</b>
              </button>
            );
          })}
        </div>
        <div className="stp">타임</div>
        {tiles.length ? (
          <div className="ttiles tnum">
            {tiles.map((s) => {
              const ok = possible(s);
              const on = !!target && sessionKey(target) === sessionKey(s);
              return (
                <button
                  type="button"
                  key={sessionKey(s)}
                  className={"ttile" + (on ? " on" : "") + (ok ? "" : " dis")}
                  aria-pressed={on}
                  disabled={!ok}
                  onClick={() => onTarget(s)}
                >
                  <b>
                    {clock(s.start)}–{clock(s.end)}
                  </b>
                  <small>{tileLabel(s)}</small>
                </button>
              );
            })}
          </div>
        ) : (
          <p className="hint">{noTime}</p>
        )}
        {recurring && (
          <>
            <div className="stp">
              바꿀 범위<span>{kind} 예약</span>
            </div>
            <div className="actbox scope">
              <div className="opts" role="radiogroup" aria-label="바꿀 범위">
                {(["single", "future"] as const).map((value) => (
                  <label
                    key={value}
                    className={"opt" + (scope === value ? " on" : "")}
                  >
                    <input
                      type="radio"
                      className="sr-only"
                      name="move-scope"
                      checked={scope === value}
                      onChange={() => onScope(value)}
                    />
                    <span className="rd" aria-hidden="true" />
                    <div>
                      <b>{value === "single" ? "이 회차만" : "이후 회차까지"}</b>
                      <small>
                        {value === "single"
                          ? md(source.date) + " 1건"
                          : (series != null
                              ? series + "건"
                              : md(source.date) + "부터") + " · 같은 간격"}
                      </small>
                    </div>
                  </label>
                ))}
              </div>
            </div>
          </>
        )}
        <div className="diffbar tnum">
          <span>
            {when(source)} → {target ? when(target) : "옮길 타임을 골라요"}
          </span>
          <span className="sp" />
          <button
            type="button"
            className="btn primary sm"
            disabled={!target}
            onClick={onSave}
          >
            저장
          </button>
        </div>
      </div>
    );

  /* ---------------- Mobile 월5 ---------------- */
  const anchor = (month ?? source.date).slice(0, 7);
  const teacher = info(program).teacher;
  const programDays = (day: string) =>
    sessions.filter((s) => s.program === program && s.date === day);
  return (
    <div className="m-edit">
      <MobileNav
        title="예약 옮기기"
        backLabel="회차 명단으로 돌아가기"
        onBack={onClose}
        right={member.name}
      />
      <p className="infobox tnum">
        <Info className="ic sm" aria-hidden="true" />
        지금 {mdw(source.date)} {clock(source.start)}–{clock(source.end)}{" "}
        {source.title}
      </p>
      <div>
        <div className="step-lbl">클래스</div>
        <div className="cls-pick">
          {active.map((p) => (
            <button
              type="button"
              key={p.id}
              className={p.id === program ? "on" : ""}
              aria-pressed={p.id === program}
              onClick={() => pick(p.id)}
            >
              <b>
                <i className={"dot " + classTone(p.id)} />
                {p.title}
              </b>
              {info(p.id).capacity != null && (
                <small className="tnum">정원 {info(p.id).capacity}</small>
              )}
            </button>
          ))}
        </div>
        {teacher && (
          <div className="who-pick">
            <span className="lbl">강사</span>
            <span className="who-ro">
              <span className="avatar">{teacher.trim().slice(0, 1)}</span>
              {teacherLabel(teacher)}
            </span>
            <span className="auto">클래스 담당</span>
          </div>
        )}
      </div>
      <div>
        <div className="row-between m-edit-month">
          <div className="step-lbl">날짜</div>
          <div className="fbar">
            <button
              type="button"
              className="ab"
              aria-label="이전 달"
              onClick={() => onMonth?.(-1)}
            >
              <ChevronLeft className="ic sm" />
            </button>
            <b className="tnum">
              {Number(anchor.slice(0, 4))}년 {Number(anchor.slice(5, 7))}월
            </b>
            <button
              type="button"
              className="ab"
              aria-label="다음 달"
              onClick={() => onMonth?.(1)}
            >
              <ChevronRight className="ic sm" />
            </button>
          </div>
        </div>
        <div className="mcal sm tnum">
          <div className="mcal-w">
            {Array.from("월화수목금토일", (w) => (
              <span key={w}>{w}</span>
            ))}
          </div>
          <div className="mcal-g">
            {days.map((day) => {
              const rows = programDays(day);
              const full =
                day >= today &&
                rows.length > 0 &&
                rows.every((s) => s.remaining === 0);
              return (
                <button
                  type="button"
                  key={day}
                  aria-label={mdw(day)}
                  aria-pressed={day === date}
                  disabled={day < today}
                  className={[
                    "mc",
                    day.slice(0, 7) !== anchor && "out",
                    day < today && "past",
                    dayOff(day) && day.slice(0, 7) === anchor && "off",
                    day === today && "today",
                    day === source.date && "from",
                    day === date && day !== source.date && "sel",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  onClick={() => pickDay(day)}
                >
                  <b>{Number(day.slice(8))}</b>
                  {full && <i className="mfull" />}
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <div>
        <div className="step-lbl">타임</div>
        {tiles.length ? (
          <div className="tiles tnum">
            {tiles.map((s) => {
              const ok = possible(s);
              const on = !!target && sessionKey(target) === sessionKey(s);
              return (
                <button
                  type="button"
                  key={sessionKey(s)}
                  className={
                    "tile" +
                    (on ? " on" : "") +
                    (ok ? "" : " closed") +
                    (s.remaining === 0 ? " full" : "")
                  }
                  aria-pressed={on}
                  disabled={!ok}
                  onClick={() => onTarget(s)}
                >
                  <b>
                    {clock(s.start)}–{clock(s.end)}
                  </b>
                  <span className="meter">
                    <span
                      className={"bar" + (s.remaining === 0 ? " full" : "")}
                      style={
                        {
                          "--p":
                            Math.min(
                              100,
                              (100 * (s.capacity - s.remaining)) /
                                Math.max(1, s.capacity),
                            ) + "%",
                        } as CSSProperties
                      }
                    />
                  </span>
                  <span className="lbl">{tileLabel(s)}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="tiles">
            <div className="tile dis">
              <b>타임 없음</b>
              <span className="lbl">{noTime}</span>
            </div>
          </div>
        )}
      </div>
      {recurring && (
        <div className="row-between">
          <div className="step-lbl">
            바꿀 범위<span className="tnum">{kind}</span>
          </div>
          <span className="seg" role="group" aria-label="바꿀 범위">
            {(["single", "future"] as const).map((value) => (
              <button
                type="button"
                key={value}
                aria-pressed={scope === value}
                onClick={() => onScope(value)}
              >
                {value === "single" ? "이 회차만" : "이후 회차까지"}
              </button>
            ))}
          </span>
        </div>
      )}
      <div className="m-dock">
        <div className="sum">
          <b className="tnum">
            {when(source)} → {target ? when(target) : "타임을 골라요"}
          </b>
          <span>
            {scope === "single" ? "이 회차만 " : "이후 회차까지 "}
            {scope === "single"
              ? "1건"
              : series != null
                ? series + "건"
                : md(source.date) + "부터"}
          </span>
        </div>
        <button
          type="button"
          className="btn primary"
          disabled={!target}
          onClick={onSave}
        >
          저장
        </button>
      </div>
    </div>
  );
}
