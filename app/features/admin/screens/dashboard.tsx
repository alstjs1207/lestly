import type { CSSProperties } from "react";

import type { Route } from "./+types/dashboard";

import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Plus,
  TriangleAlert,
} from "lucide-react";
import { useEffect } from "react";
import { Link, data, useOutletContext, useRevalidator } from "react-router";

import makeServerClient from "~/core/lib/supa-client.server";
import { toKSTDateString } from "~/features/schedules/utils/kst";

import { HomeRoster } from "../components/home-roster";
import { Meter, WeekBoard } from "../components/week-board";
import { requireAdminRole } from "../guards.server";
import {
  type AdminSession,
  addDays,
  attHref,
  clock,
  homeCards,
  monday,
  phase,
  sessionHref,
  sessionKey,
  validDay,
} from "../utils/session-board";
import { readSessionBoard } from "../utils/session-board.server";

export async function loader({ request }: Route.LoaderArgs) {
  const [client, headers] = makeServerClient(request);
  const { organizationId: org } = await requireAdminRole(client);
  const now = new Date(),
    today = toKSTDateString(now),
    first = monday(today),
    week = monday(
      validDay(new URL(request.url).searchParams.get("week"), today),
    );
  const nextMonth = new Date(today.slice(0, 7) + "-01T12:00:00Z");
  nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
  const until = new Date(nextMonth);
  until.setUTCMonth(until.getUTCMonth() + 1);
  const [board, selected, count, ending, later] = await Promise.all([
    readSessionBoard(client, org, first, addDays(today, 14), today),
    week === first
      ? null
      : readSessionBoard(client, org, week, addDays(week, 6), today),
    client
      .from("organization_members")
      .select("profile_id", { count: "exact", head: true })
      .eq("organization_id", org)
      .eq("role", "STUDENT")
      .eq("state", "NORMAL"),
    client
      .from("organization_members")
      .select("profiles!inner(name,class_end_date)", { count: "exact" })
      .eq("organization_id", org)
      .eq("role", "STUDENT")
      .eq("state", "NORMAL")
      .gte("profiles.class_end_date", nextMonth.toISOString().slice(0, 10))
      .lt("profiles.class_end_date", until.toISOString().slice(0, 10))
      .order("class_end_date", { referencedTable: "profiles" })
      .limit(2),
    client
      .from("schedules")
      .select("start_time")
      .eq("organization_id", org)
      .is("cancelled_at", null)
      .gte("start_time", addDays(today, 15) + "T00:00:00+09:00")
      .order("start_time")
      .limit(1),
  ]);
  if (count.error || ending.error || later.error)
    throw count.error ?? ending.error ?? later.error;
  if (
    board.sessions.filter((s) => s.start > now.toISOString()).length < 3 &&
    later.data?.[0]
  ) {
    const d = toKSTDateString(new Date(later.data[0].start_time));
    board.sessions.push(
      ...(await readSessionBoard(client, org, d, addDays(d, 7), today))
        .sessions,
    );
  }
  headers.set("Cache-Control", "private, no-store");
  return data(
    {
      now: now.toISOString(),
      today,
      week,
      board,
      selected: selected ?? board,
      count: count.count ?? 0,
      endingMonth: nextMonth.toISOString().slice(0, 7),
      ending: ending.count ?? 0,
      endingNames: ending.data
        .map(
          (v) =>
            v.profiles.name +
            " " +
            v.profiles.class_end_date?.slice(5).replace("-", "/"),
        )
        .join(" · "),
    },
    { headers },
  );
}
function Timeline({ rows, now }: { rows: AdminSession[]; now: string }) {
  const base = Date.parse(toKSTDateString(new Date(now)) + "T00:00:00+09:00"),
    hour = (s: string) => (Date.parse(s) - base) / 3600000;
  const min = Math.floor(Math.min(9, ...rows.map((s) => hour(s.start)))),
    max = Math.ceil(Math.max(21, ...rows.map((s) => hour(s.end)))),
    pct = (h: number) => ((h - min) / (max - min)) * 100 + "%";
  const groups = new Map<number, AdminSession[]>();
  for (const s of rows) {
    const group = groups.get(s.program) ?? [];
    group.push(s);
    groups.set(s.program, group);
  }
  return (
    <section className="card tl-card">
      <div className="tl-head">
        <h2>오늘 타임라인</h2>
        <div className="tl-legend">
          {["종료", "진행 중", "예정", "지금"].map((t, i) => (
            <span key={t}>
              <i
                style={{
                  background: [
                    "var(--muted)",
                    "var(--primary)",
                    "var(--card)",
                    "var(--now)",
                  ][i],
                }}
              />
              {t}
            </span>
          ))}
        </div>
      </div>
      {!rows.length ? (
        <p className="six-empty">오늘은 수업이 없어요.</p>
      ) : (
        <div className="tl-scroller">
          <div className="tl">
            <div className="tl-axis tnum">
              {Array.from({ length: max - min + 1 }, (_, i) => (
                <span key={i} style={{ left: pct(i + min) }}>
                  {(i + min) % 24}
                </span>
              ))}
            </div>
            <div className="tl-overlay">
              <div
                className="tl-past"
                style={{ width: pct(Math.max(min, Math.min(max, hour(now)))) }}
              />
              {hour(now) >= min && hour(now) <= max && (
                <div
                  className="tl-now"
                  style={{ left: pct(Math.max(min, Math.min(max, hour(now)))) }}
                >
                  <b>지금 {clock(now)}</b>
                </div>
              )}
            </div>
            {[...groups].map(([program, sessions]) => {
              const ends: string[] = [];
              const lanes = sessions.map((s) => {
                let j = ends.findIndex((e) => e <= s.start);
                if (j < 0) j = ends.length;
                ends[j] = s.end;
                return j;
              });
              return (
                <div
                  className="tl-row"
                  key={program}
                  style={{ minHeight: ends.length * 66 + 12 }}
                >
                  <div className="tl-label">
                    <b>
                      <i className="dot water" />
                      {sessions[0].title}
                    </b>
                    <small>{sessions[0].teacher}</small>
                  </div>
                  <div className="tl-track">
                    {sessions.map((s, i) => (
                      <Link
                        to={sessionHref(s)}
                        key={sessionKey(s)}
                        className={
                          "blk " +
                          (phase(s, now) === "진행 중"
                            ? "is-live"
                            : phase(s, now) === "종료"
                              ? "is-done"
                              : "")
                        }
                        style={
                          {
                            left: pct(hour(s.start)),
                            width:
                              ((hour(s.end) - hour(s.start)) / (max - min)) *
                                100 +
                              "%",
                            top: 6 + lanes[i] * 66,
                            "--c": "var(--cls-water)",
                          } as CSSProperties
                        }
                      >
                        <div className="top">
                          <b>
                            {clock(s.start)}–{clock(s.end)}
                          </b>
                          <span>{phase(s, now)}</span>
                        </div>
                        <Meter session={s} />
                        <div className="meta">
                          {s.booked}/{s.capacity} · 미확인{" "}
                          {
                            s.members.filter((m) => m.status === "PENDING")
                              .length
                          }
                        </div>
                      </Link>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
export default function Dashboard({ loaderData: d }: Route.ComponentProps) {
  const org = useOutletContext<{ organization: string }>()?.organization;
  const revalidator = useRevalidator();
  useEffect(() => {
    const id = setInterval(() => {
      if (
        document.visibilityState === "visible" &&
        revalidator.state === "idle"
      )
        void revalidator.revalidate();
    }, 60000);
    return () => clearInterval(id);
  }, [revalidator]);
  const { sessions } = d.board,
    today = sessions.filter((s) => s.date === d.today),
    week = sessions.filter(
      (s) => s.date >= monday(d.today) && s.date < addDays(monday(d.today), 7),
    ),
    { hero, pair, panel } = homeCards(sessions, d.today, d.now);
  const pending = today
    .filter((s) => s.start <= d.now)
    .flatMap((s) =>
      s.members.filter((m) => m.status === "PENDING").map((m) => ({ s, m })),
    );
  const next = sessions.find((s) => s.start > d.now);
  const dateLabel = new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "long",
    day: "numeric",
    weekday: "long",
  }).format(new Date(d.now));
  return (
    <div className="six-ui">
      <div className="desktop-home a-main">
        <header className="a-head">
          <h1>{dateLabel}</h1>
          <Link className="btn primary" to="/admin/schedules/new">
            <Plus className="ic" />
            일정 등록
          </Link>
        </header>
        <div className="stat-grid">
          {[
            ["전체 수강생", d.count, "명", "수강 중인 인원", "/admin/students"],
            [
              "이번 주 수업",
              week.length,
              "회",
              monday(d.today).slice(5) +
                " – " +
                addDays(monday(d.today), 6).slice(5),
              "/admin/schedules",
            ],
            [
              "오늘 미확인 출결",
              pending.length,
              "건",
              "종료·진행 중인 회차",
              "/admin/attendance?date=" + d.today,
            ],
            [
              "수강 종료 예정",
              d.ending,
              "명",
              d.endingNames || "다음 달 종료 예정",
              "/admin/students?ending=" + d.endingMonth,
            ],
          ].map(([label, n, unit, hint, to]) => (
            <Link key={label} className="stat" to={String(to)}>
              <span className="k">
                {label}
                <ChevronRight className="ic sm" />
              </span>
              <span className="v">
                {n}
                <small>{unit}</small>
              </span>
              <span className="d">{hint}</span>
            </Link>
          ))}
        </div>
        <Timeline rows={today} now={d.now} />
        <div className="a-bottom">
          <section className="card panel">
            <div className="panel-head">
              <div>
                <h3>확인할 일</h3>
                <p>미확인 출결과 다음 타임</p>
              </div>
              <Link className="link" to="/admin/attendance?view=pending">
                지난 미확인 모아보기 ›
              </Link>
            </div>
            {pending.slice(0, 2).map(({ s, m }) => (
              <Link to={attHref(s)} className="todo" key={m.id}>
                <span className="ico warn">
                  <TriangleAlert className="ic" />
                </span>
                <span className="txt">
                  <b>
                    {m.name} · {s.title}
                  </b>
                  <small>
                    {clock(s.start)}–{clock(s.end)} · 미확인
                  </small>
                </span>
              </Link>
            ))}
            {next && (
              <Link className="todo" to={sessionHref(next)}>
                <span className="ico next">
                  <Clock className="ic" />
                </span>
                <span className="txt">
                  <b>다음 · {next.title}</b>
                  <small>
                    {next.date} {clock(next.start)} · {next.booked}/
                    {next.capacity}명
                  </small>
                </span>
              </Link>
            )}
            {!next && !pending.length && (
              <p className="six-empty">확인할 일정이 없습니다.</p>
            )}
          </section>
          <HomeRoster
            key={panel ? sessionKey(panel) : "none"}
            session={panel}
            now={d.now}
          />
        </div>
      </div>
      <div className="mobile-home m-body">
        <div className="m-head">
          <div>
            <div className="eb">{org}</div>
            <h1>
              {today.length
                ? "오늘 타임 " + today.length + "개"
                : "오늘은 수업이 없어요"}
            </h1>
            <div className="sub">
              {dateLabel} · 오늘 수강생{" "}
              {
                new Set(
                  today.flatMap((s) =>
                    s.members
                      .filter((m) => m.status !== "ABSENT")
                      .map((m) => m.studentId),
                  ),
                ).size
              }
              명
            </div>
          </div>
          <Link to="/admin/schedules/new" className="m-plus">
            <Plus className="ic" />
            일정
          </Link>
        </div>
        {hero ? (
          <Link
            className="m-live"
            to={hero.start <= d.now ? attHref(hero) : sessionHref(hero)}
          >
            <div className="top">
              {hero.start <= d.now ? (
                <>
                  <span className="pulse" />
                  지금 진행 중
                </>
              ) : (
                "다음 수업"
              )}
            </div>
            <div className="big">{hero.title}</div>
            <div className="when">
              {hero.date !== d.today && hero.date.slice(5) + " · "}
              {clock(hero.start)} – {clock(hero.end)} · {hero.teacher}
            </div>
            <div className="meter">
              <Meter session={hero} />
              <span className="cnt">
                <b>{hero.booked}</b>/{hero.capacity}
              </span>
            </div>
            <div className="who-line">
              <span className="six-hero-counts">
                {hero.start <= d.now ? (
                  <>
                    <b>
                      출석{" "}
                      {
                        hero.members.filter((m) => m.status === "PRESENT")
                          .length
                      }
                    </b>
                    <b>
                      미확인{" "}
                      {
                        hero.members.filter((m) => m.status === "PENDING")
                          .length
                      }
                    </b>
                  </>
                ) : (
                  hero.remaining + "자리 남음"
                )}
              </span>
              <b>{hero.start <= d.now ? "출결 처리" : "명단 보기"} ›</b>
            </div>
          </Link>
        ) : (
          <div className="m-none">
            <CalendarDays />
            <b>예정된 수업이 없어요</b>
            <Link className="btn" to="/admin/schedules/new">
              일정 등록
            </Link>
          </div>
        )}
        <div className="m-pair">
          {pair.map((s) => (
            <Link
              key={sessionKey(s)}
              to={s.start <= d.now ? attHref(s) : sessionHref(s)}
              className={"m-row " + (s.end <= d.now ? "done" : "")}
            >
              <span className="tm">
                {clock(s.start)}
                <span>
                  {s.date === d.today ? phase(s, d.now) : s.date.slice(5)}
                </span>
              </span>
              <div className="mid">
                <b className="nm">
                  <i
                    className={"dot " + (s.end <= d.now ? "ended" : "water")}
                  />
                  {s.title}
                  <span>
                    {s.end <= d.now
                      ? s.booked + "/" + s.capacity
                      : clock(s.start) + "–" + clock(s.end)}
                  </span>
                </b>
                {s.end <= d.now ? (
                  <small className="six-tag">
                    미확인{" "}
                    {s.members.filter((m) => m.status === "PENDING").length}
                  </small>
                ) : (
                  <div className="meter">
                    <Meter session={s} />
                    <small>
                      {s.booked}/{s.capacity}
                    </small>
                  </div>
                )}
              </div>
            </Link>
          ))}
        </div>
        <div className="m-sec">
          주간 타임
          <span className="r">
            <Link
              className="ab"
              aria-label="이전 주"
              to={"?week=" + addDays(d.week, -7)}
            >
              <ChevronLeft className="ic" />
            </Link>
            {d.week.slice(5)} – {addDays(d.week, 6).slice(5)}
            <Link
              className="ab"
              aria-label="다음 주"
              to={"?week=" + addDays(d.week, 7)}
            >
              <ChevronRight className="ic" />
            </Link>
          </span>
        </div>
        <WeekBoard
          compact
          sessions={d.selected.sessions}
          first={d.week}
          today={d.today}
          now={d.now}
          daysOff={d.selected.daysOff}
        />
      </div>
    </div>
  );
}
