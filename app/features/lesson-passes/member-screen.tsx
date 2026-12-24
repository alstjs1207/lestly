import "./lesson-passes.css";

import type { Route } from "./+types/member-screen";
import type { LessonPassEvent, LessonPassSummary } from "./types";

import { Link, data } from "react-router";

import { fetchAllRows } from "~/core/lib/query-utils";
import makeServerClient, {
  getSessionUser,
} from "~/core/lib/supa-client.server";
import { getUserOrganizations } from "~/features/organizations/queries";
import { toKSTDateString } from "~/features/schedules/utils/kst";
import { getUserProfile } from "~/features/users/queries";

import { PassBadge, PassCredits, PassTimeline } from "./components";
import { passId } from "./contracts";
import { passState } from "./presentation";

export async function loader({ request, params }: Route.LoaderArgs) {
  const [client, headers] = makeServerClient(request);
  headers.set("Cache-Control", "private, no-store");
  const user = await getSessionUser(client);
  if (!user) throw new Response(null, { status: 401, headers });
  const profile = await getUserProfile(client, { userId: user.id });
  if (!profile) throw new Response(null, { status: 403, headers });
  const memberships = (
    await getUserOrganizations(client, { profileId: profile.profile_id })
  ).filter(
    (m) => m.role === "STUDENT" && ["NORMAL", "GRADUATE"].includes(m.state),
  );
  const org = new URL(request.url).searchParams.get("organization_id");
  const member = org
    ? memberships.find((m) => m.organization_id === org)
    : (memberships.find((m) => m.state === "NORMAL") ?? memberships[0]);
  if (org && !member) throw new Response(null, { status: 403, headers });
  const id = params.passId;
  if (id && !passId.safeParse(id).success)
    throw new Response(null, { status: 404, headers });
  if (!member)
    return data(
      {
        passes: [] as LessonPassSummary[],
        events: [] as LessonPassEvent[],
        programs: [],
        organizationId: null,
        organizations: [],
        selected: null,
        today: toKSTDateString(new Date()),
        canBook: false,
      },
      { headers },
    );
  const [result, programs] = await Promise.all([
    client.rpc("get_lesson_passes", { p_org: member.organization_id }),
    fetchAllRows((a, b) =>
      client
        .from("programs")
        .select("program_id,title,status")
        .eq("organization_id", member.organization_id)
        .order("program_id")
        .range(a, b),
    ),
  ]);
  if (result.error) throw result.error;
  const passes = result.data as unknown as LessonPassSummary[];
  const selected = passes.find((p) => p.pass_id === id) ?? null;
  if (id && !selected) throw new Response(null, { status: 404, headers });
  let events: LessonPassEvent[] = [];
  if (selected) {
    const result = await client.rpc("get_lesson_pass_history", {
      p_org: member.organization_id,
      p_id: selected.pass_id,
    });
    if (result.error) throw result.error;
    events = result.data as unknown as LessonPassEvent[];
  }
  return data(
    {
      passes,
      events,
      programs,
      organizationId: member.organization_id,
      organizations: memberships.map((m) => ({
        id: m.organization_id,
        name: m.organizations?.name ?? "소속 조직",
      })),
      selected,
      today: toKSTDateString(new Date()),
      canBook: member.state === "NORMAL",
    },
    { headers },
  );
}

