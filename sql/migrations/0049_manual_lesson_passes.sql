-- Manual lesson passes. Existing classes and reservations remain course-period based.
ALTER TABLE public.programs ADD COLUMN booking_entitlement_mode text NOT NULL DEFAULT 'course_period'
  CHECK (booking_entitlement_mode IN ('course_period','lesson_pass'));
ALTER TABLE public.schedules
  ADD COLUMN booking_entitlement_mode text NOT NULL DEFAULT 'course_period'
    CHECK (booking_entitlement_mode IN ('course_period','lesson_pass')),
  ADD COLUMN lesson_pass_id uuid;

CREATE TABLE public.lesson_pass_templates (
  template_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(organization_id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100),
  credits integer NOT NULL CHECK (credits BETWEEN 1 AND 999),
  valid_months integer NOT NULL CHECK (valid_months BETWEEN 1 AND 120),
  program_ids bigint[] NOT NULL CHECK (cardinality(program_ids)>0),
  archived boolean NOT NULL DEFAULT false,
  version integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE public.lesson_passes (
  pass_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(organization_id) ON DELETE RESTRICT,
  student_id uuid NOT NULL REFERENCES public.profiles(profile_id) ON DELETE RESTRICT,
  template_id uuid REFERENCES public.lesson_pass_templates(template_id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100),
  initial_credits integer NOT NULL CHECK (initial_credits BETWEEN 1 AND 999),
  total_credits integer NOT NULL CHECK (total_credits BETWEEN 0 AND 999),
  starts_on date NOT NULL,
  expires_on date NOT NULL,
  program_ids bigint[] NOT NULL CHECK (cardinality(program_ids)>0),
  issue_reason text NOT NULL CHECK (length(btrim(issue_reason)) BETWEEN 1 AND 500),
  internal_note text NOT NULL DEFAULT '' CHECK (length(internal_note)<=2000),
  issued_by uuid NOT NULL REFERENCES public.profiles(profile_id) ON DELETE RESTRICT,
  cancelled_at timestamptz,
  version integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(pass_id,organization_id,student_id),
  CHECK (isfinite(starts_on) AND isfinite(expires_on) AND expires_on>=starts_on),
  FOREIGN KEY(organization_id,student_id) REFERENCES public.organization_members(organization_id,profile_id) ON DELETE RESTRICT
);
CREATE INDEX lesson_passes_member_idx ON public.lesson_passes(organization_id,student_id,expires_on);
ALTER TABLE public.schedules ADD CONSTRAINT schedules_lesson_pass_owner_fk
  FOREIGN KEY(lesson_pass_id,organization_id,student_id)
  REFERENCES public.lesson_passes(pass_id,organization_id,student_id) ON DELETE RESTRICT;
ALTER TABLE public.schedules ADD CONSTRAINT schedules_lesson_pass_mode_check
  CHECK ((booking_entitlement_mode='lesson_pass')=(lesson_pass_id IS NOT NULL));

-- No FK to schedules: physical cancellation must not erase the financial-use history.
CREATE TABLE public.lesson_pass_allocations (
  allocation_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pass_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  student_id uuid NOT NULL,
  schedule_id bigint NOT NULL,
  program_id bigint NOT NULL,
  start_time timestamptz NOT NULL,
  end_time timestamptz NOT NULL,
  snapshot jsonb NOT NULL,
  refunded_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY(pass_id,organization_id,student_id) REFERENCES public.lesson_passes(pass_id,organization_id,student_id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX lesson_pass_live_allocation_idx ON public.lesson_pass_allocations(schedule_id) WHERE closed_at IS NULL;
CREATE INDEX lesson_pass_debits_idx ON public.lesson_pass_allocations(pass_id) WHERE refunded_at IS NULL;
CREATE TABLE public.lesson_pass_events (
  event_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  organization_id uuid NOT NULL,
  pass_id uuid NOT NULL REFERENCES public.lesson_passes(pass_id) ON DELETE RESTRICT,
  allocation_id uuid REFERENCES public.lesson_pass_allocations(allocation_id) ON DELETE RESTRICT,
  kind text NOT NULL CHECK(kind IN ('ISSUE','DEBIT','REFUND','RECHARGE','ADJUST','EXTEND','SHORTEN','REVOKE','MOVE')),
  delta integer NOT NULL DEFAULT 0,
  actor_id uuid,
  reason text NOT NULL,
  internal_note text NOT NULL DEFAULT '',
  snapshot jsonb NOT NULL DEFAULT '{}',
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX lesson_pass_events_pass_idx ON public.lesson_pass_events(pass_id,event_id);
CREATE TABLE public.lesson_pass_requests (
  organization_id uuid NOT NULL,
  request_key uuid NOT NULL,
  operation text NOT NULL,
  payload jsonb NOT NULL,
  result jsonb NOT NULL,
  PRIMARY KEY(organization_id,request_key)
);

-- RPC-only data access: student reads are explicitly projected without internal notes.
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['lesson_pass_templates','lesson_passes','lesson_pass_allocations','lesson_pass_events','lesson_pass_requests'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated,service_role',t);
  END LOOP;
END $$;
CREATE FUNCTION public.protect_lesson_pass_events() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$ BEGIN
  RAISE EXCEPTION 'lesson_pass_events_immutable';
END $$;
CREATE TRIGGER protect_lesson_pass_events BEFORE UPDATE OR DELETE ON public.lesson_pass_events
FOR EACH ROW EXECUTE FUNCTION public.protect_lesson_pass_events();
--> statement-breakpoint
CREATE FUNCTION public.lesson_pass_remaining(p_id uuid) RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT p.total_credits-(SELECT count(*)::int FROM public.lesson_pass_allocations a WHERE a.pass_id=p.pass_id AND a.refunded_at IS NULL)
  FROM public.lesson_passes p WHERE p.pass_id=p_id;
$$;
CREATE FUNCTION public.require_lesson_pass_admin(p_org uuid) RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$ BEGIN
  IF auth.uid() IS NULL OR NOT public.is_account_access_allowed() OR NOT public.is_org_admin(p_org) THEN
    RAISE EXCEPTION 'lesson_pass_not_authorized' USING ERRCODE='42501';
  END IF;
END $$;
CREATE FUNCTION public.validate_lesson_pass_programs(p_org uuid,p_programs bigint[]) RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$ BEGIN
  IF coalesce(cardinality(p_programs),0) NOT BETWEEN 1 AND 1000
    OR cardinality(p_programs)<>(SELECT count(DISTINCT id) FROM unnest(p_programs) id)
    OR EXISTS(SELECT FROM unnest(p_programs) id WHERE NOT EXISTS
      (SELECT FROM public.programs p WHERE p.program_id=id AND p.organization_id=p_org AND p.status='ACTIVE')) THEN
    RAISE EXCEPTION 'lesson_pass_invalid_programs';
  END IF;
END $$;
CREATE FUNCTION public.record_lesson_pass_event(p_pass uuid,p_kind text,p_delta integer,p_reason text,
  p_allocation uuid DEFAULT NULL,p_note text DEFAULT '',p_snapshot jsonb DEFAULT '{}') RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
  INSERT INTO public.lesson_pass_events(organization_id,pass_id,allocation_id,kind,delta,actor_id,reason,internal_note,snapshot)
  SELECT organization_id,pass_id,p_allocation,p_kind,p_delta,public.get_current_profile_id(),p_reason,p_note,p_snapshot
  FROM public.lesson_passes WHERE pass_id=p_pass;
$$;

CREATE FUNCTION public.save_lesson_pass_template(p_org uuid,p_values jsonb,p_id uuid DEFAULT NULL,p_version integer DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE t public.lesson_pass_templates%ROWTYPE; ids bigint[];
BEGIN
  PERFORM public.require_lesson_pass_admin(p_org);
  PERFORM pg_advisory_xact_lock(hashtextextended('schedule-org:'||p_org::text,0));
  SELECT array_agg(value::bigint) INTO ids FROM jsonb_array_elements_text(p_values->'program_ids');
  IF p_id IS NULL THEN
    PERFORM public.validate_lesson_pass_programs(p_org,ids);
    INSERT INTO public.lesson_pass_templates(organization_id,name,credits,valid_months,program_ids)
    VALUES(p_org,btrim(p_values->>'name'),(p_values->>'credits')::int,(p_values->>'valid_months')::int,ids)
    RETURNING template_id INTO p_id;
  ELSE
    SELECT * INTO t FROM public.lesson_pass_templates WHERE template_id=p_id AND organization_id=p_org FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'lesson_pass_not_found'; END IF;
    IF p_version IS DISTINCT FROM t.version THEN RAISE EXCEPTION 'lesson_pass_conflict'; END IF;
    IF ids IS DISTINCT FROM t.program_ids THEN PERFORM public.validate_lesson_pass_programs(p_org,ids); END IF;
    UPDATE public.lesson_pass_templates SET name=btrim(p_values->>'name'),credits=(p_values->>'credits')::int,
      valid_months=(p_values->>'valid_months')::int,program_ids=ids,archived=coalesce((p_values->>'archived')::boolean,t.archived),version=version+1
    WHERE template_id=p_id;
  END IF;
  RETURN p_id;
END $$;

CREATE FUNCTION public.issue_lesson_passes(p_org uuid,p_request_key uuid,p_values jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE req public.lesson_pass_requests%ROWTYPE; t public.lesson_pass_templates%ROWTYPE;
  ids uuid[]; programs bigint[]; member uuid; id uuid; result jsonb:='[]'; label text; credits int;
  starts date:=(p_values->>'starts_on')::date; ends date:=(p_values->>'expires_on')::date;
BEGIN
  PERFORM public.require_lesson_pass_admin(p_org);
  IF p_request_key IS NULL OR jsonb_typeof(p_values)<>'object' THEN RAISE EXCEPTION 'lesson_pass_invalid_values'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('schedule-org:'||p_org::text,0));
  SELECT * INTO req FROM public.lesson_pass_requests WHERE organization_id=p_org AND request_key=p_request_key;
  IF FOUND THEN
    IF req.operation<>'ISSUE' OR req.payload IS DISTINCT FROM p_values THEN RAISE EXCEPTION 'lesson_pass_request_conflict'; END IF;
    RETURN req.result;
  END IF;
  SELECT array_agg(value::uuid ORDER BY value) INTO ids FROM jsonb_array_elements_text(p_values->'student_ids');
  IF coalesce(cardinality(ids),0) NOT BETWEEN 1 AND 50 OR cardinality(ids)<>(SELECT count(DISTINCT v) FROM unnest(ids) v) THEN
    RAISE EXCEPTION 'lesson_pass_invalid_students';
  END IF;
  IF nullif(p_values->>'template_id','') IS NOT NULL THEN
    SELECT * INTO t FROM public.lesson_pass_templates WHERE template_id=(p_values->>'template_id')::uuid AND organization_id=p_org AND NOT archived;
    IF NOT FOUND THEN RAISE EXCEPTION 'lesson_pass_template_not_found'; END IF;
    label:=t.name; credits:=t.credits; programs:=t.program_ids;
    ends:=coalesce(ends,(starts+make_interval(months=>t.valid_months))::date);
  ELSE
    label:=btrim(p_values->>'name'); credits:=(p_values->>'credits')::int;
    SELECT array_agg(value::bigint) INTO programs FROM jsonb_array_elements_text(p_values->'program_ids');
  END IF;
  PERFORM public.validate_lesson_pass_programs(p_org,programs);
  IF starts IS NULL OR ends IS NULL OR NOT isfinite(starts) OR NOT isfinite(ends) OR ends<starts
    OR ends<(clock_timestamp() AT TIME ZONE 'Asia/Seoul')::date
    OR coalesce(length(btrim(p_values->>'reason')),0) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'lesson_pass_invalid_values'; END IF;
  FOREACH member IN ARRAY ids LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended('schedule-student:'||member::text,0));
    IF NOT EXISTS(SELECT FROM public.organization_members WHERE organization_id=p_org AND profile_id=member AND role='STUDENT' AND state='NORMAL') THEN
      RAISE EXCEPTION 'lesson_pass_student_not_eligible';
    END IF;
    INSERT INTO public.lesson_passes(organization_id,student_id,template_id,name,initial_credits,total_credits,starts_on,expires_on,program_ids,issue_reason,internal_note,issued_by)
    VALUES(p_org,member,t.template_id,label,credits,credits,starts,ends,programs,btrim(p_values->>'reason'),coalesce(p_values->>'internal_note',''),public.get_current_profile_id())
    RETURNING pass_id INTO id;
    PERFORM public.record_lesson_pass_event(id,'ISSUE',credits,p_values->>'reason',NULL,coalesce(p_values->>'internal_note',''),
      jsonb_build_object('starts_on',starts,'expires_on',ends,'program_ids',programs,'credits',credits,'name',label));
    result:=result||jsonb_build_array(id);
  END LOOP;
  INSERT INTO public.lesson_pass_requests VALUES(p_org,p_request_key,'ISSUE',p_values,result);
  RETURN result;
END $$;

CREATE FUNCTION public.set_program_entitlement_mode(p_org uuid,p_program bigint,p_mode text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$ BEGIN
  PERFORM public.require_lesson_pass_admin(p_org);
  PERFORM pg_advisory_xact_lock(hashtextextended('schedule-org:'||p_org::text,0));
  IF p_mode IS NULL OR p_mode NOT IN ('course_period','lesson_pass') THEN RAISE EXCEPTION 'lesson_pass_invalid_values'; END IF;
  UPDATE public.programs SET booking_entitlement_mode=p_mode WHERE organization_id=p_org AND program_id=p_program;
  IF NOT FOUND THEN RAISE EXCEPTION 'lesson_pass_program_not_found'; END IF;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.pick_lesson_pass(p_org uuid,p_student uuid,p_program bigint,p_date date,p_selected uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
DECLARE id uuid;
BEGIN
  SELECT p.pass_id INTO id FROM public.lesson_passes p WHERE p.organization_id=p_org AND p.student_id=p_student
    AND p.cancelled_at IS NULL AND p_date BETWEEN p.starts_on AND p.expires_on
    AND p.expires_on>=(clock_timestamp() AT TIME ZONE 'Asia/Seoul')::date
    AND p_program=ANY(p.program_ids) AND (p_selected IS NULL OR p.pass_id=p_selected)
    AND public.lesson_pass_remaining(p.pass_id)>0 ORDER BY p.expires_on,p.created_at,p.pass_id LIMIT 1 FOR UPDATE;
  IF id IS NULL THEN RAISE EXCEPTION 'lesson_pass_unavailable'; END IF;
  RETURN id;
END $$;
CREATE FUNCTION public.refund_lesson_allocation(p_id uuid,p_reason text,p_note text DEFAULT '',p_close boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a public.lesson_pass_allocations%ROWTYPE;
BEGIN
  SELECT * INTO a FROM public.lesson_pass_allocations WHERE allocation_id=p_id FOR UPDATE;
  IF a.refunded_at IS NULL THEN
    UPDATE public.lesson_pass_allocations SET refunded_at=clock_timestamp() WHERE allocation_id=p_id;
    UPDATE public.lesson_passes SET version=version+1 WHERE pass_id=a.pass_id;
    PERFORM public.record_lesson_pass_event(a.pass_id,'REFUND',1,p_reason,p_id,p_note,a.snapshot);
  END IF;
  IF p_close THEN UPDATE public.lesson_pass_allocations SET closed_at=clock_timestamp() WHERE allocation_id=p_id; END IF;
END $$;

-- Invoker guard sees the calling DB role before SECURITY DEFINER business triggers.
CREATE FUNCTION public.protect_schedule_lesson_pass() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$ BEGIN
  IF TG_OP='DELETE' THEN
    IF OLD.lesson_pass_id IS NOT NULL AND current_user IN ('authenticated','anon','service_role') THEN
      RAISE EXCEPTION 'lesson_pass_cancel_rpc_required' USING ERRCODE='42501';
    END IF;
    RETURN OLD;
  END IF;
  IF TG_OP='UPDATE' AND (NEW.booking_entitlement_mode,NEW.lesson_pass_id) IS DISTINCT FROM (OLD.booking_entitlement_mode,OLD.lesson_pass_id) THEN
    RAISE EXCEPTION 'lesson_pass_snapshot_immutable' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER a0_protect_schedule_lesson_pass BEFORE UPDATE OR DELETE ON public.schedules
FOR EACH ROW EXECUTE FUNCTION public.protect_schedule_lesson_pass();

CREATE FUNCTION public.apply_schedule_lesson_pass() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a public.lesson_pass_allocations%ROWTYPE; chosen uuid;
  selected uuid:=nullif(current_setting('lestly.selected_lesson_pass',true),'')::uuid;
  day date:=(NEW.start_time AT TIME ZONE 'Asia/Seoul')::date;
  identity_changed boolean:=false; allocation uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('schedule-org:'||NEW.organization_id::text,0));
  IF TG_OP='INSERT' THEN NEW.cancellation_policy:=public.read_cancellation_policy(NEW.organization_id); END IF;
  -- Organization lock already serializes reassignment; lock both members in a stable order.
  IF TG_OP='UPDATE' THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('schedule-student:'||v::text,0)) FROM
      (SELECT DISTINCT v FROM unnest(ARRAY[OLD.student_id,NEW.student_id]) v ORDER BY v) members;
    identity_changed:=(NEW.student_id,NEW.program_id,NEW.start_time,NEW.end_time) IS DISTINCT FROM (OLD.student_id,OLD.program_id,OLD.start_time,OLD.end_time);
    SELECT * INTO a FROM public.lesson_pass_allocations WHERE schedule_id=OLD.schedule_id AND closed_at IS NULL FOR UPDATE;
    IF NOT identity_changed THEN
      IF a.refunded_at IS NOT NULL AND OLD.attendance_status='ABSENT' AND NEW.attendance_status<>'ABSENT' THEN
        IF current_setting('lestly.pass_recharge',true) IS DISTINCT FROM 'on' THEN RAISE EXCEPTION 'lesson_pass_recharge_confirmation_required'; END IF;
        IF EXISTS(SELECT FROM public.lesson_passes WHERE pass_id=a.pass_id AND cancelled_at IS NOT NULL)
          OR public.lesson_pass_remaining(a.pass_id)<1 THEN RAISE EXCEPTION 'lesson_pass_unavailable'; END IF;
        UPDATE public.lesson_pass_allocations SET refunded_at=NULL WHERE allocation_id=a.allocation_id;
        UPDATE public.lesson_passes SET version=version+1 WHERE pass_id=a.pass_id;
        PERFORM public.record_lesson_pass_event(a.pass_id,'RECHARGE',-1,'attendance_correction',a.allocation_id,'',a.snapshot);
      END IF;
      RETURN NEW;
    END IF;
    IF (OLD.lesson_pass_id IS NOT NULL OR NEW.booking_entitlement_mode='lesson_pass') AND (OLD.start_time<=clock_timestamp() OR NEW.start_time<=clock_timestamp()) THEN
      RAISE EXCEPTION 'lesson_pass_started_schedule_locked';
    END IF;
    IF NEW.student_id=OLD.student_id AND NEW.program_id=OLD.program_id THEN
      NEW.booking_entitlement_mode:=OLD.booking_entitlement_mode;
      IF OLD.lesson_pass_id IS NOT NULL AND (selected IS NULL OR selected=OLD.lesson_pass_id) AND EXISTS(SELECT FROM public.lesson_passes p WHERE p.pass_id=OLD.lesson_pass_id
        AND p.cancelled_at IS NULL AND day BETWEEN p.starts_on AND p.expires_on) THEN
        UPDATE public.lesson_pass_allocations SET start_time=NEW.start_time,end_time=NEW.end_time,
          snapshot=snapshot||jsonb_build_object('start_time',NEW.start_time,'end_time',NEW.end_time) WHERE allocation_id=a.allocation_id;
        PERFORM public.record_lesson_pass_event(a.pass_id,'MOVE',0,'schedule_move',a.allocation_id,'',to_jsonb(NEW));
        RETURN NEW;
      ELSIF OLD.lesson_pass_id IS NOT NULL AND selected IS NULL THEN
        RAISE EXCEPTION 'lesson_pass_reselection_required';
      END IF;
    ELSE
      SELECT booking_entitlement_mode INTO NEW.booking_entitlement_mode FROM public.programs WHERE program_id=NEW.program_id AND organization_id=NEW.organization_id;
    END IF;
    IF a.allocation_id IS NOT NULL THEN PERFORM public.refund_lesson_allocation(a.allocation_id,'schedule_reassignment','',true); END IF;
  ELSE
    SELECT booking_entitlement_mode INTO NEW.booking_entitlement_mode FROM public.programs WHERE program_id=NEW.program_id AND organization_id=NEW.organization_id;
  END IF;
  NEW.lesson_pass_id:=NULL;
  IF NEW.booking_entitlement_mode='lesson_pass' THEN
    IF auth.uid() IS NOT NULL AND NEW.start_time<=clock_timestamp() THEN RAISE EXCEPTION 'lesson_pass_started_schedule_locked'; END IF;
    chosen:=public.pick_lesson_pass(NEW.organization_id,NEW.student_id,NEW.program_id,day,selected);
    NEW.lesson_pass_id:=chosen;
    INSERT INTO public.lesson_pass_allocations(pass_id,organization_id,student_id,schedule_id,program_id,start_time,end_time,snapshot)
    VALUES(chosen,NEW.organization_id,NEW.student_id,NEW.schedule_id,NEW.program_id,NEW.start_time,NEW.end_time,
      jsonb_build_object('schedule_id',NEW.schedule_id,'student_id',NEW.student_id,'program_id',NEW.program_id,'start_time',NEW.start_time,'end_time',NEW.end_time,'policy_version',1))
    RETURNING allocation_id INTO allocation;
    UPDATE public.lesson_passes SET version=version+1 WHERE pass_id=chosen;
    PERFORM public.record_lesson_pass_event(chosen,'DEBIT',-1,'booking',allocation,'',to_jsonb(NEW));
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER a1_apply_schedule_lesson_pass BEFORE INSERT OR UPDATE ON public.schedules
FOR EACH ROW EXECUTE FUNCTION public.apply_schedule_lesson_pass();

CREATE FUNCTION public.close_schedule_lesson_pass() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a public.lesson_pass_allocations%ROWTYPE; restore boolean; why text;
BEGIN
  IF OLD.lesson_pass_id IS NULL THEN RETURN OLD; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('schedule-org:'||OLD.organization_id::text,0));
  PERFORM pg_advisory_xact_lock(hashtextextended('schedule-student:'||OLD.student_id::text,0));
  SELECT * INTO a FROM public.lesson_pass_allocations WHERE schedule_id=OLD.schedule_id AND closed_at IS NULL FOR UPDATE;
  why:=nullif(current_setting('lestly.pass_cancel_reason',true),'');
  IF current_setting('lestly.lifecycle_cancel',true)='on' THEN restore:=true; why:='membership_lifecycle';
  ELSIF why IS NOT NULL THEN
    restore:=coalesce(nullif(current_setting('lestly.pass_cancel_restore',true),'')::boolean,
      why='company' OR public.cancellation_allowed(OLD.start_time,OLD.cancellation_policy,clock_timestamp()));
  ELSE RAISE EXCEPTION 'lesson_pass_cancel_rpc_required'; END IF;
  IF restore THEN PERFORM public.refund_lesson_allocation(a.allocation_id,why,coalesce(current_setting('lestly.pass_cancel_note',true),''),true);
  ELSE UPDATE public.lesson_pass_allocations SET closed_at=clock_timestamp() WHERE allocation_id=a.allocation_id; END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER a1_close_schedule_lesson_pass BEFORE DELETE ON public.schedules
FOR EACH ROW EXECUTE FUNCTION public.close_schedule_lesson_pass();
--> statement-breakpoint
CREATE FUNCTION public.cancel_lesson_schedule(p_org uuid,p_schedule bigint,p_scope text DEFAULT 'single',p_reason text DEFAULT 'member',
  p_restore boolean DEFAULT NULL,p_note text DEFAULT '') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.schedules%ROWTYPE; r public.schedules%ROWTYPE; admin boolean; n integer:=0;
  old_reason text:=current_setting('lestly.pass_cancel_reason',true);
  old_restore text:=current_setting('lestly.pass_cancel_restore',true);
  old_note text:=current_setting('lestly.pass_cancel_note',true);
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_account_access_allowed() THEN RAISE EXCEPTION 'lesson_pass_not_authorized' USING ERRCODE='42501'; END IF;
  admin:=public.is_org_admin(p_org);
  IF p_scope IS NULL OR p_scope NOT IN ('single','future') OR p_reason IS NULL OR p_reason NOT IN ('member','company') OR length(p_note)>2000 THEN
    RAISE EXCEPTION 'lesson_pass_invalid_values';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('schedule-org:'||p_org::text,0));
  SELECT * INTO s FROM public.schedules WHERE schedule_id=p_schedule AND organization_id=p_org;
  IF NOT FOUND THEN RETURN jsonb_build_object('cancelled',0); END IF;
  IF NOT admin AND (s.student_id IS DISTINCT FROM public.get_current_profile_id() OR p_scope<>'single' OR p_reason<>'member' OR p_restore=false
    OR NOT EXISTS(SELECT FROM public.organization_members WHERE organization_id=p_org AND profile_id=s.student_id AND role='STUDENT' AND state='NORMAL')) THEN
    RAISE EXCEPTION 'lesson_pass_not_authorized' USING ERRCODE='42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('schedule-student:'||s.student_id::text,0));
  IF s.start_time<=clock_timestamp() OR s.cancelled_at IS NOT NULL THEN RAISE EXCEPTION 'schedule_cancellation_not_allowed'; END IF;
  FOR r IN SELECT * FROM public.schedules WHERE organization_id=p_org AND student_id=s.student_id AND cancelled_at IS NULL
    AND (schedule_id=s.schedule_id OR (p_scope='future' AND coalesce(parent_schedule_id,schedule_id)=coalesce(s.parent_schedule_id,s.schedule_id) AND start_time>=s.start_time))
    ORDER BY schedule_id FOR UPDATE LOOP
    IF NOT admin AND NOT public.cancellation_allowed(r.start_time,r.cancellation_policy,clock_timestamp()) THEN RAISE EXCEPTION 'schedule_cancellation_not_allowed'; END IF;
    IF p_reason='company' AND p_restore=false THEN RAISE EXCEPTION 'lesson_pass_company_refund_required'; END IF;
    IF admin AND p_restore IS NOT NULL AND p_restore IS DISTINCT FROM (p_reason='company' OR public.cancellation_allowed(r.start_time,r.cancellation_policy,clock_timestamp()))
      AND coalesce(length(btrim(p_note)),0)=0 THEN RAISE EXCEPTION 'lesson_pass_reason_required'; END IF;
    PERFORM set_config('lestly.pass_cancel_reason',p_reason,true);
    PERFORM set_config('lestly.pass_cancel_restore',coalesce(p_restore::text,''),true);
    PERFORM set_config('lestly.pass_cancel_note',p_note,true);
    DELETE FROM public.schedules WHERE schedule_id=r.schedule_id;
    n:=n+1;
  END LOOP;
  PERFORM set_config('lestly.pass_cancel_reason',coalesce(old_reason,''),true);
  PERFORM set_config('lestly.pass_cancel_restore',coalesce(old_restore,''),true);
  PERFORM set_config('lestly.pass_cancel_note',coalesce(old_note,''),true);
  RETURN jsonb_build_object('cancelled',n);
END $$;

CREATE FUNCTION public.book_student_lesson_schedule(p_org uuid,p_program bigint,p_start timestamptz,p_end timestamptz,
  p_expected_policy jsonb,p_accept_no_cancellation boolean,p_pass uuid DEFAULT NULL,p_request_key uuid DEFAULT NULL)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE old_selection text:=current_setting('lestly.selected_lesson_pass',true); id bigint;
  req public.lesson_pass_requests%ROWTYPE; payload jsonb:=jsonb_build_array(public.get_current_profile_id(),p_program,p_start,p_end,p_expected_policy,p_accept_no_cancellation,p_pass);
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_account_access_allowed() OR NOT EXISTS(SELECT FROM public.organization_members
    WHERE organization_id=p_org AND profile_id=public.get_current_profile_id() AND role='STUDENT' AND state='NORMAL') THEN
    RAISE EXCEPTION 'schedule_not_authorized' USING ERRCODE='42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('schedule-org:'||p_org::text,0));
  IF p_request_key IS NOT NULL THEN
    SELECT * INTO req FROM public.lesson_pass_requests WHERE organization_id=p_org AND request_key=p_request_key;
    IF FOUND THEN
      IF req.operation<>'BOOK' OR req.payload IS DISTINCT FROM payload THEN RAISE EXCEPTION 'lesson_pass_request_conflict'; END IF;
      RETURN (req.result#>>'{}')::bigint;
    END IF;
  END IF;
  IF NOT EXISTS(SELECT FROM public.programs WHERE organization_id=p_org AND program_id=p_program AND status='ACTIVE' AND booking_entitlement_mode='lesson_pass') THEN RAISE EXCEPTION 'lesson_pass_conflict'; END IF;
  PERFORM set_config('lestly.selected_lesson_pass',coalesce(p_pass::text,''),true);
  id:=public.book_student_schedule_with_policy(p_org,p_program,p_start,p_end,p_expected_policy,p_accept_no_cancellation);
  PERFORM set_config('lestly.selected_lesson_pass',coalesce(old_selection,''),true);
  IF p_request_key IS NOT NULL THEN INSERT INTO public.lesson_pass_requests VALUES(p_org,p_request_key,'BOOK',payload,to_jsonb(id)); END IF;
  RETURN id;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.lesson_pass_impact(p_org uuid,p_id uuid,p_end date DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE p public.lesson_passes%ROWTYPE; ids jsonb; ongoing boolean;
BEGIN
  PERFORM public.require_lesson_pass_admin(p_org);
  PERFORM pg_advisory_xact_lock(hashtextextended('schedule-org:'||p_org::text,0));
  SELECT * INTO p FROM public.lesson_passes WHERE pass_id=p_id AND organization_id=p_org;
  IF NOT FOUND THEN RAISE EXCEPTION 'lesson_pass_not_found'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',s.schedule_id,'start_time',s.start_time,'attendance_version',s.attendance_version) ORDER BY s.schedule_id),'[]') INTO ids
    FROM public.schedules s WHERE s.lesson_pass_id=p_id AND s.cancelled_at IS NULL AND s.start_time>clock_timestamp()
      AND (p_end IS NULL OR (s.start_time AT TIME ZONE 'Asia/Seoul')::date>p_end);
  SELECT EXISTS(SELECT FROM public.schedules WHERE lesson_pass_id=p_id AND cancelled_at IS NULL AND start_time<=clock_timestamp() AND end_time>clock_timestamp()) INTO ongoing;
  RETURN jsonb_build_object('schedules',ids,'cancel_count',jsonb_array_length(ids),'in_progress',ongoing,
    'token',md5(jsonb_build_array(p.pass_id,p.version,p_end,ids,ongoing)::text));
END $$;

CREATE FUNCTION public.manage_lesson_pass(p_org uuid,p_id uuid,p_version integer,p_request_key uuid,p_values jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE p public.lesson_passes%ROWTYPE; req public.lesson_pass_requests%ROWTYPE; impact jsonb; result jsonb; r record;
  op text:=p_values->>'operation'; reason text:=btrim(p_values->>'reason'); ends date:=(p_values->>'expires_on')::date; delta int:=(p_values->>'delta')::int;
  payload jsonb:=jsonb_build_array(p_id,p_version,p_values);
BEGIN
  PERFORM public.require_lesson_pass_admin(p_org);
  IF p_request_key IS NULL OR coalesce(length(reason),0) NOT BETWEEN 1 AND 500 OR op IS NULL OR op NOT IN ('adjust','extend','shorten','revoke') THEN
    RAISE EXCEPTION 'lesson_pass_invalid_values'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('schedule-org:'||p_org::text,0));
  SELECT * INTO req FROM public.lesson_pass_requests WHERE organization_id=p_org AND request_key=p_request_key;
  IF FOUND THEN
    IF req.operation<>'MANAGE' OR req.payload IS DISTINCT FROM payload THEN RAISE EXCEPTION 'lesson_pass_request_conflict'; END IF;
    RETURN req.result;
  END IF;
  SELECT * INTO p FROM public.lesson_passes WHERE pass_id=p_id AND organization_id=p_org FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'lesson_pass_not_found'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('schedule-student:'||p.student_id::text,0));
  IF p.version IS DISTINCT FROM p_version THEN RAISE EXCEPTION 'lesson_pass_conflict'; END IF;
  IF p.cancelled_at IS NOT NULL THEN RAISE EXCEPTION 'lesson_pass_revoked'; END IF;
  IF op='adjust' THEN
    IF delta IS NULL OR delta=0 OR p.total_credits+delta NOT BETWEEN 0 AND 999 OR public.lesson_pass_remaining(p_id)+delta<0 THEN
      RAISE EXCEPTION 'lesson_pass_invalid_adjustment'; END IF;
    UPDATE public.lesson_passes SET total_credits=total_credits+delta,version=version+1 WHERE pass_id=p_id;
    PERFORM public.record_lesson_pass_event(p_id,'ADJUST',delta,reason,NULL,'',jsonb_build_object('before',p.total_credits,'after',p.total_credits+delta));
  ELSIF op IN ('extend','shorten') THEN
    IF ends IS NULL OR NOT isfinite(ends) OR ends<p.starts_on OR (op='extend' AND ends<=p.expires_on) OR (op='shorten' AND ends>=p.expires_on) THEN
      RAISE EXCEPTION 'lesson_pass_invalid_values'; END IF;
    IF op='shorten' THEN
      IF EXISTS(SELECT FROM public.lesson_pass_allocations WHERE pass_id=p_id AND refunded_at IS NULL AND start_time<=clock_timestamp() AND (start_time AT TIME ZONE 'Asia/Seoul')::date>ends) THEN
        RAISE EXCEPTION 'lesson_pass_used_period_locked'; END IF;
      impact:=public.lesson_pass_impact(p_org,p_id,ends);
    END IF;
  ELSE
    impact:=public.lesson_pass_impact(p_org,p_id,NULL);
    IF (impact->>'in_progress')::boolean THEN RAISE EXCEPTION 'lesson_pass_in_progress'; END IF;
  END IF;
  IF impact IS NOT NULL THEN
    IF p_values->>'confirmation' IS DISTINCT FROM impact->>'token' THEN RAISE EXCEPTION 'lesson_pass_confirmation_required' USING DETAIL=impact::text; END IF;
    FOR r IN SELECT (value->>'id')::bigint id FROM jsonb_array_elements(impact->'schedules') LOOP
      PERFORM public.cancel_lesson_schedule(p_org,r.id,'single','company',true,reason);
    END LOOP;
  END IF;
  IF op IN ('extend','shorten') THEN
    UPDATE public.lesson_passes SET expires_on=ends,version=version+1 WHERE pass_id=p_id;
    PERFORM public.record_lesson_pass_event(p_id,CASE WHEN op='extend' THEN 'EXTEND' ELSE 'SHORTEN' END,0,reason,NULL,'',jsonb_build_object('before',p.expires_on,'after',ends));
  ELSIF op='revoke' THEN
    UPDATE public.lesson_passes SET cancelled_at=clock_timestamp(),version=version+1 WHERE pass_id=p_id;
    PERFORM public.record_lesson_pass_event(p_id,'REVOKE',0,reason);
  END IF;
  SELECT jsonb_build_object('pass_id',pass_id,'version',version,'remaining',public.lesson_pass_remaining(pass_id)) INTO result FROM public.lesson_passes WHERE pass_id=p_id;
  INSERT INTO public.lesson_pass_requests VALUES(p_org,p_request_key,'MANAGE',payload,result);
  RETURN result;
END $$;

CREATE FUNCTION public.refund_lesson_attendance(p_org uuid,p_schedule bigint,p_reason text,p_version integer) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a public.lesson_pass_allocations%ROWTYPE; s public.schedules%ROWTYPE;
BEGIN
  PERFORM public.require_lesson_pass_admin(p_org);
  IF coalesce(length(btrim(p_reason)),0) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'lesson_pass_reason_required'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('schedule-org:'||p_org::text,0));
  SELECT * INTO s FROM public.schedules WHERE organization_id=p_org AND schedule_id=p_schedule;
  IF NOT FOUND OR s.lesson_pass_id IS NULL OR s.start_time>clock_timestamp() THEN RAISE EXCEPTION 'lesson_pass_started_required'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('schedule-student:'||s.student_id::text,0));
  IF s.attendance_version IS DISTINCT FROM p_version THEN RAISE EXCEPTION 'attendance_conflict'; END IF;
  SELECT * INTO a FROM public.lesson_pass_allocations WHERE schedule_id=p_schedule AND closed_at IS NULL;
  PERFORM public.refund_lesson_allocation(a.allocation_id,'attendance_exception',p_reason);
END $$;

CREATE FUNCTION public.save_attendance_with_passes(p_org uuid,p_changes jsonb,p_confirm_recharge boolean DEFAULT false) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE old_flag text:=current_setting('lestly.pass_recharge',true); n int;
BEGIN
  PERFORM public.require_lesson_pass_admin(p_org);
  PERFORM set_config('lestly.pass_recharge',CASE WHEN p_confirm_recharge THEN 'on' ELSE '' END,true);
  n:=public.save_attendance(p_org,p_changes);
  PERFORM set_config('lestly.pass_recharge',coalesce(old_flag,''),true);
  RETURN n;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.get_lesson_passes(p_org uuid,p_student uuid DEFAULT NULL,p_program bigint DEFAULT NULL,p_date date DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE admin boolean; result jsonb; member uuid:=public.get_current_profile_id();
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_account_access_allowed() THEN RAISE EXCEPTION 'lesson_pass_not_authorized' USING ERRCODE='42501'; END IF;
  admin:=public.is_org_admin(p_org);
  IF NOT admin AND (p_student IS NOT NULL AND p_student<>member OR NOT EXISTS(SELECT FROM public.organization_members
    WHERE organization_id=p_org AND profile_id=member AND role='STUDENT' AND state IN ('NORMAL','GRADUATE'))) THEN
    RAISE EXCEPTION 'lesson_pass_not_authorized' USING ERRCODE='42501'; END IF;
  SELECT coalesce(jsonb_agg(row_data ORDER BY expires_on,created_at,pass_id),'[]') INTO result FROM (
    SELECT p.expires_on,p.created_at,p.pass_id,
      jsonb_build_object('pass_id',p.pass_id,'student_id',p.student_id,'name',p.name,'initial_credits',p.initial_credits,'total_credits',p.total_credits,
        'remaining',public.lesson_pass_remaining(p.pass_id),'starts_on',p.starts_on,'expires_on',p.expires_on,'program_ids',p.program_ids,
        'cancelled_at',p.cancelled_at,'version',p.version,'created_at',p.created_at,
        'reserved',(SELECT count(*) FROM public.lesson_pass_allocations a WHERE a.pass_id=p.pass_id AND a.refunded_at IS NULL AND a.closed_at IS NULL AND a.start_time>now()),
        'used',(SELECT count(*) FROM public.lesson_pass_allocations a WHERE a.pass_id=p.pass_id AND a.refunded_at IS NULL AND (a.closed_at IS NOT NULL OR a.start_time<=now())),
        'usable',EXISTS(SELECT FROM public.organization_members m WHERE m.organization_id=p.organization_id AND m.profile_id=p.student_id AND m.role='STUDENT' AND m.state='NORMAL') AND p.cancelled_at IS NULL AND p.expires_on>=(now() AT TIME ZONE 'Asia/Seoul')::date
          AND coalesce(p_date,(now() AT TIME ZONE 'Asia/Seoul')::date) BETWEEN p.starts_on AND p.expires_on AND public.lesson_pass_remaining(p.pass_id)>0
          AND (p_program IS NULL OR p_program=ANY(p.program_ids) AND EXISTS(SELECT FROM public.programs c WHERE c.program_id=p_program AND c.organization_id=p_org AND c.status='ACTIVE')))
      || CASE WHEN admin THEN jsonb_build_object('internal_note',p.internal_note,'issue_reason',p.issue_reason,'issued_by',p.issued_by) ELSE '{}'::jsonb END row_data
    FROM public.lesson_passes p WHERE p.organization_id=p_org
      AND (CASE WHEN admin THEN p_student IS NULL OR p.student_id=p_student ELSE p.student_id=member END)
  ) rows;
  RETURN result;
END $$;

CREATE FUNCTION public.get_lesson_pass_history(p_org uuid,p_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE p public.lesson_passes%ROWTYPE; admin boolean;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_account_access_allowed() THEN RAISE EXCEPTION 'lesson_pass_not_authorized' USING ERRCODE='42501'; END IF;
  SELECT * INTO p FROM public.lesson_passes WHERE organization_id=p_org AND pass_id=p_id;
  admin:=public.is_org_admin(p_org);
  IF NOT FOUND OR (NOT admin AND (p.student_id IS DISTINCT FROM public.get_current_profile_id() OR NOT EXISTS(SELECT FROM public.organization_members
    WHERE organization_id=p_org AND profile_id=p.student_id AND role='STUDENT' AND state IN ('NORMAL','GRADUATE')))) THEN
    RAISE EXCEPTION 'lesson_pass_not_authorized' USING ERRCODE='42501'; END IF;
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('event_id',e.event_id,'kind',e.kind,'delta',e.delta,'recorded_at',e.recorded_at,
    'allocation_id',e.allocation_id,'schedule',CASE WHEN e.allocation_id IS NOT NULL THEN jsonb_build_object('schedule_id',e.snapshot->'schedule_id','student_id',e.snapshot->'student_id','program_id',e.snapshot->'program_id','start_time',e.snapshot->'start_time','end_time',e.snapshot->'end_time') END)
    || CASE WHEN admin THEN jsonb_build_object('actor_id',e.actor_id,'reason',e.reason,'internal_note',e.internal_note,'snapshot',e.snapshot) ELSE '{}'::jsonb END
    ORDER BY e.event_id DESC),'[]') FROM public.lesson_pass_events e LEFT JOIN public.lesson_pass_allocations a USING(allocation_id)
    WHERE e.pass_id=p_id);
END $$;
CREATE FUNCTION public.get_lesson_pass_templates(p_org uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$ BEGIN
  PERFORM public.require_lesson_pass_admin(p_org);
  RETURN (SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY created_at,template_id),'[]') FROM public.lesson_pass_templates t WHERE organization_id=p_org);
END $$;
--> statement-breakpoint
CREATE FUNCTION public.create_admin_pass_booking_batch(p_org uuid,p_program bigint,p_students uuid[],p_date date,p_times time[],
  p_minutes integer,p_weekly boolean,p_regular boolean,p_end_date date DEFAULT NULL,p_count integer DEFAULT NULL,
  p_request_key uuid DEFAULT NULL,p_pass uuid DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE program public.programs%ROWTYPE; member uuid; day date; chosen time; starts timestamptz;
  n integer; week integer; rows jsonb; rule text; occurrence record; roots jsonb; root_id bigint; old_selection text:=current_setting('lestly.selected_lesson_pass',true);
  req public.lesson_pass_requests%ROWTYPE;
  payload jsonb:=jsonb_build_array(p_program,p_students,p_date,p_times,p_minutes,p_weekly,p_regular,p_end_date,p_count,p_pass);
BEGIN
  PERFORM public.require_lesson_pass_admin(p_org);
  IF p_date IS NULL OR NOT isfinite(p_date) OR p_weekly IS NULL OR p_regular IS NULL OR p_minutes IS NULL OR p_minutes NOT BETWEEN 1 AND 1440
    OR coalesce(cardinality(p_students),0) NOT BETWEEN 1 AND 50 OR coalesce(cardinality(p_times),0) NOT BETWEEN 1 AND 48
    OR cardinality(p_students)<>(SELECT count(DISTINCT v) FROM unnest(p_students) v)
    OR cardinality(p_times)<>(SELECT count(DISTINCT v) FROM unnest(p_times) v)
    OR EXISTS(SELECT FROM unnest(p_times) t WHERE t IS NULL OR t>=time '24:00' OR extract(second FROM t)<>0)
    OR (p_weekly AND ((p_end_date IS NULL)=(p_count IS NULL)))
    OR (p_end_date IS NOT NULL AND (NOT isfinite(p_end_date) OR p_end_date<p_date OR p_end_date>p_date+3650))
    OR (p_count IS NOT NULL AND p_count NOT BETWEEN 1 AND 999) THEN RAISE EXCEPTION 'schedule_invalid_batch'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('schedule-org:'||p_org::text,0));
  SELECT * INTO program FROM public.programs WHERE organization_id=p_org AND program_id=p_program AND status='ACTIVE' AND booking_entitlement_mode='lesson_pass';
  IF NOT FOUND THEN RAISE EXCEPTION 'schedule_program_not_eligible'; END IF;
  IF p_pass IS NOT NULL AND cardinality(p_students)<>1 THEN RAISE EXCEPTION 'lesson_pass_invalid_students'; END IF;
  IF p_request_key IS NOT NULL THEN
    SELECT * INTO req FROM public.lesson_pass_requests WHERE organization_id=p_org AND request_key=p_request_key;
    IF FOUND THEN
      IF req.operation<>'ADMIN_BOOK' OR req.payload IS DISTINCT FROM payload THEN RAISE EXCEPTION 'lesson_pass_request_conflict'; END IF;
      RETURN;
    END IF;
  END IF;
  PERFORM set_config('lestly.selected_lesson_pass',coalesce(p_pass::text,''),true);
  FOR member IN SELECT v FROM unnest(p_students) v ORDER BY v LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended('schedule-student:'||member::text,0));
    IF NOT EXISTS(SELECT FROM public.organization_members WHERE organization_id=p_org AND profile_id=member AND role='STUDENT' AND state='NORMAL') THEN
      RAISE EXCEPTION 'schedule_student_not_eligible'; END IF;
    rows:='[]'; week:=0; n:=0;
    LOOP
      day:=p_date+week*7;
      EXIT WHEN p_weekly AND p_end_date IS NOT NULL AND day>p_end_date;
      FOR chosen IN SELECT t FROM unnest(p_times) t ORDER BY t LOOP
        EXIT WHEN p_count IS NOT NULL AND n>=p_count;
        IF p_regular AND (program.weekly_starts IS NULL OR NOT (extract(dow FROM day)::int||'@'||to_char(chosen,'HH24:MI'))=ANY(program.weekly_starts)
          OR p_minutes<>program.duration_minutes) THEN RAISE EXCEPTION 'schedule_time_not_allowed'; END IF;
        starts:=(day+chosen) AT TIME ZONE 'Asia/Seoul';
        rows:=rows||jsonb_build_array(jsonb_build_object('start_time',starts,'end_time',starts+make_interval(mins=>p_minutes)));
        n:=n+1;
      END LOOP;
      week:=week+1;
      EXIT WHEN NOT p_weekly OR p_count IS NOT NULL AND n>=p_count;
      IF week>1000 OR n>5000 THEN RAISE EXCEPTION 'schedule_invalid_batch'; END IF;
    END LOOP;
    -- Allocate chronologically across all times so expiring passes are used first.
    roots:='{}';
    FOR occurrence IN SELECT (v->>'start_time')::timestamptz a,(v->>'end_time')::timestamptz b
      FROM jsonb_array_elements(rows) v ORDER BY (v->>'start_time')::timestamptz LOOP
      chosen:=(occurrence.a AT TIME ZONE 'Asia/Seoul')::time;
      root_id:=(roots->>chosen::text)::bigint;
      rule:=CASE WHEN p_weekly AND root_id IS NULL THEN 'FREQ=WEEKLY;COUNT='||(SELECT count(*) FROM jsonb_array_elements(rows) v WHERE ((v->>'start_time')::timestamptz AT TIME ZONE 'Asia/Seoul')::time=chosen) END;
      INSERT INTO public.schedules(organization_id,student_id,program_id,start_time,end_time,parent_schedule_id,rrule)
      VALUES(p_org,member,p_program,occurrence.a,occurrence.b,CASE WHEN p_weekly THEN root_id END,rule)
      RETURNING schedule_id INTO n;
      IF root_id IS NULL THEN roots:=roots||jsonb_build_object(chosen::text,n); END IF;
    END LOOP;
  END LOOP;
  PERFORM set_config('lestly.selected_lesson_pass',coalesce(old_selection,''),true);
  IF p_request_key IS NOT NULL THEN INSERT INTO public.lesson_pass_requests VALUES(p_org,p_request_key,'ADMIN_BOOK',payload,'true'); END IF;
