-- Persist the confirmed scope and result independently of deletable schedule rows.
CREATE TABLE public.session_actions (
  organization_id uuid NOT NULL REFERENCES public.organizations(organization_id) ON DELETE CASCADE,
  actor_id uuid NOT NULL,
  request_id uuid NOT NULL,
  program_id bigint NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  destination timestamptz,
  action text NOT NULL,
  request jsonb NOT NULL,
  result jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  closed boolean NOT NULL,
  reopened_at timestamptz,
  PRIMARY KEY (organization_id,actor_id,request_id)
);
CREATE UNIQUE INDEX session_actions_closed ON public.session_actions
 (organization_id,program_id,starts_at,ends_at) WHERE closed AND reopened_at IS NULL;
ALTER TABLE public.session_actions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.session_actions FROM PUBLIC,anon,authenticated;
--> statement-breakpoint
CREATE FUNCTION public.session_closure(p_org uuid,p_program bigint,p_start timestamptz,p_end timestamptz)
RETURNS text LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path='' AS $$
  SELECT action FROM public.session_actions WHERE organization_id=p_org AND program_id=p_program
    AND starts_at=p_start AND ends_at=p_end AND closed AND reopened_at IS NULL
$$;
CREATE FUNCTION public.guard_session_closure() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF TG_OP='UPDATE' AND (OLD.organization_id,OLD.program_id,OLD.start_time,OLD.end_time)
      IS NOT DISTINCT FROM (NEW.organization_id,NEW.program_id,NEW.start_time,NEW.end_time) THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('schedule-org:'||NEW.organization_id::text,0));
  IF public.session_closure(NEW.organization_id,NEW.program_id,NEW.start_time,NEW.end_time) IS NOT NULL THEN
    RAISE EXCEPTION 'schedule_session_closed';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER a0_check_session_closure BEFORE INSERT OR UPDATE OF organization_id,program_id,start_time,end_time ON public.schedules
  FOR EACH ROW EXECUTE FUNCTION public.guard_session_closure();

CREATE FUNCTION public.get_session_closures(p_org uuid,p_from date,p_to date) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
  PERFORM public.require_booking_block_admin(p_org);
  IF p_to-p_from NOT BETWEEN 0 AND 366 THEN RAISE EXCEPTION 'session_invalid'; END IF;
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('program',program_id,'start',starts_at,
    'end',ends_at,'destination',destination,'action',action) ORDER BY starts_at),'[]')
    FROM public.session_actions WHERE organization_id=p_org AND closed AND reopened_at IS NULL
    AND starts_at >= p_from::timestamp AT TIME ZONE 'Asia/Seoul'
    AND starts_at < (p_to+1)::timestamp AT TIME ZONE 'Asia/Seoul');
