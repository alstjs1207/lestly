-- Dated blocks affect new student bookings only. Existing schedules are never rewritten.
CREATE TABLE public.booking_blocks (
  block_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(organization_id) ON DELETE CASCADE,
  blocked_date date NOT NULL CONSTRAINT booking_blocks_date_check CHECK (blocked_date BETWEEN date '2000-01-01' AND date '2100-12-31'),
  program_id bigint,
  start_time time,
  internal_note text NOT NULL DEFAULT '' CONSTRAINT booking_blocks_note_check CHECK (length(internal_note)<=1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(profile_id) ON DELETE SET NULL,
  released_at timestamptz,
  released_by uuid REFERENCES public.profiles(profile_id) ON DELETE SET NULL,
  CONSTRAINT booking_blocks_program_tenant_fk FOREIGN KEY (program_id,organization_id)
    REFERENCES public.programs(program_id,organization_id) ON DELETE CASCADE,
  CONSTRAINT booking_blocks_time_check CHECK (start_time IS NULL OR
    (program_id IS NOT NULL AND start_time<time '24:00' AND extract(second FROM start_time)=0))
);
CREATE UNIQUE INDEX booking_blocks_active_unique ON public.booking_blocks
  (organization_id,blocked_date,coalesce(program_id,0),coalesce(start_time,time '24:00')) WHERE released_at IS NULL;
ALTER TABLE public.booking_blocks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.booking_blocks FROM PUBLIC,anon,authenticated;
--> statement-breakpoint
CREATE FUNCTION public.booking_start_blocked(p_org uuid,p_program bigint,p_start timestamptz)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT EXISTS (SELECT FROM public.booking_blocks b WHERE b.organization_id=p_org
    AND b.released_at IS NULL AND b.blocked_date=(p_start AT TIME ZONE 'Asia/Seoul')::date
    AND (b.program_id IS NULL OR b.program_id=p_program)
    AND (b.start_time IS NULL OR b.start_time=(p_start AT TIME ZONE 'Asia/Seoul')::time));
$$;
CREATE FUNCTION public.require_booking_block_admin(p_org uuid) RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_account_access_allowed() OR NOT public.is_org_admin(p_org) THEN
    RAISE EXCEPTION 'booking_block_not_authorized' USING ERRCODE='42501';
  END IF;
END $$;
CREATE FUNCTION public.validate_booking_block(p_org uuid,p_date date,p_program bigint,p_time time)
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
  PERFORM public.require_booking_block_admin(p_org);
  IF p_date IS NULL OR p_date<(now() AT TIME ZONE 'Asia/Seoul')::date OR p_date>date '2100-12-31'
    OR p_time IS NOT NULL AND (p_program IS NULL OR p_time>=time '24:00' OR extract(second FROM p_time)<>0) THEN
    RAISE EXCEPTION 'booking_block_invalid';
  END IF;
  IF p_program IS NOT NULL AND NOT EXISTS(SELECT FROM public.programs
    WHERE organization_id=p_org AND program_id=p_program AND status='ACTIVE') THEN
    RAISE EXCEPTION 'booking_block_program_invalid';
  END IF;
END $$;
CREATE FUNCTION public.booking_block_existing_count(p_org uuid,p_date date,p_program bigint,p_time time)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT count(*)::integer FROM public.schedules s WHERE s.organization_id=p_org AND s.cancelled_at IS NULL
    AND s.start_time>=p_date::timestamp AT TIME ZONE 'Asia/Seoul'
    AND s.start_time<(p_date+1)::timestamp AT TIME ZONE 'Asia/Seoul'
    AND (p_program IS NULL OR s.program_id=p_program)
    AND (p_time IS NULL OR (s.start_time AT TIME ZONE 'Asia/Seoul')::time=p_time);
$$;
--> statement-breakpoint
CREATE FUNCTION public.preview_booking_block(p_org uuid,p_date date,p_program bigint DEFAULT NULL,p_time time DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
  PERFORM public.validate_booking_block(p_org,p_date,p_program,p_time);
  RETURN jsonb_build_object('existing_bookings',public.booking_block_existing_count(p_org,p_date,p_program,p_time));
END $$;
CREATE FUNCTION public.create_booking_block(p_org uuid,p_date date,p_program bigint DEFAULT NULL,p_time time DEFAULT NULL,p_note text DEFAULT '')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE id uuid; already boolean:=false;
BEGIN
  PERFORM public.require_booking_block_admin(p_org);
  PERFORM pg_advisory_xact_lock(hashtextextended('schedule-org:'||p_org::text,0));
  PERFORM public.validate_booking_block(p_org,p_date,p_program,p_time);
  IF p_note IS NULL OR length(p_note)>1000 THEN RAISE EXCEPTION 'booking_block_invalid'; END IF;
  INSERT INTO public.booking_blocks(organization_id,blocked_date,program_id,start_time,internal_note,created_by)
    VALUES(p_org,p_date,p_program,p_time,btrim(p_note),public.get_current_profile_id())
    ON CONFLICT DO NOTHING RETURNING block_id INTO id;
  IF id IS NULL THEN
    already:=true;
    SELECT block_id INTO id FROM public.booking_blocks WHERE organization_id=p_org AND blocked_date=p_date
      AND program_id IS NOT DISTINCT FROM p_program AND start_time IS NOT DISTINCT FROM p_time AND released_at IS NULL;
  END IF;
  RETURN jsonb_build_object('block_id',id,'already_exists',already,
    'existing_bookings',public.booking_block_existing_count(p_org,p_date,p_program,p_time));
END $$;
CREATE FUNCTION public.release_booking_block(p_org uuid,p_block uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  PERFORM public.require_booking_block_admin(p_org);
  PERFORM pg_advisory_xact_lock(hashtextextended('schedule-org:'||p_org::text,0));
  IF NOT EXISTS(SELECT FROM public.booking_blocks WHERE block_id=p_block AND organization_id=p_org) THEN
    RAISE EXCEPTION 'booking_block_not_found';
  END IF;
  UPDATE public.booking_blocks SET released_at=clock_timestamp(),released_by=public.get_current_profile_id()
    WHERE block_id=p_block AND organization_id=p_org AND released_at IS NULL;
  RETURN jsonb_build_object('block_id',p_block);
END $$;
CREATE FUNCTION public.get_admin_booking_blocks(p_org uuid,p_from date,p_to date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
  PERFORM public.require_booking_block_admin(p_org);
  IF p_from IS NULL OR p_to IS NULL OR p_from>p_to OR p_to-p_from>366
    OR p_from<date '2000-01-01' OR p_to>date '2100-12-31' THEN RAISE EXCEPTION 'booking_block_invalid'; END IF;
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object(
    'block_id',b.block_id,'blocked_date',b.blocked_date,'program_id',b.program_id,'program_title',p.title,
    'start_time',to_char(b.start_time,'HH24:MI'),'internal_note',b.internal_note,'created_at',b.created_at,
    'existing_bookings',public.booking_block_existing_count(p_org,b.blocked_date,b.program_id,b.start_time))
    ORDER BY b.blocked_date,b.start_time NULLS FIRST,b.created_at),'[]'::jsonb)
    FROM public.booking_blocks b LEFT JOIN public.programs p ON p.program_id=b.program_id AND p.organization_id=b.organization_id
    WHERE b.organization_id=p_org AND b.released_at IS NULL AND b.blocked_date BETWEEN p_from AND p_to);
END $$;
--> statement-breakpoint
CREATE FUNCTION public.guard_student_booking_block() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  -- Same organization lock as both booking RPCs and create/release block.
  PERFORM pg_advisory_xact_lock(hashtextextended('schedule-org:'||NEW.organization_id::text,0));
  IF auth.uid() IS NOT NULL AND NOT public.is_org_admin(NEW.organization_id) AND NOT public.is_super_admin()
    AND public.booking_start_blocked(NEW.organization_id,NEW.program_id,NEW.start_time) THEN
    RAISE EXCEPTION 'schedule_booking_blocked';
  END IF;
  RETURN NEW;
END $$;
-- Before pass allocation: rejected bookings do not debit passes or emit events.
CREATE TRIGGER a0_guard_student_booking_block BEFORE INSERT ON public.schedules
FOR EACH ROW EXECUTE FUNCTION public.guard_student_booking_block();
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
  mode text;
BEGIN
  IF auth.uid() IS NULL OR v_student IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.organization_members WHERE organization_id = p_organization_id
      AND profile_id = v_student AND role = 'STUDENT' AND state = 'NORMAL'
  ) THEN RAISE EXCEPTION 'schedule_not_authorized' USING ERRCODE = '42501'; END IF;
  SELECT booking_entitlement_mode INTO mode FROM public.programs WHERE program_id=p_program_id AND organization_id=p_organization_id;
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
      WHEN public.booking_start_blocked(p_organization_id,p_program_id,slot) THEN 'booking_blocked'
      WHEN mode='lesson_pass' AND NOT public.has_usable_lesson_pass(p_organization_id,v_student,p_program_id,p_date) THEN 'lesson_pass_unavailable'
      WHEN mode='course_period' AND (v_profile.class_start_date IS NULL OR v_profile.class_end_date IS NULL) THEN 'course_dates_required'
      WHEN EXISTS (SELECT 1 FROM public.settings WHERE organization_id = p_organization_id
        AND setting_key = 'disabled_booking_weekdays'
        AND (setting_value->'value') @> jsonb_build_array(extract(dow FROM p_date)::integer)) THEN 'day_disabled'
      WHEN v_weekly IS NULL AND EXISTS (SELECT 1 FROM public.settings WHERE organization_id = p_organization_id
        AND setting_key = 'disabled_booking_start_times'
        AND (setting_value->'value') ? to_char(slot AT TIME ZONE 'Asia/Seoul', 'HH24:MI')) THEN 'disabled'
      WHEN slot <= now() THEN 'past'
      WHEN slot < now()+make_interval(mins=>(v_policy->>'leadMinutes')::int) THEN 'closed'
      WHEN mode='course_period' AND ((v_profile.class_start_date IS NOT NULL AND p_date < v_profile.class_start_date)
        OR (v_profile.class_end_date IS NOT NULL AND p_date > v_profile.class_end_date)) THEN 'outside_course'
      WHEN EXISTS(SELECT 1 FROM public.schedules s WHERE s.cancelled_at IS NULL AND s.student_id = v_student
        AND s.start_time < slot + make_interval(mins => p_minutes) AND s.end_time > slot) THEN 'student_conflict'
      WHEN v_max < 1 OR public.program_peak_occupancy(p_organization_id,p_program_id,slot,slot+make_interval(mins=>p_minutes))>=v_max THEN 'capacity'
      ELSE NULL END AS unavailable_reason
    FROM slots
  ) SELECT slot, unavailable_reason IS NULL, unavailable_reason FROM checks ORDER BY slot;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.booking_start_blocked(uuid,bigint,timestamptz),
  public.require_booking_block_admin(uuid),public.validate_booking_block(uuid,date,bigint,time),
  public.booking_block_existing_count(uuid,date,bigint,time),public.guard_student_booking_block(),
  public.preview_booking_block(uuid,date,bigint,time),public.create_booking_block(uuid,date,bigint,time,text),
  public.release_booking_block(uuid,uuid),public.get_admin_booking_blocks(uuid,date,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.preview_booking_block(uuid,date,bigint,time),
  public.create_booking_block(uuid,date,bigint,time,text),public.release_booking_block(uuid,uuid),
  public.get_admin_booking_blocks(uuid,date,date) TO authenticated;