END $$;

-- Legacy callers remain compatible. Recurring pass bookings must supply an explicit end/count to the new RPC.
CREATE OR REPLACE FUNCTION public.create_admin_booking_batch(p_org uuid,p_program bigint,p_students uuid[],p_date date,p_times time[],
  p_minutes integer,p_weekly boolean,p_regular boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$ BEGIN
  PERFORM public.require_lesson_pass_admin(p_org);
  IF EXISTS(SELECT FROM public.programs WHERE organization_id=p_org AND program_id=p_program AND booking_entitlement_mode='lesson_pass') THEN
    IF p_weekly THEN RAISE EXCEPTION 'lesson_pass_repeat_end_required'; END IF;
    PERFORM public.create_admin_pass_booking_batch(p_org,p_program,p_students,p_date,p_times,p_minutes,p_weekly,p_regular);
  ELSE PERFORM public.create_course_period_booking_batch(p_org,p_program,p_students,p_date,p_times,p_minutes,p_weekly,p_regular); END IF;
END $$;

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
  IF NEW.booking_entitlement_mode='course_period' THEN
  IF v_profile.class_start_date IS NULL OR v_profile.class_end_date IS NULL THEN
    RAISE EXCEPTION 'schedule_course_dates_required';
  END IF;
  IF (v_profile.class_start_date IS NOT NULL AND v_start::date < v_profile.class_start_date)
    OR (v_profile.class_end_date IS NOT NULL AND v_start::date > v_profile.class_end_date) THEN
    RAISE EXCEPTION 'schedule_outside_course';
  END IF;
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
CREATE FUNCTION public.has_usable_lesson_pass(p_org uuid,p_student uuid,p_program bigint,p_date date) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT FROM public.lesson_passes p WHERE p.organization_id=p_org AND p.student_id=p_student
 AND p.cancelled_at IS NULL AND p_date BETWEEN p.starts_on AND p.expires_on AND p_program=ANY(p.program_ids)
 AND p.expires_on>=(now() AT TIME ZONE 'Asia/Seoul')::date AND public.lesson_pass_remaining(p.pass_id)>0);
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
CREATE OR REPLACE FUNCTION public.create_course_period_booking_batch(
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
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.cancel_student_future_schedules(p_org uuid,p_student uuid,p_cutoff timestamptz)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE old_flag text := current_setting('lestly.lifecycle_cancel',true);
BEGIN
  PERFORM set_config('lestly.lifecycle_cancel','on',true);
  UPDATE public.notifications n SET delivery_cancelled_at=now(),
    alimtalk_status=CASE WHEN n.alimtalk_status IN ('PENDING','SENDING','FAILED') THEN 'FAILED'::public.alimtalk_status ELSE n.alimtalk_status END,
    alimtalk_error_message=CASE WHEN n.alimtalk_status IN ('PENDING','SENDING','FAILED') THEN 'Student reservation cancelled' ELSE n.alimtalk_error_message END,
    email_status=CASE WHEN n.email_status IN ('PENDING','FAILED') THEN 'SKIPPED'::public.email_status ELSE n.email_status END
  WHERE n.schedule_id IN (SELECT schedule_id FROM public.schedules WHERE organization_id=p_org AND student_id=p_student AND start_time>now() AND start_time>=p_cutoff AND (coalesce(current_setting('lestly.course_period_cancel',true),'')<>'on' OR booking_entitlement_mode='course_period'));
  DELETE FROM public.schedules WHERE organization_id=p_org AND student_id=p_student AND start_time>now() AND start_time>=p_cutoff AND (coalesce(current_setting('lestly.course_period_cancel',true),'')<>'on' OR booking_entitlement_mode='course_period');
  PERFORM set_config('lestly.lifecycle_cancel',coalesce(old_flag,''),true);
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.apply_student_course_lifecycle() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE m record; old_flag text:=current_setting('lestly.course_period_cancel',true);
BEGIN
  IF NEW.class_end_date IS NULL OR (OLD.class_end_date IS NOT NULL AND NEW.class_end_date>=OLD.class_end_date) THEN RETURN NEW; END IF;
  PERFORM set_config('lestly.course_period_cancel','on',true);
  FOR m IN SELECT organization_id FROM public.organization_members WHERE profile_id=NEW.profile_id AND role='STUDENT' ORDER BY organization_id LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended('schedule-org:' || m.organization_id::text,0));
    PERFORM pg_advisory_xact_lock(hashtextextended('schedule-student:' || NEW.profile_id::text,0));
    PERFORM public.cancel_student_future_schedules(m.organization_id,NEW.profile_id,((NEW.class_end_date+1)::timestamp AT TIME ZONE 'Asia/Seoul'));
  END LOOP;
  PERFORM set_config('lestly.course_period_cancel',coalesce(old_flag,''),true);
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.get_student_change_impact(
  p_organization_id uuid, p_student_id uuid, p_state public.user_state, p_end date
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE m public.organization_members%ROWTYPE; old_end date; n bigint; fingerprint text; ongoing boolean; cutoff timestamptz;
BEGIN
  IF NOT public.is_org_admin(p_organization_id) THEN RAISE EXCEPTION 'student_not_authorized' USING ERRCODE='42501'; END IF;
  SELECT * INTO m FROM public.organization_members WHERE organization_id=p_organization_id AND profile_id=p_student_id AND role='STUDENT';
  IF NOT FOUND THEN RAISE EXCEPTION 'student_not_found' USING ERRCODE='P0002'; END IF;
  SELECT class_end_date INTO old_end FROM public.profiles WHERE profile_id=p_student_id;
  cutoff := CASE WHEN p_state IN ('GRADUATE','DELETED') AND m.state IS DISTINCT FROM p_state THEN now()
    WHEN p_end IS NOT NULL AND (old_end IS NULL OR p_end < old_end) THEN ((p_end+1)::timestamp AT TIME ZONE 'Asia/Seoul')
    ELSE 'infinity'::timestamptz END;
  SELECT count(*), md5(coalesce(string_agg(s.schedule_id::text || ':' || s.start_time::text, ',' ORDER BY s.schedule_id),'')) INTO n,fingerprint
    FROM public.schedules s WHERE s.cancelled_at IS NULL AND s.organization_id=p_organization_id AND s.student_id=p_student_id AND s.start_time>now() AND s.start_time>=cutoff
      AND ((p_state IN ('GRADUATE','DELETED') AND m.state IS DISTINCT FROM p_state) OR s.booking_entitlement_mode='course_period');
  SELECT EXISTS(SELECT 1 FROM public.schedules s WHERE s.cancelled_at IS NULL AND s.organization_id=p_organization_id AND s.student_id=p_student_id
    AND s.start_time<=now() AND s.end_time>now()) INTO ongoing;
  RETURN jsonb_build_object('cancel_count',n,'in_progress',ongoing,
    'requires_confirmation', n>0 OR (p_state IS DISTINCT FROM m.state AND p_state IN ('GRADUATE','DELETED')),
    'token',md5(m.state::text || coalesce(old_end::text,'') || p_state::text || coalesce(p_end::text,'') || fingerprint));
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.save_managed_student(p_organization_id uuid, p_values jsonb, p_student_id uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_id uuid;
  v_current record;
  v_phone text := nullif(regexp_replace(coalesce(p_values->>'phone', ''), '[^0-9]', '', 'g'), '');
  v_type text := CASE p_values->>'type' WHEN 'EXAMINEE' THEN 'STUDENT' WHEN 'DROPPER' THEN 'STUDENT' ELSE nullif(btrim(p_values->>'type'), '') END;
  v_description text := nullif(btrim(p_values->>'description'), '');
  v_state public.user_state := (p_values->>'state')::public.user_state;
  v_start date := nullif(p_values->>'class_start_date', '')::date;
  v_end date := nullif(p_values->>'class_end_date', '')::date;
BEGIN
  IF NOT public.is_org_admin(p_organization_id) THEN
    RAISE EXCEPTION 'student_access_denied' USING ERRCODE = '42501';
  END IF;
  IF nullif(btrim(p_values->>'name'), '') IS NULL
    OR v_phone IS NULL OR v_phone !~ '^[0-9]{9,11}$' OR v_type IS NULL
    OR NOT EXISTS (SELECT 1 FROM public.organization_student_types t WHERE t.organization_id=p_organization_id AND t.code=v_type
      AND (t.is_active OR EXISTS (SELECT 1 FROM public.organization_members m
        WHERE m.organization_id=p_organization_id AND m.profile_id=p_student_id AND m.role='STUDENT' AND m.type=v_type)))
    OR (v_start IS NOT NULL AND v_end IS NOT NULL AND v_end < v_start) THEN
    RAISE EXCEPTION 'invalid_student_values' USING ERRCODE = '22023';
  END IF;

  -- Legacy callers can still submit DROPPER without discarding that information.
  IF p_values->>'type' = 'DROPPER' AND strpos(coalesce(v_description,''), '[이전 유형: 재수생]') = 0 THEN
    v_description := concat_ws(E'\n', v_description, '[이전 유형: 재수생]');
  END IF;

  IF p_student_id IS NOT NULL THEN
    SELECT m.state, m.type, p.class_start_date, p.class_end_date INTO v_current
    FROM public.organization_members m JOIN public.profiles p USING (profile_id)
    WHERE m.organization_id=p_organization_id AND m.profile_id=p_student_id AND m.role='STUDENT';
    IF NOT FOUND THEN RAISE EXCEPTION 'student_not_found' USING ERRCODE = 'P0002'; END IF;

    -- Basic edits do not participate in booking serialization. Do not write lifecycle
    -- fields here: a concurrent graduation or course change must remain intact.
    IF (v_state IS NULL OR v_current.state IS NOT DISTINCT FROM v_state) AND v_current.type IS NOT DISTINCT FROM v_type
      AND v_current.class_start_date IS NOT DISTINCT FROM v_start
      AND v_current.class_end_date IS NOT DISTINCT FROM v_end THEN
      UPDATE public.profiles SET
        name = btrim(p_values->>'name'), phone = v_phone, region = nullif(btrim(p_values->>'region'), ''),
        contact_email = nullif(btrim(p_values->>'email'), ''),
        birth_date = nullif(p_values->>'birth_date', '')::date,
        parent_name = nullif(btrim(p_values->>'parent_name'), ''),
        parent_phone = nullif(btrim(p_values->>'parent_phone'), ''),
        description = v_description,
        color = coalesce(p_values->>'color', '#3B82F6')
      WHERE profile_id = p_student_id;
      RETURN p_student_id;
    END IF;

    PERFORM pg_advisory_xact_lock(hashtextextended('schedule-org:' || p_organization_id::text, 0));
    PERFORM pg_advisory_xact_lock(hashtextextended('schedule-student:' || p_student_id::text, 0));
    SELECT p.class_start_date, p.class_end_date INTO v_current
      FROM public.profiles p WHERE p.profile_id=p_student_id FOR UPDATE;
    SELECT m.state, m.type, v_current.class_start_date, v_current.class_end_date INTO v_current
      FROM public.organization_members m WHERE m.organization_id=p_organization_id
      AND m.profile_id=p_student_id AND m.role='STUDENT' FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'student_not_found' USING ERRCODE = 'P0002'; END IF;
    v_state := coalesce(v_state, v_current.state);
    IF (v_current.class_start_date IS DISTINCT FROM v_start OR v_current.class_end_date IS DISTINCT FROM v_end)
      AND EXISTS(SELECT 1 FROM public.organization_members m WHERE m.profile_id=p_student_id
        AND m.role='STUDENT' AND m.organization_id<>p_organization_id AND NOT public.is_org_admin(m.organization_id)) THEN
      RAISE EXCEPTION 'course_period_shared_profile';
    END IF;
    IF (v_state IN ('GRADUATE','DELETED') AND v_current.state IS DISTINCT FROM v_state)
      OR (v_end IS NOT NULL AND (v_current.class_end_date IS NULL OR v_end<v_current.class_end_date)) THEN
      PERFORM public.confirm_student_change(p_organization_id, p_student_id, v_state, v_end, p_values->>'lifecycle_confirmation');
    END IF;
    v_id := p_student_id;
    UPDATE public.profiles SET
      name = btrim(p_values->>'name'), phone = v_phone, region = nullif(btrim(p_values->>'region'), ''),
      contact_email = nullif(btrim(p_values->>'email'), ''),
      birth_date = nullif(p_values->>'birth_date', '')::date,
      class_start_date = v_start, class_end_date = v_end,
      parent_name = nullif(btrim(p_values->>'parent_name'), ''),
      parent_phone = nullif(btrim(p_values->>'parent_phone'), ''),
      description = v_description,
      color = coalesce(p_values->>'color', '#3B82F6')
    WHERE profile_id = v_id;
    UPDATE public.organization_members SET state = v_state, type = v_type
    WHERE organization_id = p_organization_id AND profile_id = v_id AND role = 'STUDENT';
  ELSE
    v_id := gen_random_uuid();
    IF p_values->>'registration_mode' IS DISTINCT FROM 'lesson_pass' THEN
      v_start := coalesce(v_start, (now() AT TIME ZONE 'Asia/Seoul')::date);
      IF v_end IS NULL THEN RAISE EXCEPTION 'student_course_end_required' USING ERRCODE = '22023'; END IF;
    END IF;
    IF v_end < v_start THEN RAISE EXCEPTION 'invalid_student_values' USING ERRCODE = '22023'; END IF;
    INSERT INTO public.profiles (profile_id, auth_user_id, name, phone, region, contact_email,
      birth_date, class_start_date, class_end_date, parent_name, parent_phone, description, color, marketing_consent)
    VALUES (v_id, NULL, btrim(p_values->>'name'), v_phone, nullif(btrim(p_values->>'region'), ''),
      nullif(btrim(p_values->>'email'), ''), nullif(p_values->>'birth_date', '')::date,
      v_start, v_end, nullif(btrim(p_values->>'parent_name'), ''), nullif(btrim(p_values->>'parent_phone'), ''),
      v_description, coalesce(p_values->>'color', '#3B82F6'), false);
    INSERT INTO public.organization_members (organization_id, profile_id, role, state, type)
    VALUES (p_organization_id, v_id, 'STUDENT', 'NORMAL', v_type);
  END IF;
  RETURN v_id;
END $$;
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
  CROSS JOIN LATERAL (SELECT greatest(0,c.max_capacity-public.program_peak_occupancy(p_org,c.program_id,i.a,i.b)) remaining) seats
  ORDER BY i.a,c.title,i.b,c.program_id;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.update_admin_lesson_schedule_batch(p_org uuid,p_student uuid,p_program bigint,p_rows jsonb,p_pass uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE old_selection text:=current_setting('lestly.selected_lesson_pass',true);
BEGIN
 PERFORM public.require_lesson_pass_admin(p_org);
 PERFORM set_config('lestly.selected_lesson_pass',coalesce(p_pass::text,''),true);
 PERFORM public.update_admin_schedule_batch(p_org,p_student,p_program,p_rows);
 PERFORM set_config('lestly.selected_lesson_pass',coalesce(old_selection,''),true);
END $$;
-- Direct edits of class mode share the same lock with reservations too.
CREATE TRIGGER lock_program_entitlement_mode BEFORE UPDATE OF booking_entitlement_mode ON public.programs
FOR EACH ROW EXECUTE FUNCTION public.guard_program_booking_policy();
-- Explicit grants: helpers are not public RPC entry points.
DO $$ DECLARE f record; BEGIN
 FOR f IN SELECT oid::regprocedure signature,proname FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname=ANY(ARRAY[
  'protect_lesson_pass_events','lesson_pass_remaining','require_lesson_pass_admin','validate_lesson_pass_programs','record_lesson_pass_event',
  'save_lesson_pass_template','issue_lesson_passes','set_program_entitlement_mode','pick_lesson_pass','refund_lesson_allocation',
  'protect_schedule_lesson_pass','apply_schedule_lesson_pass','close_schedule_lesson_pass','cancel_lesson_schedule','book_student_lesson_schedule',
  'lesson_pass_impact','manage_lesson_pass','refund_lesson_attendance','save_attendance_with_passes','get_lesson_passes','get_lesson_pass_history',
  'get_lesson_pass_templates','create_admin_pass_booking_batch','create_course_period_booking_batch','has_usable_lesson_pass','update_admin_lesson_schedule_batch']) LOOP
   EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,anon,authenticated,service_role',f.signature);
   IF f.proname=ANY(ARRAY['save_lesson_pass_template','issue_lesson_passes','set_program_entitlement_mode','cancel_lesson_schedule',
    'book_student_lesson_schedule','lesson_pass_impact','manage_lesson_pass','refund_lesson_attendance','save_attendance_with_passes',
    'get_lesson_passes','get_lesson_pass_history','get_lesson_pass_templates','create_admin_pass_booking_batch','update_admin_lesson_schedule_batch']) THEN
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated',f.signature);
   END IF;
 END LOOP;
END $$;
REVOKE ALL ON SEQUENCE public.lesson_pass_events_event_id_seq FROM PUBLIC,anon,authenticated,service_role;
NOTIFY pgrst,'reload schema';