export function MemberPassCard({
  pass,
  today,
  organizationId,
  canBook = true,
}: {
  pass: LessonPassSummary;
  today: string;
  organizationId: string;
  canBook?: boolean;
}) {
  const state = passState(pass, today);
  return (
    <article className="lp-card">
      <Link
        to={`/dashboard/lesson-passes/${pass.pass_id}?organization_id=${organizationId}`}
      >
        <div className="lp-between">
          <b>{pass.name}</b>
          <PassBadge pass={pass} today={today} />
        </div>
        <div className="lp-big">
          <b>{pass.remaining}</b>
          <span>
            {state.key === "available"
              ? "번 더 예약할 수 있어요"
              : state.key === "reserved"
                ? `번 남음 · ${pass.reserved}번은 예약해 뒀어요`
                : state.key === "upcoming"
                  ? `번 · ${pass.starts_on}부터`
                  : state.key === "expired"
                    ? "회 쓰지 못하고 끝났어요"
                    : state.key === "cancelled"
                      ? "회 · 발급이 취소됐어요"
                      : "회 · 다 썼어요"}
          </span>
        </div>
        <small>{pass.expires_on}까지</small>
        <PassCredits pass={pass} />
      </Link>
      {state.key === "upcoming" && (
        <p className="lp-info">
          {pass.starts_on} 이후 수업은 지금도 미리 예약할 수 있어요.
        </p>
      )}
      {state.key === "reserved" && (
        <p className="lp-info">
          모두 예약해 뒀어요. 예약을 기한 안에 취소하면 1회가 돌아와요.
        </p>
      )}
      {state.key === "expired" && (
        <p className="lp-info">
          남은 횟수로는 예약할 수 없어요. 기간을 늘릴 수 있는지는 작업실에
          문의해 주세요.
        </p>
      )}
      {canBook && ["available", "upcoming"].includes(state.key) && (
        <Link
          className="lp-member-book"
          to={`/my-schedules?book=1&organization_id=${organizationId}${state.key === "upcoming" ? `&date=${pass.starts_on}` : ""}`}
        >
          수업 예약하기
        </Link>
      )}
    </article>
  );
}

export default function MemberPasses({ loaderData: d }: Route.ComponentProps) {
  const active = d.passes.filter(
    (p) =>
      !["expired", "cancelled", "spent"].includes(passState(p, d.today).key),
  );
  const past = d.passes.filter((p) => !active.includes(p));
  return (
    <main className="lp-page lp-member">
      <header className="lp-member-head">
        {d.selected && (
          <Link
            to={`/dashboard/lesson-passes?organization_id=${d.organizationId}`}
          >
            ‹ 내 수강권
          </Link>
        )}
        <h1>{d.selected?.name ?? "내 수강권"}</h1>
        {!d.selected && d.organizations.length > 1 && (
          <nav aria-label="조직 선택">
            {d.organizations.map((o) => (
              <Link
                key={o.id}
                aria-current={o.id === d.organizationId ? "page" : undefined}
                to={`?organization_id=${o.id}`}
              >
                {o.name}
              </Link>
            ))}
          </nav>
        )}
      </header>
      {!d.passes.length ? (
        <section className="lp-card lp-empty">
          <h2>아직 쓸 수 있는 수강권이 없어요</h2>
          <p>수강권은 작업실에서 등록해 드려요. 등록되면 여기에 바로 보여요.</p>
        </section>
      ) : d.selected ? (
        <>
          <MemberPassCard
            pass={d.selected}
            today={d.today}
            organizationId={d.organizationId!}
            canBook={d.canBook}
          />
          <section className="lp-card">
            <h2>수강권 정보</h2>
            <p>
              수업 ·{" "}
              {d.selected.program_ids
                .map(
                  (id) =>
                    d.programs.find((p) => p.program_id === id)?.title ??
                    "클래스",
                )
                .join(", ")}
            </p>
            <p>
              기간 · {d.selected.starts_on} ~ {d.selected.expires_on}
            </p>
          </section>
          <PassTimeline events={d.events} programs={d.programs} />
        </>
      ) : (
        <>
          {active.length > 0 && (
            <section>
              <h2>쓰고 있는 수강권</h2>
              {active.map((p) => (
                <MemberPassCard
                  key={p.pass_id}
                  pass={p}
                  today={d.today}
                  organizationId={d.organizationId!}
                  canBook={d.canBook}
                />
              ))}
            </section>
          )}
          {past.length > 0 && (
            <section>
              <h2>지난 수강권</h2>
              {past.map((p) => (
                <MemberPassCard
                  key={p.pass_id}
                  pass={p}
                  today={d.today}
                  organizationId={d.organizationId!}
                  canBook={false}
                />
              ))}
            </section>
          )}
        </>
      )}
    </main>
  );
}
