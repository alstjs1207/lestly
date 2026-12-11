import type { Route } from "./+types/sessions";

import { Form, Link, data } from "react-router";

import { Button } from "~/core/components/ui/button";
import { fetchAllRows } from "~/core/lib/query-utils";
import makeServerClient from "~/core/lib/supa-client.server";
import { toKSTDateString } from "~/features/schedules/utils/kst";

import { requireAdminRole } from "../../guards.server";

export async function loader({ request }: Route.LoaderArgs) {
  const [client, headers] = makeServerClient(request);
  const { organizationId } = await requireAdminRole(client);
  const params = new URL(request.url).searchParams;
  const date = params.get("date") ?? toKSTDateString(new Date());
  const midnight = new Date(date + "T00:00:00+09:00");
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !Number.isFinite(+midnight) ||
    toKSTDateString(midnight) !== date
  )
    throw data("날짜를 확인해 주세요.", { status: 400 });
  const program = Number(params.get("program")),
    start = params.get("start"),
    end = params.get("end");
  const detail =
    params.has("program") || params.has("start") || params.has("end");
  if (
    detail &&
    (!Number.isSafeInteger(program) ||
      program <= 0 ||
      !start ||
      !end ||
      !Number.isFinite(Date.parse(start)) ||
      !Number.isFinite(Date.parse(end)) ||
      Date.parse(end) <= Date.parse(start) ||
      toKSTDateString(new Date(start)) !== date)
  )
    throw data("회차를 확인해 주세요.", { status: 400 });
  const rows = await fetchAllRows((from, to) =>
    client
      .rpc("admin_class_sessions", {
        p_org: organizationId,
        p_date: date,
        ...(detail && start && end
          ? { p_program: program, p_start: start, p_end: end }
          : {}),
      })
      .order("start_time")
      .order("program_id")
      .order("end_time")
      .range(from, to),
  );
  headers.set("Cache-Control", "private, no-store");
  return data({ date, rows, detail }, { headers });
}
const clock = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
export default function Sessions({
  loaderData: { date, rows, detail },
}: Route.ComponentProps) {
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-bold">회차별 명단</h1>
      <Form className="flex items-center gap-2">
        <label>
          조회 날짜{" "}
          <input type="date" name="date" defaultValue={date} required />
        </label>
        <Button>조회</Button>
      </Form>
      {detail && (
        <Link className="underline" to={"?date=" + date}>
          이 날짜의 전체 회차
        </Link>
      )}
      {!rows.length && <p>조회할 회차가 없습니다.</p>}
      {rows.map((s) => {
        const key = new URLSearchParams({
          date,
          program: String(s.program_id),
          start: s.start_time,
          end: s.end_time,
        }).toString();
        const roster = (s.roster ?? []) as {
          id: number;
          name: string;
          attendance: string;
        }[];
        const candidates = (s.candidates ?? []) as {
          id: string;
          name: string;
        }[];
        return (
          <article key={key} className="space-y-2 rounded border p-4">
            <h2 className="font-semibold">
              <Link className="underline" to={"?" + key}>
                {s.title} · {clock.format(new Date(s.start_time))}–
                {clock.format(new Date(s.end_time))}
              </Link>
            </h2>
            <p>
              예약 {s.booked}명 · 정원 {s.capacity}명 · 남은 자리 {s.remaining}
              명
            </p>
            {detail && (
              <>
                <h3>예약 명단</h3>
                {roster.length ? (
                  <ul>
                    {roster.map((r) => (
                      <li key={r.id}>
                        {r.name} ·{" "}
                        {r.attendance === "PRESENT"
                          ? "출석"
                          : r.attendance === "ABSENT"
                            ? "결석"
                            : "미확인"}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>예약한 수강생이 없습니다.</p>
                )}
                <h3>추가 가능한 수강생</h3>
                {candidates.length ? (
                  <ul>
                    {candidates.map((r) => (
                      <li key={r.id}>{r.name}</li>
                    ))}
                  </ul>
                ) : (
                  <p>추가 가능한 수강생이 없습니다.</p>
                )}
              </>
            )}
          </article>
        );
      })}
    </section>
  );
}
