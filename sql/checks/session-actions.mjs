import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

export async function checkSessionActions({
  db,
  check,
  asRole,
  blocked,
  orgA,
  orgB,
  adminA,
  adminB,
  studentA,
  managedStudent,
  source,
}) {
  const query = async (sql, ...args) => (await db.query(sql, args)).rows;
  const schedules = () =>
    query("select to_jsonb(s) row from schedules s order by schedule_id");
  const before = await schedules();
  await db.exec(source);
  assert.deepEqual(await schedules(), before);
  const { day, dow } = (
    await query(
      "select d::text as day,extract(dow from d)::int as dow from (select (now() at time zone 'Asia/Seoul')::date+2 d) t",
    )
  )[0];
  const at = (t) => day + "T" + t + ":00+09:00";
  const base = { program: 1, start: at("13:00"), end: at("14:00") };
  const move = {
    ...base,
    action: "move_all",
    close: true,
    destination: at("14:00"),
  };
  const suspend = { ...base, action: "suspend", note: "private" };
  const reopen = { ...base, action: "reopen" };
  const rpc = "select manage_session($1,$2,$3,$4) value";
  const run = async (input, token = null, key = null) =>
    (await query(rpc, orgA, input, token, key))[0].value;
  const apply = async (input) =>
    run(input, (await run(input)).token, randomUUID());
  const closures = async () =>
    (await query("select get_session_closures($1,$2,$2) value", orgA, day))[0]
      .value;
  const admin = () => asRole("authenticated", adminA);
  const book =
    "SELECT create_admin_booking_batch($1,1,$2,$3,ARRAY[time '13:00'],60,false,true)";
  const roster = () =>
    query(
      "select schedule_id id,student_id, start_time,cancellation_policy from schedules where organization_id=$1 and program_id=1 and start_time=$2 order by schedule_id",
      orgA,
      base.start,
    );
  async function setup(students = [studentA, managedStudent]) {
    await asRole("postgres");
    await query(
      "update profiles set class_start_date=$1::date-1,class_end_date=$1::date+30 where profile_id=any($2::uuid[])",
      day,
      [studentA, managedStudent],
    );
    await query(
      "update programs set weekly_starts=$1,duration_minutes=60,booking_duration_minutes=ARRAY[30,60,120],max_capacity=2 where program_id=1",
      [dow + "@13:00", dow + "@14:00", dow + "@15:00"],
    );
    await admin();
    if (students.length) await query(book, orgA, students, day);
  }
  await check(
    "session management is tenant guarded and rejects invalid scopes",
    async () => {
      await setup();
      for (const id of [adminB, studentA]) {
        await asRole("authenticated", id);
        await blocked(rpc, [orgA, move, null, null], /not_authorized/);
        await blocked(
          "select get_session_closures($1,$2,$2)",
          [orgA, day],
          /not_authorized/,
        );
        await blocked("select * from session_actions", [], /permission denied/);
      }
      await admin();
      for (const input of [
        { ...move, close: undefined },
        { ...move, close: "false" },
        { ...suspend, ids: [1] },
        { ...base, action: "cancel", ids: [-1], reason: "member" },
        { ...move, destination: base.start },
      ]) {
        await blocked(
          rpc,
          [orgA, input, null, null],
          /session_invalid|session_changed/,
        );
      }
      await blocked(
        rpc,
        [orgA, { ...move, destination: "2020-10-10T00:00:00Z" }, null, null],
        /session_started/,
      );
    },
  );
  for (const close of [true, false])
    await check(
      "move everyone atomically, original closed=" + close,
      async () => {
        await setup();
        const old = await roster();
        const input = { ...move, close };
        const opts = (
          await query(
            "select session_move_options($1,$2,$3) value",
            orgA,
            input,
            day,
          )
        )[0].value;
        assert.equal(opts[0].time, "14:00");
        assert.equal(opts[0].conflicts, 0);
        const preview = await run(input),
          key = randomUUID();
        assert.equal(preview.allowed, true);
        assert.equal(preview.count, 2);
        await blocked(
          rpc,
          [orgA, { ...move, close: !close }, preview.token, key],
          /session_changed/,
        );
        const result = await run(input, preview.token, key);
        assert.deepEqual(await run(input, preview.token, key), result);
        assert.equal((await roster()).length, 0);
        assert.deepEqual(
          await query(
            "select schedule_id id,student_id,cancellation_policy from schedules where start_time=$1 order by schedule_id",
            move.destination,
          ),
          old.map(({ start_time, ...row }) => row),
        );
        assert.equal((await closures()).length, Number(close));
        await asRole("authenticated", studentA);
        const slots = await query(
          "select * from get_student_program_booking_availability($1,1,$2,60) where start_time=$3",
          orgA,
          day,
          base.start,
        );
        assert.equal(slots[0].available, !close);
        if (close) {
          assert.equal(slots[0].reason, "session_closed");
          await blocked(
            "SELECT book_student_schedule($1,1,$2,$3)",
            [orgA, base.start, base.end],
            /session_closed/,
          );
          await admin();
          await blocked(book, [orgA, [studentA], day], /session_closed/);
          assert.equal(
            (
              await query(
                "select remaining from admin_class_sessions($1,$2,1,$3,$4)",
                orgA,
                day,
                base.start,
                base.end,
              )
            )[0].remaining,
            0,
          );
          await apply(reopen);
          assert.equal((await closures()).length, 0);
        }
        await admin();
        await query(book, orgA, [studentA], day);
      },
    );
  await check(
    "whole operation detects changed names even at constant count",
    async () => {
      await setup([studentA]);
      const report = await run(move);
      await apply({
        ...base,
        action: "cancel",
        ids: [(await roster())[0].id],
        reason: "member",
      });
      await query(book, orgA, [managedStudent], day);
      await blocked(
        rpc,
        [orgA, move, report.token, randomUUID()],
        /session_changed/,
      );
      assert.equal((await roster())[0].student_id, managedStudent);
    },
  );
  await check(
    "selection of everyone keeps source open and overlapping destination counts final state",
    async () => {
      await setup();
      const ids = (await roster()).map((r) => r.id);
      await apply({ ...base, action: "move", destination: at("13:30"), ids });
      assert.deepEqual(await closures(), []);
      assert.equal((await roster()).length, 0);
    },
  );
  await check(
    "unchecked whole move preserves prior blocks, can be moved back and then cancelled",
    async () => {
      await setup();
      await query("select create_booking_block($1,$2,1,'13:00')", orgA, day);
      await apply({ ...move, close: false });
      const back = {
        ...move,
        close: false,
        start: move.destination,
        end: at("15:00"),
        destination: base.start,
      };
      assert.equal((await run(back)).warning, true);
      await apply(back);
      const list = await roster();
      assert.equal(list.length, 2);
      await apply({
        ...base,
        ids: list.map((s) => s.id),
        action: "cancel",
        reason: "member",
      });
      assert.equal((await roster()).length, 0);
      assert.equal((await closures()).length, 0);
      await asRole("authenticated", studentA);
      await blocked(
        "select book_student_schedule($1,1,$2,$3)",
        [orgA, base.start, base.end],
        /booking_blocked/,
      );
    },
  );
  await check(
    "a recurring student's later reservations survive suspension of the first",
    async () => {
      await setup([]);
      await query(
        book.replace("60,false,true", "60,true,true"),
        orgA,
        [studentA],
        day,
      );
      const later = () =>
        query(
          "select schedule_id,parent_schedule_id,start_time from schedules where student_id=$1 and start_time>$2 order by schedule_id",
          studentA,
          base.start,
        );
      const before = await later();
      assert.ok(before.length > 0);
      await apply(suspend);
      assert.deepEqual(await later(), before);
      assert.equal((await roster()).length, 0);
    },
  );
  await check(
    "conflict or insufficient capacity never moves a subset",
    async () => {
      await setup();
      await query(book.replace("13:00", "14:00"), orgA, [studentA], day);
      const report = await run(move);
      assert.equal(report.seats, 1);
      assert.equal(report.conflicts, 1);
      assert.equal(report.allowed, false);
      await blocked(
        rpc,
        [orgA, move, report.token, randomUUID()],
        /session_changed/,
      );
      assert.equal((await roster()).length, 2);
      assert.deepEqual(await closures(), []);
    },
  );
  await check(
    "empty regular closure, other duration and overlapping block remain independent",
    async () => {
      await setup([]);
      await apply(suspend);
      await query(
        book.replace("60,false,true", "30,false,false"),
        orgA,
        [managedStudent],
        day,
      );
      await query("select create_booking_block($1,$2,1,'13:00')", orgA, day);
      await apply(reopen);
      assert.equal((await roster()).length, 1);
      await asRole("authenticated", studentA);
      assert.equal(
        (
          await query(
            "select reason from get_student_program_booking_availability($1,1,$2,60) where start_time=$3",
            orgA,
            day,
            base.start,
          )
        )[0].reason,
        "booking_blocked",
      );
    },
  );
  await check(
    "mixed suspension refunds original pass once and hides private note",
    async () => {
      await setup([managedStudent]);
      await query(
        "select set_program_entitlement_mode($1,1,'lesson_pass')",
        orgA,
      );
      const pass = (
        await query(
          "select issue_lesson_passes($1,gen_random_uuid(),$2) value",
          orgA,
          {
            student_ids: [studentA],
            name: "Pass",
            credits: 1,
            starts_on: day,
            expires_on: day,
            program_ids: [1],
            reason: "test",
          },
        )
      )[0].value[0];
      await asRole("authenticated", studentA);
      await query(
        "select book_student_lesson_schedule($1,1,$2,$3,$4,false,$5,gen_random_uuid())",
        orgA,
        base.start,
        base.end,
        { mode: "previous_day" },
        pass,
      );
      await admin();
      assert.equal(
        (
          await run({
            ...move,
            destination: new Date(
              Date.parse(move.destination) + 86400000,
            ).toISOString(),
          })
        ).allowed,
        false,
      );
      await apply({ ...move, close: false });
      await apply({
        ...move,
        close: false,
        start: move.destination,
        end: at("15:00"),
        destination: base.start,
      });
      const report = await run(suspend),
        key = randomUUID();
      assert.equal(report.restored, 1);
      await run(suspend, report.token, key);
      await run(suspend, report.token, key);
      assert.equal((await roster()).length, 0);
      assert.equal(JSON.stringify(await closures()).includes("private"), false);
      await asRole("postgres");
      assert.equal(
        (await query("select lesson_pass_remaining($1) n", pass))[0].n,
        1,
      );
      assert.equal(
        (
          await query(
            "select * from lesson_pass_events where pass_id=$1 and kind='REFUND'",
            pass,
          )
        ).length,
        1,
      );
    },
  );
  await check(
    "member cutoff retains debit and retry does not repeat cancellation or notices",
    async () => {
      await setup([]);
      await asRole("postgres");
      await query(
        `INSERT INTO settings(organization_id,setting_key,setting_value) VALUES($1,'cancellation_policy','{"mode":"hours_before","hours":720}') ON CONFLICT(organization_id,setting_key) DO UPDATE SET setting_value=excluded.setting_value`,
        orgA,
      );
      await admin();
      await query(
        "select set_program_entitlement_mode($1,1,'lesson_pass')",
        orgA,
      );
      const pass = (
        await query(
          "select issue_lesson_passes($1,gen_random_uuid(),$2) value",
          orgA,
          {
            student_ids: [studentA],
            name: "Pass",
            credits: 1,
            starts_on: day,
            expires_on: day,
            program_ids: [1],
            reason: "test",
          },
        )
      )[0].value[0];
      await query(
        book.replace(
          "create_admin_booking_batch",
          "create_admin_pass_booking_batch",
        ),
        orgA,
        [studentA],
        day,
      );
      const input = {
        ...base,
        action: "cancel",
        reason: "member",
        ids: [(await roster())[0].id],
      };
      const preview = await run(input);
      assert.equal(preview.retained, 1);
      assert.equal(preview.restored, 0);
      const key = randomUUID();
      await run(input, preview.token, key);
      const notices = () => query("select count(*) n from notifications");
      const first = await notices();
      await run(input, preview.token, key);
      assert.deepEqual(await notices(), first);
      await asRole("postgres");
      assert.equal(
        (await query("select lesson_pass_remaining($1) n", pass))[0].n,
        0,
      );
      assert.equal(
        (
          await query(
            "select * from lesson_pass_events where pass_id=$1 and kind='CANCEL'",
            pass,
          )
        ).length,
        1,
      );
    },
  );
  await check(
    "conflicts in a different organization disclose no foreign schedule details",
    async () => {
      await setup();
      await asRole("postgres");
      await query(
        "insert into organization_members(organization_id,profile_id,role) values($1,$2,'STUDENT') on conflict do nothing",
        orgB,
        studentA,
      );
      await query(
        "update programs set duration_minutes=60,booking_duration_minutes=ARRAY[60] where program_id=2",
      );
      await asRole("authenticated", adminB);
      await query(
        "SELECT create_admin_booking_batch($1,2,$2,$3,ARRAY[time '14:00'],60,false,false)",
        orgB,
        [studentA],
        day,
      );
      await admin();
      const report = await run(move);
      assert.equal(report.conflicts, 1);
      assert.equal(report.allowed, false);
      assert.equal(JSON.stringify(report).includes(orgB), false);
      assert.equal((await roster()).length, 2);
    },
  );
  await check(
    "closed regular session rejects entire repeat and a new duration is independent",
    async () => {
      await setup([]);
      await apply(suspend);
      await blocked(
        book.replace("60,false,true", "60,true,true"),
        [orgA, [studentA], day],
        /session_closed/,
      );
      assert.equal(
        (
          await query(
            "select * from schedules where student_id=$1 and start_time>=$2",
            studentA,
            base.start,
          )
        ).length,
        0,
      );
      await query(
        book.replace("60,false,true", "30,false,false"),
        orgA,
        [studentA],
        day,
      );
      await apply({ ...suspend, end: at("13:30") });
      assert.equal((await closures()).length, 2);
      assert.equal(
        (
          await query(
            "select * from admin_class_sessions($1,$2,1,$3,$4)",
            orgA,
            day,
            base.start,
            at("13:30"),
          )
        )[0].remaining,
        0,
      );
      await apply(reopen);
      assert.equal((await closures()).length, 1);
    },
  );
}
