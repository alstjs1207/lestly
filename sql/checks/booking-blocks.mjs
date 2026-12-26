import assert from "node:assert/strict";

export async function checkBookingBlocks({
  db,
  check,
  asRole,
  blocked,
  orgA,
  orgB,
  adminA,
  adminB,
  studentA,
  studentB,
  managedStudent,
  source,
}) {
  const businessSnapshot = async () => {
    const tables = [
      "schedules",
      "attendance_events",
      "lesson_pass_events",
      "lesson_pass_allocations",
      "notifications",
      "web_push_events",
      "web_push_deliveries",
    ];
    const existing = (
      await db.query(
        "SELECT tablename FROM pg_tables WHERE schemaname='public'",
      )
    ).rows.map((r) => r.tablename);
    const result = {};
    for (const table of tables.filter((t) => existing.includes(t)))
      result[table] = (
        await db.query(
          `SELECT to_jsonb(t) row FROM public.${table} t ORDER BY to_jsonb(t)::text`,
        )
      ).rows;
    return result;
  };
  const before = await businessSnapshot();
  await db.exec(source);
  assert.deepEqual(
    await businessSnapshot(),
    before,
    "migration changed existing business rows",
  );
  const setup = async () => {
    await asRole("postgres");
    const {
      rows: [{ day, dow }],
    } = await db.query(
      "SELECT d::text AS day,extract(dow FROM d)::integer AS dow FROM (SELECT (now() AT TIME ZONE 'Asia/Seoul')::date+2 d) q",
    );
    await db.query(
      "UPDATE profiles SET class_start_date=$1::date-1,class_end_date=$1::date+30 WHERE profile_id=ANY($2::uuid[])",
      [day, [studentA, studentB, managedStudent]],
    );
    await db.query(
      "UPDATE programs SET weekly_starts=$1,duration_minutes=60,booking_duration_minutes=ARRAY[30,60,120],max_capacity=10 WHERE program_id=1 OR program_id=2",
      [[dow + "@13:00", dow + "@14:00", dow + "@15:00"]],
    );
    return {
      day,
      start: day + "T13:00:00+09:00",
      end: day + "T14:00:00+09:00",
      dow,
    };
  };
  const create = async (
    day,
    program = null,
    time = null,
    note = "private memo",
  ) =>
    (
      await db.query("SELECT create_booking_block($1,$2,$3,$4,$5) value", [
        orgA,
        day,
        program,
        time,
        note,
      ])
    ).rows[0].value;
  const book = "SELECT book_student_schedule($1,1,$2,$3)";
  const availability =
    "SELECT * FROM get_student_program_booking_availability($1,1,$2,60)";

  await check(
    "dated block permissions deny anonymous, students, foreign admins and direct table access",
    async () => {
      const { day } = await setup();
      await asRole("anon");
      await blocked(
        "SELECT preview_booking_block($1,$2)",
        [orgA, day],
        /permission denied/,
      );
      await blocked(
        "SELECT get_admin_booking_blocks($1,$2,$2)",
        [orgA, day],
        /permission denied/,
      );
      await blocked("SELECT * FROM booking_blocks", [], /permission denied/);
      for (const identity of [studentA, adminB]) {
        await asRole("authenticated", identity);
        await blocked(
          "SELECT create_booking_block($1,$2)",
          [orgA, day],
          /not_authorized/,
        );
        await blocked(
          "SELECT preview_booking_block($1,$2)",
          [orgA, day],
          /not_authorized/,
        );
        await blocked(
          "SELECT get_admin_booking_blocks($1,$2,$2)",
          [orgA, day],
          /not_authorized/,
        );
        await blocked(
          "SELECT release_booking_block($1,gen_random_uuid())",
          [orgA],
          /not_authorized/,
        );
        await blocked("SELECT * FROM booking_blocks", [], /permission denied/);
        await blocked(
          "INSERT INTO booking_blocks(organization_id,blocked_date) VALUES($1,$2)",
          [orgA, day],
          /permission denied/,
        );
        await blocked(
          "SELECT booking_start_blocked($1,1,now())",
          [orgA],
          /permission denied/,
        );
      }
    },
  );

  await check(
    "whole-date block preserves existing bookings, snapshots, passes, attendance and notification rows",
    async () => {
      const { day, start, end } = await setup();
      await asRole("authenticated", studentA);
      await db.query(book, [orgA, start, end]);
      await asRole("postgres");
      const baseline = await businessSnapshot();
      await asRole("authenticated", adminA);
      const preview = (
        await db.query("SELECT preview_booking_block($1,$2) value", [orgA, day])
      ).rows[0].value;
      assert.equal(preview.existing_bookings, 1);
      const block = await create(day);
      assert.equal(block.existing_bookings, 1);
      await asRole("postgres");
      for (const edge of [
        day + "T00:00:00+09:00",
        day + "T23:59:59+09:00",
        day + "T00:00:00Z",
      ]) {
        assert.equal(
          (
            await db.query("SELECT booking_start_blocked($1,1,$2) blocked", [
              orgA,
              edge,
            ])
          ).rows[0].blocked,
          true,
        );
      }
      assert.equal(
        (
          await db.query(
            "SELECT booking_start_blocked($1,1,$2::timestamptz-interval '1 second') blocked",
            [orgA, day + "T00:00:00+09:00"],
          )
        ).rows[0].blocked,
        false,
      );
      assert.equal(
        (
          await db.query(
            "SELECT booking_start_blocked($1,1,$2::timestamptz+interval '1 day') blocked",
            [orgA, day + "T00:00:00+09:00"],
          )
        ).rows[0].blocked,
        false,
      );
      assert.deepEqual(await businessSnapshot(), baseline);
      await asRole("authenticated", studentA);
      const slots = (await db.query(availability, [orgA, day])).rows;
      assert.equal(slots.length, 3);
      assert.ok(
        slots.every((s) => !s.available && s.reason === "booking_blocked"),
      );
      await blocked(
        book,
        [orgA, day + "T14:00:00+09:00", day + "T15:00:00+09:00"],
        /schedule_booking_blocked/,
      );
      // Original reservation remains readable and cancellable under its own policy.
      assert.equal(
        (
          await db.query(
            "SELECT count(*)::int n FROM schedules WHERE start_time=$1",
            [start],
          )
        ).rows[0].n,
        1,
      );
      await db.query(
        "DELETE FROM schedules WHERE organization_id=$1 AND start_time=$2",
        [orgA, start],
      );
      await asRole("authenticated", adminA);
      await db.query(
        "SELECT create_admin_booking_batch($1,1,$2,$3,ARRAY[time '14:00'],60,false,true)",
        [orgA, [managedStudent], day],
      );
      assert.equal(
        (
          await db.query(
            "SELECT count(*)::int n FROM schedules WHERE student_id=$1 AND start_time=$2",
            [managedStudent, day + "T14:00:00+09:00"],
          )
        ).rows[0].n,
        1,
      );
    },
  );

  await check(
    "class-date blocks leave other classes, organizations and dates available",
    async () => {
      const { day, dow, start, end } = await setup();
      const extra = (
        await db.query(
          "INSERT INTO programs(organization_id,title,status,weekly_starts,duration_minutes,booking_duration_minutes,max_capacity) VALUES($1,'Other class','ACTIVE',$2,60,ARRAY[60],10) RETURNING program_id",
          [orgA, [dow + "@13:00"]],
        )
      ).rows[0].program_id;
      await asRole("authenticated", adminA);
      await create(day, 1);
      await asRole("authenticated", studentA);
      await blocked(book, [orgA, start, end], /booking_blocked/);
      await db.query("SELECT book_student_schedule($1,$2,$3,$4)", [
        orgA,
        extra,
        start,
        end,
      ]);
      await asRole("authenticated", studentB);
      await db.query("SELECT book_student_schedule($1,2,$2,$3)", [
        orgB,
        start,
        end,
      ]);
      await asRole("postgres");
      assert.equal(
        (
          await db.query(
            "SELECT booking_start_blocked($1,1,$2::timestamptz+interval '1 day') blocked",
            [orgA, start],
          )
        ).rows[0].blocked,
        false,
      );
    },
  );

  await check(
    "empty-session block uses KST start minute across durations and does not block adjacent starts",
    async () => {
      const { day, start } = await setup();
      await db.query(
        "UPDATE programs SET weekly_starts=NULL WHERE program_id=1",
      );
      await asRole("authenticated", adminA);
      const block = await create(day, 1, "13:00");
      assert.equal(block.existing_bookings, 0);
      for (const minutes of [30, 60, 120]) {
        await asRole("authenticated", studentA);
        const slots = (
          await db.query(
            "SELECT * FROM get_student_program_booking_availability($1,1,$2,$3)",
            [orgA, day, minutes],
          )
        ).rows;
        assert.equal(
          slots.find((s) => Date.parse(s.start_time) === Date.parse(start))
            .reason,
          "booking_blocked",
        );
        await blocked(
          "SELECT book_student_schedule($1,1,$2::timestamptz,$2::timestamptz+make_interval(mins=>$3))",
          [orgA, start, minutes],
          /booking_blocked/,
        );
      }
      await db.query(book, [
        orgA,
        day + "T14:00:00+09:00",
        day + "T15:00:00+09:00",
      ]);
      await asRole("postgres");
      await db.exec("SET LOCAL TIME ZONE 'America/Los_Angeles'");
      assert.equal(
        (
          await db.query("SELECT booking_start_blocked($1,1,$2) blocked", [
            orgA,
            day + "T04:00:00Z",
          ])
        ).rows[0].blocked,
        true,
      );
      assert.equal(
        (
          await db.query("SELECT booking_start_blocked($1,1,$2) blocked", [
            orgA,
            day + "T05:00:00Z",
          ])
        ).rows[0].blocked,
        false,
      );
    },
  );

  await check(
    "overlapping block release is idempotent, preserves history and never opens recurring holidays",
    async () => {
      const { day, dow } = await setup();
      await asRole("authenticated", adminA);
      const whole = await create(day);
      const cls = await create(day, 1);
      const repeated = await create(day, 1);
      assert.equal(repeated.block_id, cls.block_id);
      assert.equal(repeated.already_exists, true);
      const list = (
        await db.query("SELECT get_admin_booking_blocks($1,$2,$2) value", [
          orgA,
          day,
        ])
      ).rows[0].value;
      assert.equal(list.length, 2);
      assert.equal(list[0].internal_note, "private memo");
      await db.query("SELECT release_booking_block($1,$2)", [
        orgA,
        cls.block_id,
      ]);
      await asRole("authenticated", studentA);
      assert.ok(
        (await db.query(availability, [orgA, day])).rows.every(
          (s) => s.reason === "booking_blocked",
        ),
      );
      await asRole("authenticated", adminA);
      await db.query("SELECT release_booking_block($1,$2)", [
        orgA,
        whole.block_id,
      ]);
      await db.query("SELECT release_booking_block($1,$2)", [
        orgA,
        whole.block_id,
      ]);
      await asRole("postgres");
      const released = (
        await db.query(
          "SELECT created_by,released_by,released_at FROM booking_blocks",
        )
      ).rows;
      assert.ok(
        released.every(
          (b) =>
            b.created_by === adminA &&
            b.released_by === adminA &&
            b.released_at,
        ),
      );
      await db.query(
        "INSERT INTO settings(organization_id,setting_key,setting_value) VALUES($1,'disabled_booking_weekdays',$2) ON CONFLICT(organization_id,setting_key) DO UPDATE SET setting_value=excluded.setting_value",
        [orgA, { value: [dow] }],
      );
      await asRole("authenticated", studentA);
      assert.ok(
        (await db.query(availability, [orgA, day])).rows.every(
          (s) => s.reason === "day_disabled",
        ),
      );
      await asRole("authenticated", adminA);
      const reopened = await create(day, 1);
      assert.notEqual(reopened.block_id, cls.block_id);
      await blocked(
        "SELECT create_booking_block($1,$2,2)",
        [orgA, day],
        /program_invalid/,
      );
      await blocked(
        "SELECT create_booking_block($1,$2,NULL,time '13:00')",
        [orgA, day],
        /invalid/,
      );
      await blocked(
        "SELECT create_booking_block($1,$2,1,time '24:00')",
        [orgA, day],
        /invalid/,
      );
      await blocked(
        "SELECT create_booking_block($1,$2,1,time '13:00:01')",
        [orgA, day],
        /invalid/,
      );
      await blocked(
        "SELECT create_booking_block($1,date '-infinity')",
        [orgA],
        /invalid/,
      );
      await blocked(
        "SELECT create_booking_block($1,date 'infinity')",
        [orgA],
        /invalid/,
      );
      await blocked(
        "SELECT create_booking_block($1,$2,1,NULL,$3)",
        [orgA, day, "x".repeat(1001)],
        /invalid/,
      );
      await blocked(
        "SELECT get_admin_booking_blocks($1,$2::date,$2::date+367)",
        [orgA, day],
        /invalid/,
      );
      await asRole("authenticated", adminB);
      await blocked(
        "SELECT release_booking_block($1,$2)",
        [orgB, reopened.block_id],
        /not_found/,
      );
    },
  );

  await check(
    "deleting an empty class removes only its own dated blocks without promoting them to organization scope",
    async () => {
      const { day } = await setup();
      const id = (
        await db.query(
          "INSERT INTO programs(organization_id,title,status) VALUES($1,'Empty class','ACTIVE') RETURNING program_id",
          [orgA],
        )
      ).rows[0].program_id;
      await asRole("authenticated", adminA);
      const whole = await create(day);
      await create(day, id, "13:00");
      await asRole("postgres");
      await db.query("DELETE FROM programs WHERE program_id=$1", [id]);
      const rows = (
        await db.query(
          "SELECT block_id,program_id FROM booking_blocks WHERE organization_id=$1 AND blocked_date=$2",
          [orgA, day],
        )
      ).rows;
      assert.deepEqual(rows, [{ block_id: whole.block_id, program_id: null }]);
    },
  );

  await check(
    "blocked pass booking leaves balance, allocations, notifications and idempotency keys unchanged",
    async () => {
      const { day, start, end } = await setup();
      await asRole("authenticated", adminA);
      await db.query(
        "SELECT set_program_entitlement_mode($1,1,'lesson_pass')",
        [orgA],
      );
      const issued = (
        await db.query(
          "SELECT issue_lesson_passes($1,gen_random_uuid(),$2) value",
          [
            orgA,
            {
              student_ids: [studentA],
              name: "Test pass",
              credits: 3,
              starts_on: day,
              expires_on: day,
              program_ids: [1],
              reason: "Test",
            },
          ],
        )
      ).rows[0].value;
      await create(day, 1, "13:00");
      await asRole("postgres");
      const prior = await businessSnapshot();
      const requests = (await db.query("SELECT * FROM lesson_pass_requests"))
        .rows;
      await asRole("authenticated", studentA);
      await blocked(
        "SELECT book_student_lesson_schedule($1,1,$2,$3,$4,false,$5,gen_random_uuid())",
        [orgA, start, end, { mode: "previous_day" }, issued[0]],
        /booking_blocked/,
      );
      await asRole("postgres");
      assert.deepEqual(await businessSnapshot(), prior);
      assert.deepEqual(
        (await db.query("SELECT * FROM lesson_pass_requests")).rows,
        requests,
      );
      assert.equal(
        (await db.query("SELECT lesson_pass_remaining($1) n", [issued[0]]))
          .rows[0].n,
        3,
      );
    },
  );
}
