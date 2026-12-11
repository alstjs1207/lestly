-- NULL inherits the organization's booking grid. An empty array closes all regular slots.
CREATE FUNCTION public.valid_weekly_starts(entries text[]) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT SET search_path='' AS $$
  SELECT cardinality(entries) = count(DISTINCT entry)
     AND coalesce(bool_and(entry ~ '^[0-6]@([01][0-9]|2[0-3]):[0-5][0-9]$'),true)
     AND coalesce(array_ndims(entries),1)=1
  FROM unnest(entries) entry;
$$;
ALTER TABLE public.programs ADD COLUMN weekly_starts text[]
  CHECK (public.valid_weekly_starts(weekly_starts));
-- Serialize timetable changes with bookings using the existing organization lock.
CREATE TRIGGER lock_program_timetable BEFORE UPDATE OF weekly_starts ON public.programs
FOR EACH ROW EXECUTE FUNCTION public.guard_program_booking_policy();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.guard_schedule_write()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_max integer := 5;
  v_policy jsonb;
  v_weekly text[];
  v_duration integer;
  v_minute integer;
  v_today date := (now() AT TIME ZONE 'Asia/Seoul')::date;
  v_start timestamp := NEW.start_time AT TIME ZONE 'Asia/Seoul';
  v_profile public.profiles%ROWTYPE;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('schedule-org:' || NEW.organization_id::text, 0));
  PERFORM pg_advisory_xact_lock(hashtextextended('schedule-student:' || NEW.student_id::text, 0));
  v_policy := public.read_program_booking_policy(NEW.organization_id,NEW.program_id);
  SELECT weekly_starts,duration_minutes INTO v_weekly,v_duration FROM public.programs WHERE organization_id=NEW.organization_id AND program_id=NEW.program_id;
  IF NEW.end_time <= NEW.start_time OR NOT isfinite(NEW.start_time) OR NOT isfinite(NEW.end_time) THEN
    RAISE EXCEPTION 'schedule_invalid_interval';
  END IF;
  v_minute := extract(hour FROM v_start)::int*60+extract(minute FROM v_start)::int;
  IF TG_OP = 'UPDATE' AND NEW.organization_id IS DISTINCT FROM OLD.organization_id THEN
    RAISE EXCEPTION 'schedule_identity_update_not_allowed';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.organization_members om
    WHERE om.organization_id = NEW.organization_id AND om.profile_id = NEW.student_id
      AND om.role = 'STUDENT' AND om.state = 'NORMAL') THEN
    RAISE EXCEPTION 'schedule_student_not_eligible';
  END IF;
  IF NEW.program_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.programs p
    WHERE p.program_id = NEW.program_id AND p.organization_id = NEW.organization_id AND p.status = 'ACTIVE') THEN
    RAISE EXCEPTION 'schedule_program_not_eligible';
  END IF;
  IF TG_OP='UPDATE' AND NEW.start_time IS DISTINCT FROM OLD.start_time AND v_start::date<v_today THEN
    RAISE EXCEPTION 'schedule_date_not_allowed';
  END IF;
  IF NEW.parent_schedule_id IS NOT NULL
    AND NOT (TG_OP='UPDATE' AND NEW.parent_schedule_id IS NOT DISTINCT FROM OLD.parent_schedule_id
      AND NEW.student_id IS NOT DISTINCT FROM OLD.student_id)
    AND NOT EXISTS (SELECT 1 FROM public.schedules s
      WHERE s.schedule_id=NEW.parent_schedule_id AND s.organization_id=NEW.organization_id AND s.student_id=NEW.student_id) THEN
    RAISE EXCEPTION 'schedule_parent_not_eligible';
  END IF;
  SELECT * INTO v_profile FROM public.profiles WHERE profile_id = NEW.student_id;
  IF v_profile.class_start_date IS NULL OR v_profile.class_end_date IS NULL THEN
    RAISE EXCEPTION 'schedule_course_dates_required';
  END IF;
  IF (v_profile.class_start_date IS NOT NULL AND v_start::date < v_profile.class_start_date)
    OR (v_profile.class_end_date IS NOT NULL AND v_start::date > v_profile.class_end_date) THEN
    RAISE EXCEPTION 'schedule_outside_course';
  END IF;
  IF (TG_OP='INSERT' OR NEW.program_id IS DISTINCT FROM OLD.program_id OR NEW.end_time-NEW.start_time IS DISTINCT FROM OLD.end_time-OLD.start_time)
    AND NOT (v_weekly IS NOT NULL AND public.is_org_admin(NEW.organization_id)
      AND extract(epoch FROM NEW.end_time-NEW.start_time) BETWEEN 60 AND 86400
      AND mod(extract(epoch FROM NEW.end_time-NEW.start_time),60)=0)
    AND NOT (v_policy->'durationMinutes') @> jsonb_build_array(extract(epoch FROM (NEW.end_time-NEW.start_time))/60) THEN
    RAISE EXCEPTION 'schedule_time_not_allowed';
  END IF;
  IF auth.uid() IS NOT NULL AND NOT public.is_org_admin(NEW.organization_id) AND NOT public.is_super_admin() THEN
    IF NEW.student_id <> public.get_current_profile_id() OR TG_OP <> 'INSERT' THEN
      RAISE EXCEPTION 'schedule_not_authorized' USING ERRCODE = '42501';
    END IF;
    IF NEW.start_time < now() OR v_start::date < v_today
      OR v_start::date >= public.booking_window_end(public.read_booking_window(NEW.organization_id),now()) THEN
      RAISE EXCEPTION 'schedule_date_not_allowed';
    END IF;
    IF v_weekly IS NOT NULL THEN
      IF NOT ((extract(dow FROM v_start)::int || '@' || to_char(v_start,'HH24:MI')) = ANY(v_weekly))
        OR extract(second FROM v_start) <> 0
        OR NEW.end_time - NEW.start_time <> make_interval(mins => v_duration) THEN
        RAISE EXCEPTION 'schedule_time_not_allowed';
      END IF;
    ELSIF v_start::time < (v_policy->>'firstStart')::time OR v_start::time > (v_policy->>'lastStart')::time
      OR mod(v_minute-(extract(epoch FROM (v_policy->>'firstStart')::time)/60)::int,(v_policy->>'startIntervalMinutes')::int)<>0
      OR extract(second FROM v_start)<>0
      OR NOT (v_policy->'durationMinutes') @> jsonb_build_array(extract(epoch FROM (NEW.end_time-NEW.start_time))/60) THEN
      RAISE EXCEPTION 'schedule_time_not_allowed';
    END IF;
    IF NEW.start_time <= now() OR NEW.start_time < now()+make_interval(mins=>(v_policy->>'leadMinutes')::int) THEN
      RAISE EXCEPTION 'schedule_booking_closed';
    END IF;
    IF EXISTS (SELECT 1 FROM public.settings WHERE organization_id = NEW.organization_id
      AND setting_key = 'disabled_booking_weekdays'
      AND (setting_value->'value') @> jsonb_build_array(extract(dow FROM v_start)::integer)) THEN
      RAISE EXCEPTION 'schedule_day_disabled';
    END IF;
    IF v_weekly IS NULL AND EXISTS (SELECT 1 FROM public.settings WHERE organization_id = NEW.organization_id
      AND setting_key = 'disabled_booking_start_times'
      AND (setting_value->'value') ? to_char(v_start, 'HH24:MI')) THEN
      RAISE EXCEPTION 'schedule_time_disabled';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.get_student_program_booking_availability(
  p_organization_id uuid, p_program_id bigint, p_date date, p_minutes integer
) RETURNS TABLE (start_time timestamptz, available boolean, reason text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_student uuid := public.get_current_profile_id();
  v_today date := (now() AT TIME ZONE 'Asia/Seoul')::date;
  v_max integer := 5;
  v_policy jsonb;
  v_weekly text[];
  v_duration integer;
  v_profile public.profiles%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR v_student IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.organization_members WHERE organization_id = p_organization_id
      AND profile_id = v_student AND role = 'STUDENT' AND state = 'NORMAL'
  ) THEN RAISE EXCEPTION 'schedule_not_authorized' USING ERRCODE = '42501'; END IF;
  v_policy := public.read_program_booking_policy(p_organization_id,p_program_id);
  SELECT weekly_starts,duration_minutes INTO v_weekly,v_duration FROM public.programs WHERE organization_id=p_organization_id AND program_id=p_program_id;
  IF p_date IS NULL OR p_minutes IS NULL OR (v_weekly IS NOT NULL AND p_minutes <> v_duration) OR NOT (v_policy->'durationMinutes') @> jsonb_build_array(p_minutes)
    OR p_date < v_today
    OR p_date >= public.booking_window_end(public.read_booking_window(p_organization_id),now())
  THEN RAISE EXCEPTION 'schedule_date_not_allowed'; END IF;
  SELECT * INTO v_profile FROM public.profiles WHERE profile_id = v_student;
  v_max := (v_policy->>'maxCapacity')::int;
  RETURN QUERY
  WITH slots AS (
    SELECT t AT TIME ZONE 'Asia/Seoul' AS slot FROM generate_series(
      p_date+(v_policy->>'firstStart')::time,p_date+(v_policy->>'lastStart')::time,
      make_interval(mins=>(v_policy->>'startIntervalMinutes')::int)) AS t WHERE v_weekly IS NULL
    UNION ALL
    SELECT (p_date + split_part(entry,'@',2)::time) AT TIME ZONE 'Asia/Seoul'
    FROM unnest(v_weekly) entry WHERE left(entry,1)::int=extract(dow FROM p_date)::int
  ), checks AS (
    SELECT slot, CASE
      WHEN v_profile.class_start_date IS NULL OR v_profile.class_end_date IS NULL THEN 'course_dates_required'
      WHEN EXISTS (SELECT 1 FROM public.settings WHERE organization_id = p_organization_id
        AND setting_key = 'disabled_booking_weekdays'
        AND (setting_value->'value') @> jsonb_build_array(extract(dow FROM p_date)::integer)) THEN 'day_disabled'
      WHEN v_weekly IS NULL AND EXISTS (SELECT 1 FROM public.settings WHERE organization_id = p_organization_id
        AND setting_key = 'disabled_booking_start_times'
        AND (setting_value->'value') ? to_char(slot AT TIME ZONE 'Asia/Seoul', 'HH24:MI')) THEN 'disabled'
      WHEN slot <= now() THEN 'past'
      WHEN slot < now()+make_interval(mins=>(v_policy->>'leadMinutes')::int) THEN 'closed'
      WHEN (v_profile.class_start_date IS NOT NULL AND p_date < v_profile.class_start_date)
        OR (v_profile.class_end_date IS NOT NULL AND p_date > v_profile.class_end_date) THEN 'outside_course'
      WHEN EXISTS(SELECT 1 FROM public.schedules s WHERE s.cancelled_at IS NULL AND s.student_id = v_student
        AND s.start_time < slot + make_interval(mins => p_minutes) AND s.end_time > slot) THEN 'student_conflict'
      WHEN v_max < 1 OR public.program_peak_occupancy(p_organization_id,p_program_id,slot,slot+make_interval(mins=>p_minutes))>=v_max THEN 'capacity'
      ELSE NULL END AS unavailable_reason
    FROM slots
  ) SELECT slot, unavailable_reason IS NULL, unavailable_reason FROM checks ORDER BY slot;
