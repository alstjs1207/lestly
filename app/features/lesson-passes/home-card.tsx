import "./lesson-passes.css";

import type { LessonPassSummary } from "./types";

import { Link } from "react-router";

import { PassBadge, PassCredits } from "./components";
import { passState } from "./presentation";

export function PassHomeCard({
  passes,
  organizationId,
  today,
}: {
  passes: LessonPassSummary[];
  organizationId: string;
  today: string;
}) {
  const pass = passes.find(
    (p) => !["cancelled", "expired", "spent"].includes(passState(p, today).key),
  );
  const state = pass ? passState(pass, today) : null;
  return (
    <section className="lp-member" style={{ padding: 0, maxWidth: "none" }}>
      <div className="lp-between">
        <h2>내 수강권</h2>
        <Link
          to={`/dashboard/lesson-passes?organization_id=${organizationId}`}
          className="lp-link"
        >
          전체 보기 ›
        </Link>
      </div>
      <div className="lp-card">
        {pass ? (
          <>
            <div className="lp-between">
              <b>{pass.name}</b>
              <PassBadge pass={pass} today={today} />
            </div>
            <div className="lp-big">
              <b>{pass.remaining}</b>
              <span>
                {state?.key === "reserved"
                  ? `번 남음 · ${pass.reserved}번은 예약해 뒀어요`
                  : state?.key === "upcoming"
                    ? `번 · ${pass.starts_on}부터`
                    : "번 더 예약할 수 있어요"}
              </span>
            </div>
            <small>{pass.expires_on}까지</small>
            <PassCredits pass={pass} />
            {pass.remaining > 0 && (
              <Link
                className="lp-member-book"
                to={`/my-schedules?book=1&organization_id=${organizationId}`}
              >
                수업 예약하기
              </Link>
            )}
          </>
        ) : (
          <>
            <h2>아직 쓸 수 있는 수강권이 없어요</h2>
            <p>
              수강권은 작업실에서 등록해 드려요. 등록되면 여기에 바로 보여요.
            </p>
          </>
        )}
      </div>
    </section>
  );
}
