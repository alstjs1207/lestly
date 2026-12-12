import type { CSSProperties } from "react";

import type { Route } from "./+types/dashboard";

import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  Link,
  data,
  useFetcher,
  useOutletContext,
  useRevalidator,
  useSearchParams,
} from "react-router";

import makeServerClient from "~/core/lib/supa-client.server";
import { toKSTDateString } from "~/features/schedules/utils/kst";

import { AttSegOff, TodoAttendance } from "../components/home-attendance";
import { HomeRoster } from "../components/home-roster";
import {
  AlertIcon,
  CalendarIcon,
  ClockIcon,
  PlayIcon,
} from "../components/six-icons";
import { Meter, WeekBoard } from "../components/week-board";
import { requireAdminRole } from "../guards.server";
import {
  md,
  mdw,
  pendingOf,
  presentOf,
  relDay,
  unpadDates,
  weekRange,
} from "../utils/home-format";
import {
  type AdminSession,
  addDays,
  attHref,
  classTone,
  classToneVar,
  clock,
  homeCards,
  monday,
  phase,
  sessionHref,
  sessionKey,
  teacherLabel,
  validDay,
} from "../utils/session-board";
import { coversHomeWeek, defaultHomeWeek } from "../utils/home-week";
import type { loader as calendarLoader } from "./schedules/calendar";
import {
  readBoardCatalog,
  readSessionBoard,
} from "../utils/session-board.server";

export { revalidateHomeWeek as shouldRevalidate } from "../utils/home-week";