END $$;
--> statement-breakpoint
-- A preview is read-only. The same operation recomputes every impact under locks on confirmation.
CREATE FUNCTION public.manage_session(p_org uuid,p_input jsonb,p_confirm text DEFAULT NULL,p_request uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET timezone='UTC' AS $$
DECLARE
  op text:=p_input->>'action';
  whole boolean:=op IN ('suspend','move_all','reopen');
  moving boolean:=op IN ('move_all','move');
  closing boolean:=op='suspend' OR (op='move_all' AND (p_input->'close')='true'::jsonb);
  why text:=CASE WHEN op='suspend' THEN 'company' ELSE p_input->>'reason' END;
  memo text:=coalesce(p_input->>'note','');
  actor uuid:=public.get_current_profile_id();
  prog bigint:=(p_input->>'program')::bigint;
  a timestamptz:=(p_input->>'start')::timestamptz;
  b timestamptz:=(p_input->>'end')::timestamptz;
  dest timestamptz:=(p_input->>'destination')::timestamptz;
  finish timestamptz:=dest+(b-a);
  local_a timestamp:=a AT TIME ZONE 'Asia/Seoul';
  day date:=(dest AT TIME ZONE 'Asia/Seoul')::date;
  committing boolean:=p_confirm IS NOT NULL;
  prev public.session_actions%ROWTYPE;
  closure public.session_actions%ROWTYPE;
  cls public.programs%ROWTYPE;
  ids bigint[]; students uuid[]; uid uuid; n integer; changed integer;
  conflicts jsonb:='[]'; people jsonb:='[]'; report jsonb; signature text;
  seats integer; warning boolean:=false; stamp timestamptz; versions jsonb;
  r record; issue text; restore boolean; restored integer:=0; retained integer:=0;
BEGIN
  PERFORM public.require_booking_block_admin(p_org);
  IF actor IS NULL OR op IS NULL OR op NOT IN ('move','move_all','cancel','suspend','reopen')
     OR prog IS NULL OR a IS NULL OR b IS NULL OR NOT isfinite(a) OR NOT isfinite(b)
     OR local_a::date NOT BETWEEN date '2000-01-01' AND date '2100-12-31'
     OR b<=a OR length(memo)>1000 OR committing<>(p_request IS NOT NULL)
     OR (op='move_all' AND jsonb_typeof(p_input->'close') IS DISTINCT FROM 'boolean')
     OR (op<>'move_all' AND p_input?'close')
     OR (op='cancel' AND (why IS NULL OR why NOT IN ('company','member')))
     OR moving<>(dest IS NOT NULL) OR (moving AND (NOT isfinite(dest) OR dest=a OR
          day NOT BETWEEN date '2000-01-01' AND date '2100-12-31' OR extract(second FROM dest)<>0))
     OR (whole AND p_input?'ids') OR (NOT whole AND jsonb_typeof(p_input->'ids') IS DISTINCT FROM 'array')
    THEN RAISE EXCEPTION 'session_invalid'; END IF;

  IF committing THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('schedule-org:'||p_org::text,0));
    SELECT * INTO prev FROM public.session_actions WHERE organization_id=p_org AND actor_id=actor AND request_id=p_request;
    IF FOUND THEN
      IF prev.request IS DISTINCT FROM p_input OR prev.result->>'token' IS DISTINCT FROM p_confirm
        THEN RAISE EXCEPTION 'session_changed'; END IF;
      RETURN prev.result;
    END IF;
  END IF;
  IF a<=clock_timestamp() OR dest<=clock_timestamp() THEN RAISE EXCEPTION 'session_started'; END IF;
  SELECT * INTO cls FROM public.programs WHERE organization_id=p_org AND program_id=prog;
  IF NOT FOUND OR (moving AND cls.status<>'ACTIVE') THEN RAISE EXCEPTION 'session_invalid'; END IF;
  SELECT * INTO closure FROM public.session_actions WHERE organization_id=p_org AND program_id=prog
    AND starts_at=a AND ends_at=b AND closed AND reopened_at IS NULL;
  IF FOUND<>(op='reopen') THEN RAISE EXCEPTION 'session_changed'; END IF;

  SELECT array_agg(s.schedule_id ORDER BY s.schedule_id), array_agg(DISTINCT s.student_id ORDER BY s.student_id)
    INTO ids,students FROM public.schedules s WHERE s.organization_id=p_org AND s.program_id=prog
    AND s.start_time=a AND s.end_time=b AND s.cancelled_at IS NULL
    AND (whole OR s.schedule_id IN (SELECT value::bigint FROM jsonb_array_elements_text(p_input->'ids')));
  ids:=coalesce(ids,'{}');
  n:=cardinality(ids);
  IF (NOT whole AND n<>jsonb_array_length(p_input->'ids')) OR (op='reopen' AND n>0)
    OR (n=0 AND op<>'reopen' AND NOT (op='suspend' AND cls.status='ACTIVE' AND
      coalesce((extract(dow FROM local_a)::int||'@'||to_char(local_a,'HH24:MI'))=ANY(cls.weekly_starts),false)
      AND extract(second FROM a)=0 AND b=a+make_interval(mins=>cls.duration_minutes)))
    THEN RAISE EXCEPTION 'session_changed'; END IF;
  IF committing THEN
    FOR uid IN SELECT unnest(students) LOOP
      PERFORM pg_advisory_xact_lock(hashtextextended('schedule-student:'||uid::text,0));
    END LOOP;
    PERFORM 1 FROM public.schedules WHERE schedule_id=ANY(ids) ORDER BY schedule_id FOR UPDATE;
    PERFORM 1 FROM public.lesson_passes WHERE pass_id IN
      (SELECT lesson_pass_id FROM public.schedules WHERE schedule_id=ANY(ids)) ORDER BY pass_id FOR UPDATE;
  END IF;
  stamp:=clock_timestamp();
  IF a<=stamp OR dest<=stamp THEN RAISE EXCEPTION 'session_started'; END IF;
  IF moving THEN
    IF public.session_closure(p_org,prog,dest,finish) IS NOT NULL THEN RAISE EXCEPTION 'schedule_session_closed'; END IF;
    seats:=greatest(0,cls.max_capacity-public.program_peak_occupancy(p_org,prog,dest,finish,ids));
    warning:=public.booking_start_blocked(p_org,prog,dest) OR EXISTS (
      SELECT FROM public.settings WHERE organization_id=p_org AND setting_key='disabled_booking_weekdays'
        AND (setting_value->'value') @> jsonb_build_array(extract(dow FROM day)::integer));
  END IF;
  versions:='[]';
  FOR r IN SELECT s.*,s.xmin::text AS ver,p.name,p.class_start_date,p.class_end_date,
      lp.starts_on,lp.expires_on,lp.cancelled_at AS revoked
    FROM public.schedules s JOIN public.profiles p ON p.profile_id=s.student_id
    LEFT JOIN public.lesson_passes lp ON lp.pass_id=s.lesson_pass_id
    WHERE s.organization_id=p_org AND s.program_id=prog AND s.schedule_id=ANY(ids)
      AND s.start_time=a AND s.end_time=b AND s.cancelled_at IS NULL ORDER BY s.schedule_id LOOP
    IF r.attendance_status<>'PENDING' OR r.attendance_updated_at IS NOT NULL THEN RAISE EXCEPTION 'session_attendance'; END IF;
    issue:=NULL;
    restore:=NULL;
    IF moving THEN
      IF NOT EXISTS (SELECT FROM public.organization_members m WHERE m.organization_id=p_org AND m.profile_id=r.student_id
        AND m.role='STUDENT' AND m.state='NORMAL') THEN issue:='수강 상태 확인 필요';
      ELSIF r.lesson_pass_id IS NOT NULL AND (r.revoked IS NOT NULL OR r.starts_on IS NULL OR day NOT BETWEEN r.starts_on AND r.expires_on)
        THEN issue:='기존 수강권 사용 불가';
      ELSIF r.lesson_pass_id IS NULL AND (r.class_start_date IS NULL OR r.class_end_date IS NULL OR day NOT BETWEEN r.class_start_date AND r.class_end_date)
        THEN issue:='수강 기간 밖';
      ELSIF EXISTS(SELECT FROM public.schedules s WHERE s.student_id=r.student_id AND s.cancelled_at IS NULL
        AND s.schedule_id<>r.schedule_id AND s.start_time<finish AND s.end_time>dest)
        THEN issue:='다른 일정과 겹침'; END IF;
    ELSIF r.lesson_pass_id IS NOT NULL THEN
      restore:=why='company' OR public.cancellation_allowed(a,r.cancellation_policy,stamp);
      IF restore THEN restored:=restored+1; ELSE retained:=retained+1; END IF;
    END IF;
    IF issue IS NOT NULL THEN conflicts:=conflicts||jsonb_build_array(r.schedule_id); END IF;
    versions:=versions||jsonb_build_array(jsonb_build_array(r.ver,r.student_id,r.lesson_pass_id,r.cancellation_policy));
    people:=people||jsonb_build_array(jsonb_build_object('id',r.schedule_id,'name',r.name,
      'issue',issue,'restore',restore,'pass',r.lesson_pass_id IS NOT NULL));
  END LOOP;
  IF jsonb_array_length(people)<>n THEN RAISE EXCEPTION 'session_changed'; END IF;
  report:=jsonb_build_object('people',people,'count',n,'restored',restored,'retained',retained,'closed',closing,
    'seats',seats,'capacity',cls.max_capacity,'warning',warning,'conflicts',jsonb_array_length(conflicts),
    'allowed',jsonb_array_length(conflicts)=0 AND (NOT moving OR seats>=n));
  signature:=encode(sha256(convert_to(jsonb_build_array(p_org,actor,p_input,versions,report,closure.request_id,cls.title)::text,'UTF8')),'hex');
  report:=report||jsonb_build_object('token',signature);
  IF NOT committing THEN RETURN report; END IF;
  IF signature<>p_confirm OR NOT (report->>'allowed')::boolean THEN RAISE EXCEPTION 'session_changed'; END IF;

  IF op='reopen' THEN
    UPDATE public.session_actions SET reopened_at=stamp WHERE organization_id=p_org AND actor_id=closure.actor_id AND request_id=closure.request_id;
  ELSIF moving THEN
    UPDATE public.schedules SET start_time=dest,end_time=finish,is_exception=(parent_schedule_id IS NOT NULL OR is_exception)
      WHERE schedule_id=ANY(ids) AND organization_id=p_org AND program_id=prog AND start_time=a AND end_time=b;
    GET DIAGNOSTICS changed=ROW_COUNT;
    IF changed<>n THEN RAISE EXCEPTION 'session_changed'; END IF;
  ELSE
    FOR r IN SELECT value FROM jsonb_array_elements(people) LOOP
      IF why='member' AND (r.value->>'restore')::boolean IS TRUE AND NOT public.cancellation_allowed(a,
        (SELECT cancellation_policy FROM public.schedules WHERE schedule_id=(r.value->>'id')::bigint),clock_timestamp())
        THEN RAISE EXCEPTION 'session_changed'; END IF;
      IF (public.cancel_lesson_schedule(p_org,(r.value->>'id')::bigint,'single',why,
        (r.value->>'restore')::boolean,memo)->>'cancelled')::int<>1 THEN RAISE EXCEPTION 'session_changed'; END IF;
    END LOOP;
  END IF;
  IF a<=clock_timestamp() OR dest<=clock_timestamp() THEN RAISE EXCEPTION 'session_started'; END IF;
  INSERT INTO public.session_actions(organization_id,actor_id,request_id,program_id,starts_at,ends_at,destination,action,request,result,closed)
    VALUES(p_org,actor,p_request,prog,a,b,dest,op,p_input,report,closing);
  RETURN report;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.session_closure(uuid,bigint,timestamptz,timestamptz),public.guard_session_closure(),
  public.get_session_closures(uuid,date,date),public.manage_session(uuid,jsonb,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_session_closures(uuid,date,date),public.manage_session(uuid,jsonb,text,uuid) TO authenticated;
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
      WHEN public.session_closure(p_organization_id,p_program_id,slot,slot+make_interval(mins=>p_minutes)) IS NOT NULL THEN 'session_closed'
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

NOTIFY pgrst,'reload schema';
--> statement-breakpoint
-- Candidates are hints. Confirmation always recomputes the selected destination.
CREATE FUNCTION public.session_move_options(p_org uuid,p_input jsonb,p_day date) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  prog bigint:=(p_input->>'program')::bigint;
  a timestamptz:=(p_input->>'start')::timestamptz;
  b timestamptz:=(p_input->>'end')::timestamptz;
  t timestamptz; summary jsonb; options jsonb:='[]';
BEGIN
  PERFORM public.require_booking_block_admin(p_org);
  IF p_input->>'action' NOT IN ('move','move_all') OR p_day NOT BETWEEN date '2000-01-01' AND date '2100-12-31'
    THEN RAISE EXCEPTION 'session_invalid'; END IF;
  FOR t IN SELECT slot FROM (
    SELECT (p_day+split_part(entry,'@',2)::time) AT TIME ZONE 'Asia/Seoul' AS slot
    FROM public.programs p CROSS JOIN LATERAL unnest(p.weekly_starts) entry
    WHERE p.organization_id=p_org AND p.program_id=prog AND left(entry,1)::int=extract(dow FROM p_day)::int
      AND make_interval(mins=>p.duration_minutes)=b-a
    UNION
    SELECT s.start_time FROM public.schedules s WHERE s.organization_id=p_org AND s.program_id=prog
      AND s.start_time>=p_day::timestamp AT TIME ZONE 'Asia/Seoul'
      AND s.start_time<(p_day+1)::timestamp AT TIME ZONE 'Asia/Seoul'
      AND s.cancelled_at IS NULL AND s.end_time-s.start_time=b-a
  ) q WHERE slot<>a AND slot>clock_timestamp() AND extract(second FROM slot)=0
    AND public.session_closure(p_org,prog,slot,slot+(b-a)) IS NULL ORDER BY slot LIMIT 24 LOOP
    summary:=public.manage_session(p_org,p_input||jsonb_build_object('destination',t));
    options:=options||jsonb_build_array(jsonb_build_object('time',to_char(t AT TIME ZONE 'Asia/Seoul','HH24:MI'),
      'seats',summary->'seats','conflicts',summary->'conflicts','count',summary->'count'));
  END LOOP;
  RETURN options;
END $$;
REVOKE ALL ON FUNCTION public.session_move_options(uuid,jsonb,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.session_move_options(uuid,jsonb,date) TO authenticated;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.admin_class_sessions(p_org uuid,p_date date,p_program bigint DEFAULT NULL,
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
    SELECT p.program_id,p.title,p.max_capacity,p.duration_minutes,p.weekly_starts,p.status,p.booking_entitlement_mode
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
    UNION ALL SELECT x.program_id,x.starts_at,x.ends_at,false FROM public.session_actions x
      WHERE x.organization_id=p_org AND x.closed AND x.reopened_at IS NULL
      AND x.starts_at>=p_date::timestamp AT TIME ZONE 'Asia/Seoul'
      AND x.starts_at<(p_date+1)::timestamp AT TIME ZONE 'Asia/Seoul'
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
        AND seats.remaining>0 AND i.a>now() AND ((c.booking_entitlement_mode='course_period' AND p.class_start_date IS NOT NULL AND p.class_end_date IS NOT NULL AND p_date BETWEEN p.class_start_date AND p.class_end_date) OR (c.booking_entitlement_mode='lesson_pass' AND public.has_usable_lesson_pass(p_org,p.profile_id,c.program_id,p_date)))
        AND NOT EXISTS(SELECT FROM public.schedules s WHERE s.student_id=p.profile_id AND s.cancelled_at IS NULL AND s.start_time<i.b AND s.end_time>i.a)),'[]'::jsonb) END
  FROM sessions i JOIN classes c ON c.program_id=i.program_id
  CROSS JOIN LATERAL (SELECT CASE WHEN public.session_closure(p_org,c.program_id,i.a,i.b) IS NOT NULL THEN 0
     ELSE greatest(0,c.max_capacity-public.program_peak_occupancy(p_org,c.program_id,i.a,i.b)) END remaining) seats
  ORDER BY i.a,c.title,i.b,c.program_id;
END $$;
