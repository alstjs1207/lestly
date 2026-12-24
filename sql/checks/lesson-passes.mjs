import assert from "node:assert/strict";

export async function checkLessonPasses({
  db,
  check,
  asRole,
  blocked,
  orgA,
  orgB,
  adminA,
  studentA,
  managedStudent,
  source,
}) {
  const before = (
    await db.query(
      "SELECT to_jsonb(s) row FROM schedules s ORDER BY schedule_id",
    )
  ).rows;
  await db.exec(source);
  const after = (
    await db.query(
      "SELECT to_jsonb(s)-'lesson_pass_id'-'booking_entitlement_mode' row FROM schedules s ORDER BY schedule_id",
    )
  ).rows;
  assert.deepEqual(after, before);
  let serial = 10;
  async function fixture(credits = 10, offset = 2) {
    await asRole("postgres");
    const day = (
      await db.query(
        "SELECT ((now() AT TIME ZONE 'Asia/Seoul')::date+$1::int)::text AS day",
        [offset],
      )
    ).rows[0].day;
    const ends = (await db.query("SELECT ($1::date+60)::text AS d", [day]))
      .rows[0].d;
    await db.exec(
      "UPDATE programs SET weekly_starts=NULL,duration_minutes=60,booking_duration_minutes=ARRAY[60],max_capacity=100 WHERE program_id=1",
    );
    await asRole("authenticated", adminA);
    await db.query("SELECT set_program_entitlement_mode($1,1,'lesson_pass')", [
      orgA,
    ]);
    const key = () =>
      `90000000-0000-4000-8000-${String(serial++).padStart(12, "0")}`;
    const values = {
      student_ids: [studentA],
      name: "횟수권",
      credits,
      starts_on: day,
      expires_on: ends,
      program_ids: [1],
      reason: "외부결제",
    };
    const issue = async (changes = {}) =>
      (
        await db.query("SELECT issue_lesson_passes($1,$2,$3) result", [
          orgA,
          key(),
          { ...values, ...changes },
        ])
      ).rows[0].result[0];
    const id = await issue();
    const list = async () =>
      (
        await db.query("SELECT get_lesson_passes($1,$2) result", [
          orgA,
          studentA,
        ])
      ).rows[0].result;
    const book = async (time = "09:00", student = studentA) => {
      await db.query(
        "SELECT create_admin_pass_booking_batch($1,1,$2,$3,$4,60,false,false)",
        [orgA, [student], day, [time]],
      );
      return (
        await db.query(
          "SELECT schedule_id id FROM schedules WHERE organization_id=$1 AND student_id=$2 AND start_time=($3::date+$4::time) AT TIME ZONE 'Asia/Seoul'",
          [orgA, student, day, time],
        )
      ).rows[0].id;
    };
    return { day, ends, key, values, issue, id, list, book };
  }
  await check(
    "manual lesson passes: issue, atomic debit, cancellation and tenant boundaries",
    async () => {
      const day = (
        await db.query(
          "SELECT ((now() AT TIME ZONE 'Asia/Seoul')::date+2)::text AS day",
        )
      ).rows[0].day;
      await db.exec(
        "UPDATE programs SET weekly_starts=NULL,duration_minutes=60,booking_duration_minutes=ARRAY[60],max_capacity=100 WHERE program_id=1",
      );
      await asRole("authenticated", adminA);
      await db.query(
        "SELECT set_program_entitlement_mode($1,1,'lesson_pass')",
        [orgA],
      );
      const values = {
        student_ids: [studentA],
        name: "2회권",
        credits: 2,
        starts_on: day,
        expires_on: day,
        program_ids: [1],
        reason: "외부 결제",
        internal_note: "PRIVATE",
      };
      const issue = "SELECT issue_lesson_passes($1,$2,$3) result";
      const key = "90000000-0000-4000-8000-000000000001";
      const id = (await db.query(issue, [orgA, key, values])).rows[0].result[0];
      assert.deepEqual(
        (await db.query(issue, [orgA, key, values])).rows[0].result,
        [id],
      );
      await blocked(
        issue,
        [orgA, key, { ...values, credits: 3 }],
        /request_conflict/,
      );
      await asRole("authenticated", studentA);
      await blocked(
        issue,
        [orgA, "90000000-0000-4000-8000-000000000002", values],
        /not_authorized/,
      );
      await blocked("SELECT * FROM lesson_passes", [], /permission denied/);
      await blocked(
        "SELECT lesson_pass_remaining($1)",
        [id],
        /permission denied/,
      );
      await blocked("SELECT get_lesson_passes($1)", [orgB], /not_authorized/);
      let view = (await db.query("SELECT get_lesson_passes($1) result", [orgA]))
        .rows[0].result;
      assert.equal(view[0].remaining, 2);
      assert.equal(view[0].internal_note, undefined);
      const book = "SELECT book_student_schedule($1,1,$2,$3) id";
      const a = (
        await db.query(book, [
          orgA,
          day + "T09:00:00+09:00",
          day + "T10:00:00+09:00",
        ])
      ).rows[0].id;
      await db.query(book, [
        orgA,
        day + "T12:00:00+09:00",
        day + "T13:00:00+09:00",
      ]);
      await blocked(
        book,
        [orgA, day + "T15:00:00+09:00", day + "T16:00:00+09:00"],
        /lesson_pass_unavailable/,
      );
      await blocked(
        "DELETE FROM schedules WHERE schedule_id=$1",
        [a],
        /cancel_rpc_required/,
      );
      assert.equal(
        (
          await db.query("SELECT cancel_lesson_schedule($1,$2) result", [
            orgA,
            a,
          ])
        ).rows[0].result.cancelled,
        1,
      );
      assert.equal(
        (
          await db.query("SELECT cancel_lesson_schedule($1,$2) result", [
            orgA,
            a,
          ])
        ).rows[0].result.cancelled,
        0,
      );
      view = (await db.query("SELECT get_lesson_passes($1) result", [orgA]))
        .rows[0].result;
      assert.equal(view[0].remaining, 1);
      assert.equal(view[0].reserved, 1);
      const history = (
        await db.query("SELECT get_lesson_pass_history($1,$2) result", [
          orgA,
          id,
        ])
      ).rows[0].result;
      assert.equal(history.filter((e) => e.kind === "REFUND").length, 1);
      assert.ok(
        history.every(
          (e) => e.internal_note === undefined && e.reason === undefined,
        ),
      );
      await asRole("authenticated", adminA);
      await blocked(
        "SELECT create_admin_pass_booking_batch($1,1,$2,$3,ARRAY[time '15:00',time '18:00'],60,true,false,NULL,2)",
        [orgA, [studentA], day],
        /lesson_pass_unavailable/,
      );
      assert.equal(
        (
          await db.query("SELECT get_lesson_passes($1,$2) result", [
            orgA,
            studentA,
          ])
        ).rows[0].result[0].remaining,
        1,
      );
      await blocked(
        "SELECT issue_lesson_passes($1,$2,$3)",
        [orgB, "90000000-0000-4000-8000-000000000003", values],
        /not_authorized/,
      );
    },
  );
  await check(
    "lesson passes: profile dates optional, legacy preservation and class mode snapshots",
    async () => {
      const f = await fixture();
      const a = await f.book();
      await db.query(
        "SELECT set_program_entitlement_mode($1,1,'course_period')",
        [orgA],
      );
      assert.equal(
        (
          await db.query(
            "SELECT booking_entitlement_mode mode FROM schedules WHERE schedule_id=$1",
            [a],
          )
        ).rows[0].mode,
        "lesson_pass",
      );
      await db.query("SELECT cancel_lesson_schedule($1,$2)", [orgA, a]);
      assert.equal((await f.list())[0].remaining, 10);
      await asRole("postgres");
      await db.query(
        "UPDATE profiles SET class_start_date=NULL,class_end_date=NULL WHERE profile_id=$1",
        [studentA],
      );
      await asRole("authenticated", adminA);
      await db.query(
        "SELECT set_program_entitlement_mode($1,1,'lesson_pass')",
        [orgA],
      );
      await f.book("12:00");
      assert.equal((await f.list())[0].remaining, 9);
      await blocked(
        "SELECT * FROM get_student_program_booking_availability($1,1,$2,60)",
        [orgA, f.day],
        /not_authorized/,
      );
      await asRole("authenticated", studentA);
      const slots = (
        await db.query(
          "SELECT * FROM get_student_program_booking_availability($1,1,$2,60)",
          [orgA, f.day],
        )
      ).rows;
      assert.ok(slots.some((s) => s.available));
    },
  );
  await check(
    "lesson passes: all times are allocated chronologically and repeats roll back as one request",
    async () => {
      const f = await fixture(1);
      const shortEnd = f.day;
      await f.issue({ credits: 1, expires_on: shortEnd, name: "먼저 만료" });
      await db.query(
        "SELECT create_admin_pass_booking_batch($1,1,$2,$3,ARRAY[time '09:00',time '12:00'],60,true,false,NULL,2)",
        [orgA, [studentA], f.day],
      );
      const rows = (
        await db.query(
          "SELECT lesson_pass_id FROM schedules WHERE organization_id=$1 AND student_id=$2 AND start_time>=($3::date::timestamp AT TIME ZONE 'Asia/Seoul') ORDER BY start_time",
          [orgA, studentA, f.day],
        )
      ).rows;
      assert.equal(rows.length, 2);
      const passes = await f.list();
      assert.equal(rows[0].lesson_pass_id, passes[0].pass_id);
      assert.equal(rows[1].lesson_pass_id, f.id);
      await blocked(
        "SELECT create_admin_pass_booking_batch($1,1,$2,$3,ARRAY[time '15:00'],60,true,false,NULL,2)",
        [orgA, [studentA, managedStudent], f.day],
        /lesson_pass_unavailable/,
      );
      assert.equal(
        (await f.list()).reduce((n, p) => n + p.remaining, 0),
        0,
      );
    },
  );
  await check(
    "lesson passes: late member cancellation keeps debit, company cancellation refunds and override needs a reason",
    async () => {
      const f = await fixture(3);
      await asRole("postgres");
      await db.query(
        'INSERT INTO settings(organization_id,setting_key,setting_value) VALUES($1,\'cancellation_policy\',\'{"mode":"hours_before","hours":720}\') ON CONFLICT(organization_id,setting_key) DO UPDATE SET setting_value=excluded.setting_value',
        [orgA],
      );
      await asRole("authenticated", adminA);
      const a = await f.book("09:00"),
        b = await f.book("12:00"),
        c = await f.book("15:00");
      await asRole("authenticated", studentA);
      await blocked(
        "SELECT cancel_lesson_schedule($1,$2)",
        [orgA, a],
        /cancellation_not_allowed/,
      );
      await asRole("authenticated", adminA);
      await db.query("SELECT cancel_lesson_schedule($1,$2)", [orgA, a]);
      assert.equal((await f.list())[0].remaining, 0);
      const keptHistory = (
        await db.query("SELECT get_lesson_pass_history($1,$2) result", [
          orgA,
          f.id,
        ])
      ).rows[0].result;
      const cancellation = keptHistory.filter((e) => e.kind === "CANCEL");
      assert.equal(cancellation.length, 1);
      assert.equal(cancellation[0].delta, 0);
      assert.equal(cancellation[0].schedule.schedule_id, a);
      assert.equal(cancellation[0].allocation_closed, true);
      await asRole("authenticated", studentA);
      const publicHistory = (
        await db.query("SELECT get_lesson_pass_history($1,$2) result", [
          orgA,
          f.id,
        ])
      ).rows[0].result;
      assert.ok(
        publicHistory.some((e) => e.kind === "CANCEL" && e.delta === 0),
      );
      assert.ok(
        publicHistory.every(
          (e) =>
            e.reason === undefined &&
            e.internal_note === undefined &&
            e.actor_id === undefined,
        ),
      );
      await asRole("authenticated", adminA);
      await db.query("SELECT cancel_lesson_schedule($1,$2)", [orgA, a]);
      assert.equal(
        (
          await db.query("SELECT get_lesson_pass_history($1,$2) result", [
            orgA,
            f.id,
          ])
        ).rows[0].result.filter((e) => e.kind === "CANCEL").length,
        1,
      );
      await blocked(
        "SELECT cancel_lesson_schedule($1,$2,'single','member',true)",
        [orgA, b],
        /reason_required/,
      );
      await db.query(
        "SELECT cancel_lesson_schedule($1,$2,'single','member',true,'예외 보상')",
        [orgA, b],
      );
      await db.query(
        "SELECT cancel_lesson_schedule($1,$2,'single','company')",
        [orgA, c],
      );
      assert.equal((await f.list())[0].remaining, 2);
      assert.equal((await f.list())[0].used, 1);
    },
  );
  await check(
    "lesson passes: adjustment, immutable audit, fresh revoke confirmation and request idempotency",
    async () => {
      const f = await fixture(2);
      const a = await f.book();
      let p = (await f.list())[0];
      await blocked(
        "SELECT manage_lesson_pass($1,$2,$3,$4,$5)",
        [
          orgA,
          f.id,
          p.version,
          f.key(),
          { operation: "adjust", delta: -2, reason: "정정" },
        ],
        /invalid_adjustment/,
      );
      const impact = (
        await db.query("SELECT lesson_pass_impact($1,$2) result", [orgA, f.id])
      ).rows[0].result;
      await f.book("12:00");
      p = (await f.list())[0];
      await blocked(
        "SELECT manage_lesson_pass($1,$2,$3,$4,$5)",
        [
          orgA,
          f.id,
          p.version,
          f.key(),
          {
            operation: "revoke",
            reason: "발급 오류",
            confirmation: impact.token,
          },
        ],
        /confirmation_required/,
      );
      const latest = (
        await db.query("SELECT lesson_pass_impact($1,$2) result", [orgA, f.id])
      ).rows[0].result;
      const values = {
        operation: "revoke",
        reason: "발급 오류",
        confirmation: latest.token,
      };
      const key = f.key();
      const result = await db.query(
        "SELECT manage_lesson_pass($1,$2,$3,$4,$5) result",
        [orgA, f.id, p.version, key, values],
      );
      assert.deepEqual(
        (
          await db.query("SELECT manage_lesson_pass($1,$2,$3,$4,$5) result", [
            orgA,
            f.id,
            p.version,
            key,
            values,
          ])
        ).rows,
        result.rows,
      );
      p = (await f.list())[0];
      assert.equal(p.remaining, 2);
      assert.ok(p.cancelled_at);
      await blocked(
        "SELECT create_admin_pass_booking_batch($1,1,$2,$3,ARRAY[time '15:00'],60,false,false)",
        [orgA, [studentA], f.day],
        /unavailable/,
      );
      await asRole("postgres");
      await blocked(
        "DELETE FROM lesson_pass_events WHERE pass_id=$1",
        [f.id],
        /immutable/,
      );
      assert.equal(
        (
          await db.query(
            "SELECT count(*)::int n FROM lesson_pass_allocations WHERE pass_id=$1",
            [f.id],
          )
        ).rows[0].n,
        2,
      );
    },
  );
  await check(
    "lesson passes: absence does not refund, explicit refund and attendance recharge stay atomic",
    async () => {
      const f = await fixture(1, -1);
      await asRole("postgres");
      const a = (
        await db.query(
          "INSERT INTO schedules(organization_id,student_id,program_id,start_time,end_time) VALUES($1,$2,1,now()-interval '2 hours',now()-interval '1 hour') RETURNING schedule_id",
          [orgA, studentA],
        )
      ).rows[0].schedule_id;
      await asRole("authenticated", adminA);
      await db.query("SELECT save_attendance($1,$2)", [
        orgA,
        [{ schedule_id: a, version: 0, status: "ABSENT" }],
      ]);
      assert.equal((await f.list())[0].remaining, 0);
      await db.query("SELECT refund_lesson_attendance($1,$2,'예외 복원',1)", [
        orgA,
        a,
      ]);
      assert.equal((await f.list())[0].remaining, 1);
      await blocked(
        "SELECT save_attendance($1,$2)",
        [orgA, [{ schedule_id: a, version: 1, status: "PRESENT" }]],
        /recharge_confirmation_required/,
      );
      await db.query(
        "SELECT create_admin_pass_booking_batch($1,1,$2,(now() AT TIME ZONE 'Asia/Seoul')::date+1,ARRAY[time '09:00'],60,false,false)",
        [orgA, [studentA]],
      );
      await blocked(
        "SELECT save_attendance_with_passes($1,$2,true)",
        [orgA, [{ schedule_id: a, version: 1, status: "PRESENT" }]],
        /unavailable/,
      );
      assert.equal(
        (
          await db.query(
            "SELECT attendance_status FROM schedules WHERE schedule_id=$1",
            [a],
          )
        ).rows[0].attendance_status,
        "ABSENT",
      );
      const future = (
        await db.query(
          "SELECT schedule_id FROM schedules WHERE lesson_pass_id=$1 AND start_time>now() ORDER BY start_time LIMIT 1",
          [f.id],
        )
      ).rows[0].schedule_id;
      await db.query(
        "SELECT cancel_lesson_schedule($1,$2,'single','company')",
        [orgA, future],
      );
      await db.query("SELECT save_attendance_with_passes($1,$2,true)", [
        orgA,
        [{ schedule_id: a, version: 1, status: "PRESENT" }],
      ]);
      assert.equal((await f.list())[0].remaining, 0);
      await db.query(
        "SELECT refund_lesson_attendance($1,$2,'업체 사유 보상',2)",
        [orgA, a],
      );
      assert.equal((await f.list())[0].remaining, 1);
      assert.equal(
        (
          await db.query(
            "SELECT attendance_status FROM schedules WHERE schedule_id=$1",
            [a],
          )
        ).rows[0].attendance_status,
        "PRESENT",
      );
      await db.query("SELECT save_attendance_with_passes($1,$2,true)", [
        orgA,
        [{ schedule_id: a, version: 1, status: "PRESENT" }],
      ]);
      assert.equal((await f.list())[0].remaining, 1);
    },
  );
  await check(
    "lesson passes: profile period shortening leaves pass reservations; graduation refunds and never restores bookings",
    async () => {
      const f = await fixture(2);
      const a = await f.book();
      await asRole("postgres");
      await db.query(
        "UPDATE profiles SET class_start_date=$1::date-30,class_end_date=$1::date-1 WHERE profile_id=$2",
        [f.day, studentA],
      );
      assert.equal(
        (
          await db.query(
            "SELECT count(*)::int n FROM schedules WHERE schedule_id=$1",
            [a],
          )
        ).rows[0].n,
        1,
      );
      await db.query(
        "UPDATE organization_members SET state='GRADUATE' WHERE organization_id=$1 AND profile_id=$2",
        [orgA, studentA],
      );
      await asRole("authenticated", adminA);
      assert.equal((await f.list())[0].remaining, 2);
      await asRole("authenticated", studentA);
      assert.equal((await f.list())[0].remaining, 2);
      await asRole("postgres");
      await db.query(
        "UPDATE organization_members SET state='NORMAL' WHERE organization_id=$1 AND profile_id=$2",
        [orgA, studentA],
      );
      assert.equal(
        (
          await db.query(
            "SELECT count(*)::int n FROM schedules WHERE schedule_id=$1",
            [a],
          )
        ).rows[0].n,
        0,
      );
    },
  );
  await check(
    "lesson passes: move retains allocation; reassignment failure restores original owner and debit",
    async () => {
      const f = await fixture(1);
      const a = await f.book();
      const rows = [
        {
          schedule_id: a,
          start_time: f.day + "T12:00:00+09:00",
          end_time: f.day + "T13:00:00+09:00",
        },
      ];
      await db.query("SELECT update_admin_schedule_batch($1,$2,1,$3)", [
        orgA,
        studentA,
        rows,
      ]);
      assert.equal((await f.list())[0].remaining, 0);
      await blocked(
        "SELECT update_admin_schedule_batch($1,$2,1,$3)",
        [orgA, managedStudent, rows],
        /lesson_pass_unavailable/,
      );
      await asRole("postgres");
      assert.equal(
        (
          await db.query(
            "SELECT student_id FROM schedules WHERE schedule_id=$1",
            [a],
          )
        ).rows[0].student_id,
        studentA,
      );
      assert.equal(
        (
          await db.query(
            "SELECT count(*)::int n FROM lesson_pass_allocations WHERE schedule_id=$1",
            [a],
          )
        ).rows[0].n,
        1,
      );
      await asRole("authenticated", adminA);
      const other = await f.issue({ student_ids: [managedStudent] });
      await db.query("SELECT update_admin_schedule_batch($1,$2,1,$3)", [
        orgA,
        managedStudent,
        rows,
      ]);
      assert.equal((await f.list())[0].remaining, 1);
      const target = (
        await db.query("SELECT get_lesson_passes($1,$2) result", [
          orgA,
          managedStudent,
        ])
      ).rows[0].result.find((p) => p.pass_id === other);
      assert.equal(target.remaining, 0);
    },
  );
  await check(
    "lesson passes: shortening cancels future allocations; template edits and expired refunds preserve original conditions",
    async () => {
      const f = await fixture(3);
      const a = await f.book();
      await db.query(
        "SELECT create_admin_pass_booking_batch($1,1,$2,$3,ARRAY[time '12:00'],60,true,false,NULL,2)",
        [orgA, [studentA], f.day],
      );
      const end = f.day;
      const impact = (
        await db.query("SELECT lesson_pass_impact($1,$2,$3) result", [
          orgA,
          f.id,
          end,
        ])
      ).rows[0].result;
      assert.equal(impact.cancel_count, 1);
      const p = (await f.list())[0];
      await db.query("SELECT manage_lesson_pass($1,$2,$3,$4,$5)", [
        orgA,
        f.id,
        p.version,
        f.key(),
        {
          operation: "shorten",
          expires_on: end,
          reason: "기간 정정",
          confirmation: impact.token,
        },
      ]);
      assert.equal((await f.list())[0].expires_on, end);
      assert.equal((await f.list())[0].remaining, 1);
      await asRole("postgres");
      await db.query(
        "UPDATE lesson_passes SET starts_on=(now() AT TIME ZONE 'Asia/Seoul')::date-3,expires_on=(now() AT TIME ZONE 'Asia/Seoul')::date-1 WHERE pass_id=$1",
        [f.id],
      );
      await asRole("authenticated", adminA);
      await db.query(
        "SELECT cancel_lesson_schedule($1,$2,'single','company')",
        [orgA, a],
      );
      assert.equal((await f.list())[0].remaining, 2);
      assert.equal((await f.list())[0].usable, false);
      const expired = (await f.list())[0];
      await db.query("SELECT manage_lesson_pass($1,$2,$3,$4,$5)", [
        orgA,
        f.id,
        expired.version,
        f.key(),
        { operation: "extend", expires_on: f.ends, reason: "보상 연장" },
      ]);
      assert.equal((await f.list())[0].usable, true);
      assert.equal(
        (
          await db.query(
            "SELECT count(*)::int n FROM schedules WHERE schedule_id=$1",
            [a],
          )
        ).rows[0].n,
        0,
      );
      const template = {
        name: "기본 양식",
        credits: 5,
        valid_months: 3,
        program_ids: [1],
      };
      const tid = (
        await db.query("SELECT save_lesson_pass_template($1,$2) id", [
          orgA,
          template,
        ])
      ).rows[0].id;
      const issued = await f.issue({ template_id: tid });
      await db.query("SELECT save_lesson_pass_template($1,$2,$3,0)", [
        orgA,
        { ...template, credits: 8, archived: true },
        tid,
      ]);
      const copy = (await f.list()).find((p) => p.pass_id === issued);
      assert.equal(copy.initial_credits, 5);
      assert.equal(copy.name, "기본 양식");
    },
  );
  await check(
    "lesson passes: explicit selection and booking retries never debit a different pass",
    async () => {
      const f = await fixture(1);
      const other = await f.issue({ credits: 1 });
      await asRole("authenticated", studentA);
      const book =
        'SELECT book_student_lesson_schedule($1,1,$2,$3,\'{"mode":"previous_day"}\',false,$4,$5) id';
      const args = [
        orgA,
        f.day + "T09:00:00+09:00",
        f.day + "T10:00:00+09:00",
        other,
        f.key(),
      ];
      const first = await db.query(book, args);
      assert.deepEqual((await db.query(book, args)).rows, first.rows);
      await blocked(
        book,
        [
          orgA,
          f.day + "T12:00:00+09:00",
          f.day + "T13:00:00+09:00",
          other,
          f.key(),
        ],
        /unavailable/,
      );
      const list = await f.list();
      assert.equal(list.find((p) => p.pass_id === f.id).remaining, 1);
      assert.equal(list.find((p) => p.pass_id === other).remaining, 0);
      await asRole("authenticated", adminA);
      await db.query(
        "SELECT update_admin_lesson_schedule_batch($1,$2,1,$3,$4)",
        [
          orgA,
          studentA,
          [
            {
              schedule_id: first.rows[0].id,
              start_time: f.day + "T12:00:00+09:00",
              end_time: f.day + "T13:00:00+09:00",
            },
          ],
          f.id,
        ],
      );
      const swapped = await f.list();
      assert.equal(swapped.find((p) => p.pass_id === f.id).remaining, 0);
      assert.equal(swapped.find((p) => p.pass_id === other).remaining, 1);
    },
  );
  await check(
    "lesson passes: multi-row direct admin inserts cannot overspend the last credit",
    async () => {
      const f = await fixture(1);
      await blocked(
        "INSERT INTO schedules(organization_id,student_id,program_id,start_time,end_time) SELECT $1,$2,1,($3::date+t) AT TIME ZONE 'Asia/Seoul',($3::date+t+interval '1 hour') AT TIME ZONE 'Asia/Seoul' FROM unnest(ARRAY[time '09:00',time '12:00']) t",
        [orgA, studentA, f.day],
        /unavailable/,
      );
      assert.equal((await f.list())[0].remaining, 1);
    },
  );
  await check(
    "lesson passes: final schema preserves period booking, saved cancellation rules and legacy moves",
    async () => {
      const f = await fixture(1);
      await asRole("postgres");
      await db.query(
        "UPDATE profiles SET class_start_date=$1::date,class_end_date=$1::date+30 WHERE profile_id=$2",
        [f.day, studentA],
      );
      await asRole("authenticated", adminA);
      await db.query(
        "SELECT set_program_entitlement_mode($1,1,'course_period')",
        [orgA],
      );
      await db.query(
        "SELECT create_admin_booking_batch($1,1,$2,$3,ARRAY[time '09:00'],60,false,false)",
        [orgA, [studentA], f.day],
      );
      const a = (
        await db.query(
          "SELECT schedule_id id,cancellation_policy policy FROM schedules WHERE student_id=$1 AND start_time=($2::date+time '09:00') AT TIME ZONE 'Asia/Seoul'",
          [studentA, f.day],
        )
      ).rows[0];
      assert.equal((await f.list())[0].remaining, 1);
      await db.query(
        "SELECT set_program_entitlement_mode($1,1,'lesson_pass')",
        [orgA],
      );
      await db.query("SELECT update_admin_schedule_batch($1,$2,1,$3)", [
        orgA,
        studentA,
        [
          {
            schedule_id: a.id,
            start_time: f.day + "T12:00:00+09:00",
            end_time: f.day + "T13:00:00+09:00",
          },
        ],
      ]);
      const moved = (
        await db.query(
          "SELECT booking_entitlement_mode mode,lesson_pass_id,cancellation_policy FROM schedules WHERE schedule_id=$1",
          [a.id],
        )
      ).rows[0];
      assert.equal(moved.mode, "course_period");
      assert.equal(moved.lesson_pass_id, null);
      assert.deepEqual(moved.cancellation_policy, a.policy);
      await asRole("authenticated", studentA);
      assert.equal(
        (
          await db.query(
            "DELETE FROM schedules WHERE schedule_id=$1 RETURNING schedule_id",
            [a.id],
          )
        ).rows.length,
        1,
      );
      assert.equal((await f.list())[0].remaining, 1);
    },
  );
  await check(
    "lesson passes: two times over five weeks debit exactly ten and preserve surviving series after root cancellation",
    async () => {
      const f = await fixture(10);
      await db.query(
        "SELECT create_admin_pass_booking_batch($1,1,$2,$3,ARRAY[time '09:00',time '12:00'],60,true,false,NULL,10)",
        [orgA, [studentA], f.day],
      );
      assert.equal((await f.list())[0].remaining, 0);
      assert.equal((await f.list())[0].reserved, 10);
      const seriesHistory = (
        await db.query("SELECT get_lesson_pass_history($1,$2) result", [
          orgA,
          f.id,
        ])
      ).rows[0].result;
      const seriesDebits = seriesHistory.filter((e) => e.kind === "DEBIT");
      assert.equal(seriesDebits.length, 10);
      assert.ok(seriesDebits.every((e) => e.booking_group));
      assert.equal(new Set(seriesDebits.map((e) => e.booking_group)).size, 2);
      const root = (
        await db.query(
          "SELECT schedule_id id FROM schedules WHERE lesson_pass_id=$1 AND rrule IS NOT NULL ORDER BY start_time LIMIT 1",
          [f.id],
        )
      ).rows[0].id;
      await db.query("SELECT cancel_lesson_schedule($1,$2)", [orgA, root]);
      assert.equal((await f.list())[0].remaining, 1);
      const child = (
        await db.query(
          "SELECT schedule_id id FROM schedules WHERE parent_schedule_id=$1 ORDER BY start_time LIMIT 1",
          [root],
        )
      ).rows[0].id;
      await db.query(
        "SELECT cancel_lesson_schedule($1,$2,'future','company')",
        [orgA, child],
      );
      assert.equal((await f.list())[0].remaining, 5);
      assert.equal((await f.list())[0].reserved, 5);
    },
  );
  await check(
    "lesson passes: inclusive KST dates permit a final-day overnight lesson but reject adjacent dates",
    async () => {
      const f = await fixture(1);
      const p = (await f.list())[0];
      const impact = (
        await db.query("SELECT lesson_pass_impact($1,$2,$3) result", [
          orgA,
          f.id,
          f.day,
        ])
      ).rows[0].result;
      await db.query("SELECT manage_lesson_pass($1,$2,$3,$4,$5)", [
        orgA,
        f.id,
        p.version,
        f.key(),
        {
          operation: "shorten",
          expires_on: f.day,
          reason: "단일일 이용",
          confirmation: impact.token,
        },
      ]);
      await blocked(
        "SELECT create_admin_pass_booking_batch($1,1,$2,$3::date-1,ARRAY[time '23:00'],60,false,false)",
        [orgA, [studentA], f.day],
        /unavailable/,
      );
      await blocked(
        "SELECT create_admin_pass_booking_batch($1,1,$2,$3::date+1,ARRAY[time '00:00'],60,false,false)",
        [orgA, [studentA], f.day],
        /unavailable/,
      );
      await f.book("23:30");
      assert.equal((await f.list())[0].remaining, 0);
    },
  );
}