END;
$$;
NOTIFY pgrst, 'reload schema';
--> statement-breakpoint
-- One transaction covers every selected student, start and weekly recurrence.
CREATE FUNCTION public.create_admin_booking_batch(
  p_org uuid, p_program bigint, p_students uuid[], p_date date, p_times time[],
  p_minutes integer, p_weekly boolean, p_regular boolean
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  program public.programs%ROWTYPE;
  student record;
  chosen time;
  starts timestamptz;
  ends_on date;
  series jsonb;
  rule text;
BEGIN
  IF NOT public.is_org_admin(p_org) THEN RAISE EXCEPTION 'schedule_not_authorized' USING ERRCODE='42501'; END IF;
  IF p_date IS NULL OR NOT isfinite(p_date) OR p_weekly IS NULL OR p_regular IS NULL
     OR p_minutes IS NULL OR p_minutes NOT BETWEEN 1 AND 1440
     OR coalesce(cardinality(p_students),0)=0 OR coalesce(cardinality(p_times),0)=0
     OR cardinality(p_students)<>(SELECT count(DISTINCT id) FROM unnest(p_students) id)
     OR cardinality(p_times)<>(SELECT count(DISTINCT t) FROM unnest(p_times) t)
     OR EXISTS (SELECT FROM unnest(p_times) t WHERE t>=time '24:00' OR extract(second FROM t)<>0)
  THEN RAISE EXCEPTION 'schedule_invalid_batch'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('schedule-org:'||p_org::text,0));
  SELECT * INTO program FROM public.programs WHERE organization_id=p_org AND program_id=p_program AND status='ACTIVE';
  IF NOT FOUND THEN RAISE EXCEPTION 'schedule_program_not_eligible'; END IF;
  IF p_regular AND program.weekly_starts IS NULL THEN RAISE EXCEPTION 'schedule_time_not_allowed'; END IF;
  FOR student IN
    SELECT ids.id, p.name, p.class_start_date, p.class_end_date
    FROM unnest(p_students) ids(id) LEFT JOIN public.organization_members m
      ON m.profile_id=ids.id AND m.organization_id=p_org AND m.role='STUDENT' AND m.state='NORMAL'
    LEFT JOIN public.profiles p ON p.profile_id=m.profile_id ORDER BY ids.id
  LOOP
    IF student.name IS NULL THEN RAISE EXCEPTION 'schedule_student_not_eligible'; END IF;
    IF student.class_start_date IS NULL OR student.class_end_date IS NULL THEN
      RAISE EXCEPTION 'schedule_course_dates_required' USING DETAIL=student.name;
    END IF;
    IF p_date NOT BETWEEN student.class_start_date AND student.class_end_date THEN
      RAISE EXCEPTION 'schedule_outside_course' USING DETAIL=student.name;
    END IF;
    ends_on := CASE WHEN p_weekly THEN student.class_end_date ELSE p_date END;
    FOREACH chosen IN ARRAY p_times LOOP
      IF p_regular AND (NOT ((extract(dow FROM p_date)::int||'@'||to_char(chosen,'HH24:MI'))=ANY(program.weekly_starts))
        OR p_minutes<>program.duration_minutes) THEN RAISE EXCEPTION 'schedule_time_not_allowed'; END IF;
      starts := (p_date+chosen) AT TIME ZONE 'Asia/Seoul';
      IF (ends_on-p_date)/7 >= 5000 THEN RAISE EXCEPTION 'schedule_invalid_batch'; END IF;
      SELECT jsonb_agg(jsonb_build_object('start_time',t,'end_time',t+make_interval(mins=>p_minutes)) ORDER BY t)
        INTO series FROM (SELECT ((p_date+n)+chosen) AT TIME ZONE 'Asia/Seoul' t FROM generate_series(0,ends_on-p_date,7) n) weeks;
      rule := CASE WHEN p_weekly THEN 'FREQ=WEEKLY;UNTIL='||to_char(((ends_on+time '23:59:59') AT TIME ZONE 'Asia/Seoul') AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS".000Z"') END;
      BEGIN
        PERFORM public.create_admin_schedule_series(p_org,student.id,p_program,series,rule);
      EXCEPTION WHEN raise_exception THEN
        RAISE EXCEPTION USING MESSAGE=SQLERRM, DETAIL=student.name||' · '||to_char(starts AT TIME ZONE 'Asia/Seoul','YYYY-MM-DD HH24:MI');
      END;
    END LOOP;
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.create_admin_booking_batch(uuid,bigint,uuid[],date,time[],integer,boolean,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.create_admin_booking_batch(uuid,bigint,uuid[],date,time[],integer,boolean,boolean) TO authenticated;
--> statement-breakpoint
-- A historical or off-grid booking always contributes its stored interval.
CREATE FUNCTION public.admin_class_sessions(p_org uuid,p_date date,p_program bigint DEFAULT NULL,
  p_start timestamptz DEFAULT NULL,p_end timestamptz DEFAULT NULL)
RETURNS TABLE (program_id bigint,title text,start_time timestamptz,end_time timestamptz,
  regular boolean,capacity integer,booked integer,remaining integer,roster jsonb,candidates jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF NOT public.is_org_admin(p_org) THEN RAISE EXCEPTION 'schedule_not_authorized' USING ERRCODE='42501'; END IF;
  IF p_date IS NULL OR NOT isfinite(p_date) OR (p_start IS NULL)<>(p_end IS NULL)
    OR (p_start IS NOT NULL AND (p_program IS NULL OR p_end<=p_start OR (p_start AT TIME ZONE 'Asia/Seoul')::date<>p_date))
  THEN RAISE EXCEPTION 'invalid_session'; END IF;
  RETURN QUERY
  WITH classes AS (
    SELECT p.program_id,p.title,p.max_capacity,p.duration_minutes,p.weekly_starts,p.status
    FROM public.programs p WHERE p.organization_id=p_org AND (p_program IS NULL OR p.program_id=p_program)
  ), actual AS (
    SELECT s.schedule_id,s.program_id,s.start_time,s.end_time,s.student_id,s.cancelled_at,s.attendance_status
    FROM public.schedules s WHERE s.organization_id=p_org AND (p_program IS NULL OR s.program_id=p_program)
      AND s.start_time>=p_date::timestamp AT TIME ZONE 'Asia/Seoul'
      AND s.start_time<(p_date+1)::timestamp AT TIME ZONE 'Asia/Seoul'
  ), regular_times AS (
    SELECT c.program_id,(p_date+split_part(entry,'@',2)::time) AT TIME ZONE 'Asia/Seoul' t,c.duration_minutes
    FROM classes c CROSS JOIN LATERAL unnest(c.weekly_starts) entry
    WHERE c.status='ACTIVE' AND left(entry,1)::int=extract(dow FROM p_date)::int
      AND p_date>=(now() AT TIME ZONE 'Asia/Seoul')::date
  ), intervals AS (
    SELECT r.program_id,r.t a,r.t+make_interval(mins=>r.duration_minutes) b,true regular FROM regular_times r
    UNION ALL SELECT DISTINCT s.program_id,s.start_time,s.end_time,false FROM actual s
  ), sessions AS (
    SELECT i.program_id,i.a,i.b,bool_or(i.regular) regular FROM intervals i
    WHERE p_start IS NULL OR (i.a=p_start AND i.b=p_end)
    GROUP BY i.program_id,i.a,i.b
  )
  SELECT c.program_id,c.title,i.a,i.b,i.regular,c.max_capacity,
    (SELECT count(*)::int FROM actual s WHERE s.program_id=i.program_id AND s.start_time=i.a AND s.end_time=i.b AND s.cancelled_at IS NULL),
    seats.remaining,
    CASE WHEN p_start IS NOT NULL THEN coalesce((SELECT jsonb_agg(jsonb_build_object('id',s.schedule_id,'studentId',s.student_id,'name',p.name,'attendance',s.attendance_status) ORDER BY p.name,s.schedule_id)
      FROM actual s JOIN public.profiles p ON p.profile_id=s.student_id WHERE s.program_id=i.program_id AND s.start_time=i.a AND s.end_time=i.b),'[]'::jsonb) END,
    CASE WHEN p_start IS NOT NULL THEN coalesce((SELECT jsonb_agg(jsonb_build_object('id',p.profile_id,'name',p.name) ORDER BY p.name,p.profile_id)
      FROM public.organization_members m JOIN public.profiles p ON p.profile_id=m.profile_id
      WHERE m.organization_id=p_org AND m.role='STUDENT' AND m.state='NORMAL' AND c.status='ACTIVE'
        AND seats.remaining>0 AND i.a>now() AND p_date BETWEEN p.class_start_date AND p.class_end_date
        AND NOT EXISTS(SELECT FROM public.schedules s WHERE s.student_id=p.profile_id AND s.cancelled_at IS NULL AND s.start_time<i.b AND s.end_time>i.a)),'[]'::jsonb) END
  FROM sessions i JOIN classes c ON c.program_id=i.program_id
  CROSS JOIN LATERAL (SELECT greatest(0,c.max_capacity-public.program_peak_occupancy(p_org,c.program_id,i.a,i.b)) remaining) seats
  ORDER BY i.a,c.title,i.b,c.program_id;
END $$;
REVOKE ALL ON FUNCTION public.admin_class_sessions(uuid,date,bigint,timestamptz,timestamptz) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_class_sessions(uuid,date,bigint,timestamptz,timestamptz) TO authenticated;
NOTIFY pgrst,'reload schema';
