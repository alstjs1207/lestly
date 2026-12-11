import assert from "node:assert/strict";

export async function checkClassSessions({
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
  const schedules = () =>
    db.query("SELECT to_jsonb(s) row FROM schedules s ORDER BY schedule_id");
  const before = (await schedules()).rows;
  await db.exec(source);
  assert.deepEqual((await schedules()).rows, before);
  await check(
    "class timetable, atomic weekly batches, empty sessions and legacy roster",
    async () => {
      const {
        rows: [{ day, dow }],
      } = await db.query(
        "SELECT d::text AS day,extract(dow FROM d)::int dow FROM (SELECT (now() AT TIME ZONE 'Asia/Seoul')::date+1 d) q",
      );
      await db.query(
        "UPDATE profiles SET class_start_date=$1::date,class_end_date=$1::date+8 WHERE profile_id=ANY($2::uuid[])",
        [day, [studentA, managedStudent]],
      );
      await db.query(
        "UPDATE programs SET duration_minutes=60,booking_duration_minutes=ARRAY[60],max_capacity=2,weekly_starts=$1 WHERE program_id=1",
        [[dow + "@06:13", dow + "@07:13"]],
      );
      const session = "SELECT * FROM admin_class_sessions($1,$2,1)";
      const batch =
        "SELECT create_admin_booking_batch($1,1,$2,$3,$4,60,$5,true)";
      const roster = "SELECT * FROM admin_class_sessions($1,$2,1,$3,$4)";
      await asRole("authenticated", studentA);
      await blocked(session, [orgA, day], /not_authorized/);
      await blocked(
        batch,
        [orgA, [studentA], day, ["06:13"], false],
        /not_authorized/,
      );
      const avail = await db.query(
        "SELECT to_char(start_time AT TIME ZONE 'Asia/Seoul','HH24:MI') t FROM get_student_program_booking_availability($1,1,$2,60)",
        [orgA, day],
      );
      assert.deepEqual(
        avail.rows.map((r) => r.t),
        ["06:13", "07:13"],
      );
      const start = day + "T06:13:00+09:00",
        end = day + "T07:13:00+09:00";
      await blocked(
        "SELECT book_student_schedule($1,1,$2::timestamptz+interval '2 minutes',$3::timestamptz+interval '2 minutes')",
        [orgA, start, end],
        /time_not_allowed/,
      );
      await db.query("SELECT book_student_schedule($1,1,$2,$3)", [
        orgA,
        start,
        end,
      ]);
      await asRole("authenticated", adminA);
      await blocked(session, [orgB, day], /not_authorized/);
      await blocked(
        batch,
        [orgA, [managedStudent, studentA], day, ["07:13", "06:13"], true],
        /student_conflict/,
      );
      assert.deepEqual(
        (await db.query(session, [orgA, day])).rows.map((r) => r.booked),
        [1, 0],
      );
      await db.query(batch, [
        orgA,
        [managedStudent],
        day,
        ["06:13", "07:13"],
        true,
      ]);
      assert.equal(
        (
          await db.query(
            "SELECT count(*)::int n FROM schedules WHERE student_id=$1 AND program_id=1 AND start_time>now()",
            [managedStudent],
          )
        ).rows[0].n,
        4,
      );
      const result = (await db.query(roster, [orgA, day, start, end])).rows[0];
      assert.equal(result.roster.length, 2);
      assert.equal(result.remaining, 0);
      assert.deepEqual(result.candidates, []);
      const next = (
        await db.query(roster, [orgA, day, end, day + "T08:13:00+09:00"])
      ).rows[0];
      assert.ok(next.candidates.some((r) => r.id === studentA));
      // The first student fits; the second already occupies the slot.
      await blocked(
        batch,
        [orgA, [studentA, managedStudent], day, ["07:13"], false],
        /student_conflict|capacity_exceeded/,
      );
      const afterFailure = (
        await db.query(roster, [orgA, day, end, day + "T08:13:00+09:00"])
      ).rows[0];
      assert.equal(afterFailure.booked, 1);
      // Operators can register a short off-grid make-up lesson.
      await db.query(
        "SELECT create_admin_booking_batch($1,1,$2,$3,ARRAY[time '09:27'],35,false,false)",
        [orgA, [studentA], day],
      );
      const makeup = (
        await db.query(roster, [
          orgA,
          day,
          day + "T09:27:00+09:00",
          day + "T10:02:00+09:00",
        ])
      ).rows[0];
      assert.equal(makeup.regular, false);
      assert.equal(makeup.booked, 1);
      const saved = (await schedules()).rows;
      await db.query(
        "UPDATE programs SET weekly_starts='{}' WHERE program_id=1",
      );
      assert.deepEqual((await schedules()).rows, saved);
      assert.equal(
        (await db.query(roster, [orgA, day, start, end])).rows[0].regular,
        false,
      );
      await blocked(
        batch,
        [orgA, [studentA], day, ["07:13"], false],
        /time_not_allowed/,
      );
    },
  );
}
