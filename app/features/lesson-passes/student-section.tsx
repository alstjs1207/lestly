import "./lesson-passes.css";

import type { LessonPassSummary } from "./types";

import { Link } from "react-router";

import { PassBadge, PassCredits } from "./components";

export function StudentPassSection({
  passes,
  studentId,
  today,
  canIssue,
}: {
  passes: LessonPassSummary[];
  studentId: string;
  today: string;
  canIssue: boolean;
}) {
  return (
    <section className="lp-student-section">
      <div className="lp-between">
        <h2>수강권</h2>
        {canIssue && (
          <Link
            className="btn primary sm"
            to={`/admin/lesson-passes/new?student_id=${studentId}`}
          >
            수강권 발급
          </Link>
        )}
      </div>
      {passes.length === 0 ? (
        <p className="help">
          발급한 수강권이 없어요. 수강권 클래스를 예약하려면 먼저 발급해 주세요.
        </p>
      ) : (
        passes.map((p) => (
          <div className="lp-card" key={p.pass_id}>
            <Link to={`/admin/lesson-passes/${p.pass_id}`}>
              <div>
                <b>{p.name}</b>
                <small>
                  {p.starts_on} ~ {p.expires_on}
                </small>
              </div>
              <PassBadge pass={p} today={today} />
            </Link>
            <PassCredits pass={p} />
          </div>
        ))
      )}
    </section>
  );
}