export async function loader({ request }: Route.LoaderArgs) {
  const [client, headers] = makeServerClient(request);
  const { organizationId: org } = await requireAdminRole(client);
  const now = new Date(),
    today = toKSTDateString(now),
    first = monday(today);
  const nextMonth = new Date(today.slice(0, 7) + "-01T12:00:00Z");
  nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
  const until = new Date(nextMonth);
  until.setUTCMonth(until.getUTCMonth() + 1);
  const last = addDays(today, 14);
  const ranges = [{ first, last }];
  const catalog = readBoardCatalog(client, org);
  const [board, count, ending, later] = await Promise.all([
    readSessionBoard(client, org, first, last, today, catalog),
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
    ranges.push({ first: d, last: addDays(d, 7) });
    board.sessions.push(
      ...(await readSessionBoard(client, org, d, addDays(d, 7), today, catalog))
        .sessions,
    );
  }
  const defaultWeek = defaultHomeWeek(first, now, board.sessions);
  const week = monday(validDay(new URL(request.url).searchParams.get("week"), defaultWeek));
  const selected = coversHomeWeek(ranges, week)
    ? null
    : await readSessionBoard(client, org, week, addDays(week, 6), today, catalog);
  headers.set("Cache-Control", "private, no-store");
  return data(
    {
      now: now.toISOString(),
      today,
      defaultWeek,
      week,
      board,
      selected,
      ranges,
      count: count.count ?? 0,
      endingMonth: nextMonth.toISOString().slice(0, 7),
      ending: ending.count ?? 0,
      endingNames: ending.data
        .map(
          (v) =>
            v.profiles.name +
            " " +
            (v.profiles.class_end_date ? md(v.profiles.class_end_date) : ""),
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
    span = max - min,
    pct = (h: number) => ((h - min) / span) * 100 + "%";
  const groups = new Map<number, AdminSession[]>();
  for (const s of rows) {
    const group = groups.get(s.program) ?? [];
    group.push(s);
    groups.set(s.program, group);
  }
  const live = rows.some((s) => phase(s, now) === "진행 중"),
    firstNext = live ? undefined : rows.find((s) => s.start > now),
    nowH = hour(now),
    at = Math.max(min, Math.min(max, nowH));
  return (
    <section className="card tl-card">
      <div className="tl-head">
        <h2>오늘 타임라인</h2>
        <div className="tl-legend">
          <span>
            <i style={{ background: "var(--muted)" }} />
            종료
          </span>
          <span>
            <i
              style={{
                background: "var(--accent)",
                boxShadow: "inset 0 0 0 1.5px var(--primary)",
              }}
            />
            진행 중
          </span>
          <span>
            <i
              style={{
                background: "var(--card)",
                boxShadow: "inset 0 0 0 1px var(--border)",
              }}
            />
            예정
          </span>
          <span>
            <i style={{ background: "var(--now)", width: 2 }} />
            지금
          </span>
        </div>
      </div>
      {!rows.length ? (
        <p className="hint">오늘은 수업이 없어요.</p>
      ) : (
        <div className="tl-scroller">
          <div className="tl">
            <div className="tl-axis tnum">
              {Array.from({ length: span + 1 }, (_, i) => (
                <span
                  key={i}
                  style={{
                    left: pct(i + min),
                    ...(i === 0
                      ? { translate: "0 0" }
                      : i === span
                        ? { translate: "-100% 0" }
                        : {}),
                  }}
                >
                  {String((i + min) % 24).padStart(2, "0")}
                  {i === span && "시"}
                </span>
              ))}
            </div>
            <div className="tl-overlay">
              <div className="tl-past" style={{ width: pct(at) }} />
              {nowH >= min && (
                <div
                  className="tl-now"
                  style={{
                    left: pct(at),
                    ...(nowH >= max ? { translate: "-100% 0" } : {}),
                  }}
                >
                  <b
                    className="tnum"
                    style={nowH >= max ? { translate: "-100% 0" } : undefined}
                  >
                    지금 {clock(now)}
                  </b>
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
                  style={{ minHeight: ends.length * 66 + 8 }}
                >
                  <div className="tl-label">
                    <b>
                      <i className={"dot " + classTone(sessions[0].program)} />
                      {sessions[0].title}
                    </b>
                    <small>{teacherLabel(sessions[0].teacher)}</small>
                  </div>
                  <div className="tl-track">
                    {sessions.map((s, i) => {
                      const p = phase(s, now),
                        pending = pendingOf(s).length,
                        present = presentOf(s).length,
                        full = s.remaining === 0,
                        touchEnd = sessions.some(
                          (o, j) => lanes[j] === lanes[i] && o.start === s.end,
                        ),
                        touchStart = sessions.some(
                          (o, j) => lanes[j] === lanes[i] && o.end === s.start,
                        ),
                        cut = (touchEnd ? 0.6 : 0) + (touchStart ? 0.3 : 0);
                      return (
                        <Link
                          to={p === "예정" ? sessionHref(s) : attHref(s)}
                          key={sessionKey(s)}
                          className={
                            "blk" +
                            (p === "진행 중"
                              ? " is-live"
                              : p === "종료"
                                ? " is-done"
                                : "")
                          }
                          style={
                            {
                              left:
                                ((hour(s.start) - min) / span) * 100 +
                                (touchStart ? 0.3 : 0) +
                                "%",
                              width:
                                ((hour(s.end) - hour(s.start)) / span) * 100 -
                                cut +
                                "%",
                              top: 8 + lanes[i] * 66,
                              "--c": "var(" + classToneVar(s.program) + ")",
                            } as CSSProperties
                          }
                        >
                          <div className="top">
                            <span className="tnum">
                              {clock(s.start)}–{clock(s.end)}
                            </span>
                            {p === "종료" ? (
                              <span className="muted">종료</span>
                            ) : p === "진행 중" ? (
                              <span className="badge live">진행 중</span>
                            ) : s === firstNext ? (
                              <span className="badge next">다음</span>
                            ) : (
                              <span className="badge plan">예정</span>
                            )}
                          </div>
                          <div className="meta tnum">
                            <b>
                              {s.booked}/{s.capacity}
                            </b>
                            {p === "예정" ? (
                              full ? (
                                " 정원 마감"
                              ) : (
                                " · " + s.remaining + "자리 남음"
                              )
                            ) : p === "진행 중" ? (
                              <>
                                {" · 출석 " + present}
                                {pending > 0 && (
                                  <>
                                    {" · "}
                                    <span className="w">미확인 {pending}</span>
                                  </>
                                )}
                              </>
                            ) : (
                              <>
                                {(full && pending > 0 ? " 마감" : "") + " · "}
                                {pending > 0 ? (
                                  <span className="w">미확인 {pending}</span>
                                ) : (
                                  "출석 " + present
                                )}
                              </>
                            )}
                          </div>
                        </Link>
                      );
                    })}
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

function TodoList({
  sessions,
  today,
  now,
}: {
  sessions: AdminSession[];
  today: string;
  now: string;
}) {
  const todays = sessions.filter((s) => s.date === today),
    ended = todays.filter((s) => s.end <= now),
    live = todays.find((s) => phase(s, now) === "진행 중"),
    future = sessions.filter((s) => s.start > now),
    rows = ended
      .flatMap((s) => pendingOf(s).map((m) => ({ s, m })))
      .slice(0, 3);
  const nextToday = live ? undefined : future.find((s) => s.date === today);
  const after = future.find((s) => s !== nextToday);
  const range = (s: AdminSession) => clock(s.start) + "–" + clock(s.end);
  return (
    <section className="card panel home-todo">
      <div className="panel-head">
        <div>
          <h3>확인할 일</h3>
          <p>미확인 출결과 다음 타임</p>
        </div>
        <Link className="link" to="/admin/attendance?view=pending">
          지난 미확인 모아보기
          <ChevronRight className="ic sm" />
        </Link>
      </div>
      {rows.map(({ s, m }) => (
        <div className="todo" key={m.id}>
          <span className="ico warn">
            <AlertIcon className="ic" />
          </span>
          <Link className="txt" to={attHref(s)}>
            <b>
              {m.name} · {s.title} <span className="tnum">{range(s)}</span>
            </b>
            <small>종료된 수업 · 미확인</small>
          </Link>
          <TodoAttendance member={m} />
        </div>
      ))}
      {live ? (
        <div className="todo">
          <span className="ico live">
            <PlayIcon className="ic" />
          </span>
          <Link className="txt" to={attHref(live)}>
            <b>
              {live.title} <span className="tnum">{range(live)}</span>
              {pendingOf(live).length > 0 &&
                " · 미확인 " + pendingOf(live).length}
            </b>
            <small>진행 중</small>
          </Link>
          {pendingOf(live).length > 0 ? (
            <span className="badge pending">
              미확인 {pendingOf(live).length}
            </span>
          ) : (
            <span className="badge present">출석 {presentOf(live).length}</span>
          )}
        </div>
      ) : nextToday ? (
        <div className="todo">
          <span className="ico live">
            <PlayIcon className="ic" />
          </span>
          <Link className="txt" to={sessionHref(nextToday)}>
            <b>
              다음 · {nextToday.title}{" "}
              <span className="tnum">{range(nextToday)}</span>
            </b>
            <small className="tnum">
              {clock(nextToday.start)} 시작 · {nextToday.booked}/
              {nextToday.capacity}명
            </small>
          </Link>
          <span className="badge next">다음</span>
        </div>
      ) : (
        <div className="todo">
          <span className="ico live">
            <PlayIcon className="ic" />
          </span>
          <span className="txt">
            <b>
              {todays.length
                ? "오늘 수업 " + todays.length + "개 모두 끝났어요"
                : "오늘은 수업이 없어요"}
            </b>
            <small className="tnum">
              {todays.length
                ? "출석 " +
                  todays.reduce((n, s) => n + presentOf(s).length, 0) +
                  " · 미확인 " +
                  todays.reduce((n, s) => n + pendingOf(s).length, 0)
                : "쉬는 날이에요"}
            </small>
          </span>
          <span className="badge done">{todays.length ? "종료" : "없음"}</span>
        </div>
      )}
      {after && (
        <div className="todo">
          <span className="ico next">
            <ClockIcon className="ic" />
          </span>
          <Link className="txt" to={sessionHref(after)}>
            <b>
              {after.date === today
                ? nextToday
                  ? "그다음"
                  : "다음"
                : (relDay(after.date, today) ?? mdw(after.date))}{" "}
              · {after.title}{" "}
              <span className="tnum">
                {after.date === today ? "" : md(after.date) + " "}
                {range(after)}
              </span>
            </b>
            <small className="tnum">
              {after.date === today
                ? clock(after.start) +
                  " 시작 · " +
                  after.booked +
                  "/" +
                  after.capacity +
                  "명"
                : after.booked +
                  "/" +
                  after.capacity +
                  "명 · " +
                  (after.remaining
                    ? after.remaining + "자리 남음"
                    : "정원 마감")}
            </small>
          </Link>
          {after.date === today ? (
            <AttSegOff />
          ) : (
            <span className="badge plan">
              {relDay(after.date, today) ?? md(after.date)}
            </span>
          )}
        </div>
      )}
    </section>
  );
}

type DashboardData = Route.ComponentProps["loaderData"];
type HomeBoard = DashboardData["board"];

// Mount a fetcher only while a missing week is loading. The calendar's index
// loader already returns one authorized week with its classes and days off.
function LoadHomeWeek({
  week,
  onLoaded,
}: {
  week: string;
  onLoaded: (week: string, board: HomeBoard) => void;
}) {
  const { load, data: result } = useFetcher<typeof calendarLoader>();
  useEffect(() => {
    void load("/admin/schedules?index&date=" + week);
  }, [load, week]);
  useEffect(() => {
    if (result?.first === week) onLoaded(week, result);
  }, [result, week, onLoaded]);
  return <span className="sr-only" role="status">주간 일정을 불러오는 중…</span>;
}

function HomeWeek({ data: d }: { data: DashboardData }) {
  const [params] = useSearchParams();
  const week = monday(validDay(params.get("week"), d.defaultWeek));
  const [visited, setVisited] = useState(() => new Map<string, HomeBoard>());
  const board = coversHomeWeek(d.ranges, week)
    ? d.board
    : (week === d.week && d.selected) || visited.get(week);
  const [previous, setPrevious] = useState({
    week: d.week,
    board: d.selected || d.board,
  });
  useEffect(() => {
    if (board) setPrevious({ week, board });
  }, [week, board]);
  const displayed = board ? { week, board } : previous;
  const remember = useCallback(
    (week: string, { sessions, programs, daysOff }: HomeBoard) => {
      setVisited((previous) =>
        new Map(previous).set(week, { sessions, programs, daysOff }),
      );
    },
    [],
  );
  return (
    <>
      <div className="m-sec">
        주간 타임
        <span className="r">
          <Link
            preventScrollReset
            className="ab"
            aria-label="이전 주"
            to={"?week=" + addDays(week, -7)}
          >
            <ChevronLeft className="ic sm" />
          </Link>
          <span className="tnum">{weekRange(displayed.week)}</span>
          <Link
            preventScrollReset
            className="ab"
            aria-label="다음 주"
            to={"?week=" + addDays(week, 7)}
          >
            <ChevronRight className="ic sm" />
          </Link>
        </span>
      </div>
      <WeekBoard
        compact
        programs={displayed.board.programs}
        sessions={displayed.board.sessions}
        first={displayed.week}
        today={d.today}
        now={d.now}
        daysOff={displayed.board.daysOff}
      />
      {!board && (
        <LoadHomeWeek key={week} week={week} onLoaded={remember} />
      )}
    </>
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
    first = monday(d.today),
    today = sessions.filter((s) => s.date === d.today),
    week = sessions.filter(
      (s) => s.date >= first && s.date < addDays(first, 7),
    ),
    { hero, pair, panel } = homeCards(sessions, d.today, d.now);
  const started = today.filter((s) => s.start <= d.now),
    endedPending = started
      .filter((s) => s.end <= d.now)
      .reduce((n, s) => n + pendingOf(s).length, 0),
    livePending = started
      .filter((s) => s.end > d.now)
      .reduce((n, s) => n + pendingOf(s).length, 0);
  const dateLabel = new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "long",
    day: "numeric",
    weekday: "long",
  }).format(new Date(d.now));
  const weekSub = [
    weekRange(first, true),
    "지난 " + week.filter((s) => s.date < d.today).length,
    "오늘 " + today.length,
    "남은 " + week.filter((s) => s.date > d.today).length,
  ].join(" · ");
  const pendingSub =
    [
      endedPending ? "종료 회차 " + endedPending : "",
      livePending ? "진행 중 " + livePending : "",
    ]
      .filter(Boolean)
      .join(" · ") || "모두 확인했어요";
  const endingSub = d.endingNames
    ? +d.endingMonth.slice(5) + "월 종료 · " + unpadDates(d.endingNames)
    : +d.endingMonth.slice(5) + "월 종료 예정 없음";
  const heroLive = !!hero && hero.start <= d.now;
  const heroDay =
    hero && hero.date !== d.today
      ? [relDay(hero.date, d.today), mdw(hero.date)].filter(Boolean).join(" ")
      : null;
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
        <div className="stat-grid tnum">
          {(
            [
              [
                "전체 수강생",
                d.count,
                "명",
                "수강 중인 인원",
                "/admin/students",
              ],
              ["이번 주 수업", week.length, "회", weekSub, "/admin/schedules"],
              [
                "오늘 미확인 출결",
                endedPending + livePending,
                "명",
                pendingSub,
                "/admin/attendance?date=" + d.today,
              ],
              [
                "수강 종료 예정",
                d.ending,
                "명",
                endingSub,
                "/admin/students?ending=" + d.endingMonth,
              ],
            ] as const
          ).map(([label, n, unit, hint, to]) => (
            <Link key={label} className="stat" to={to}>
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
          <TodoList sessions={sessions} today={d.today} now={d.now} />
          <HomeRoster
            key={panel ? sessionKey(panel) : "none"}
            session={panel}
            now={d.now}
            today={d.today}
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
            <div className="sub tnum">
              {dateLabel} ·{" "}
              {today.length
                ? "오늘 수강생 " +
                  new Set(
                    today.flatMap((s) =>
                      s.members
                        .filter((m) => m.status !== "ABSENT")
                        .map((m) => m.studentId),
                    ),
                  ).size +
                  "명"
                : hero
                  ? "다음 수업 " + mdw(hero.date)
                  : "예정된 수업 없음"}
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
            to={heroLive ? attHref(hero) : sessionHref(hero)}
          >
            <div className="top">
              {heroLive ? (
                <>
                  <span className="pulse" />
                  지금 진행 중
                </>
              ) : (
                <span className="tag-next">
                  <ClockIcon className="ic sm" />
                  다음 수업
                </span>
              )}
              {heroDay && <span className="r tnum">{heroDay}</span>}
            </div>
            <div className="big">{hero.title}</div>
            <div className="when tnum">
              {clock(hero.start)} – {clock(hero.end)} ·{" "}
              {teacherLabel(hero.teacher)}
            </div>
            <div className="meter">
              <Meter session={hero} tone="dark" />
              <span className="cnt tnum">
                <b>{hero.booked}</b>/{hero.capacity}
              </span>
            </div>
            <div className="who-line">
              <span className="att tnum">
                {heroLive ? (
                  <>
                    <span className="badge dk">
                      출석 {presentOf(hero).length}
                    </span>
                    {pendingOf(hero).length > 0 && (
                      <span className="badge dk w">
                        미확인 {pendingOf(hero).length}
                      </span>
                    )}
                  </>
                ) : hero.remaining ? (
                  <span className="badge seat">{hero.remaining}자리 남음</span>
                ) : (
                  <span className="badge seat full">정원 마감</span>
                )}
              </span>
              <span className="go">
                {heroLive ? "출결 처리" : "명단 보기"}
                <ChevronRight className="ic sm" />
              </span>
            </div>
          </Link>
        ) : (
          <div className="m-none">
            <CalendarIcon className="ic" />
            <b>예정된 수업이 없어요</b>
            <span>앞으로 잡힌 회차가 없어요</span>
            <Link className="btn sm" to="/admin/schedules/new">
              <Plus className="ic sm" />
              일정 등록
            </Link>
          </div>
        )}
        {pair.length > 0 && (
          <div className="m-pair">
            {pair.map((s) => {
              const done = s.end <= d.now,
                pending = pendingOf(s);
              return (
                <Link
                  key={sessionKey(s)}
                  to={s.start <= d.now ? attHref(s) : sessionHref(s)}
                  className={
                    "m-row" +
                    (done ? " done" : s.date !== d.today ? " tmr" : "")
                  }
                >
                  <div className="tm tnum">
                    {clock(s.start)}
                    <span>
                      {done
                        ? "종료"
                        : s.date === d.today
                          ? s.start <= d.now
                            ? "진행 중"
                            : "다음 타임"
                          : (relDay(s.date, d.today) ?? mdw(s.date))}
                    </span>
                  </div>
                  <div className="mid">
                    <div className="nm">
                      <i className={"dot " + classTone(s.program)} />
                      {s.title}
                      <span className="tnum">
                        {done
                          ? s.booked + "/" + s.capacity
                          : clock(s.start) + "–" + clock(s.end)}
                      </span>
                    </div>
                    {done ? (
                      <span>
                        {pending.length ? (
                          <span className="badge pending">
                            미확인 {pending.length}
                            {pending.length === 1 && " · " + pending[0].name}
                          </span>
                        ) : (
                          <span className="badge present">
                            출석 {presentOf(s).length}
                          </span>
                        )}
                      </span>
                    ) : (
                      <div className="meter">
                        <Meter session={s} />
                        <span className="cnt tnum">
                          <b>{s.booked}</b>/{s.capacity}
                        </span>
                      </div>
                    )}
                  </div>
                  <ChevronRight className="ic muted" />
                </Link>
              );
            })}
          </div>
        )}
        <HomeWeek key={d.now} data={d} />
      </div>
    </div>
  );
}
