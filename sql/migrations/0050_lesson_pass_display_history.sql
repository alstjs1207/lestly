-- Preserve every existing event and record cancellations that retain the debit.
ALTER TABLE public.lesson_pass_events DROP CONSTRAINT lesson_pass_events_kind_check;
ALTER TABLE public.lesson_pass_events ADD CONSTRAINT lesson_pass_events_kind_check
  CHECK(kind IN ('ISSUE','DEBIT','REFUND','RECHARGE','ADJUST','EXTEND','SHORTEN','REVOKE','MOVE','CANCEL'));
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.close_schedule_lesson_pass() RETURNS trigger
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
  ELSE
    UPDATE public.lesson_pass_allocations SET closed_at=clock_timestamp() WHERE allocation_id=a.allocation_id;
    PERFORM public.record_lesson_pass_event(a.pass_id,'CANCEL',0,why,a.allocation_id,coalesce(current_setting('lestly.pass_cancel_note',true),''),a.snapshot);
  END IF;
  RETURN OLD;
END $$;

--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.get_lesson_pass_history(p_org uuid,p_id uuid) RETURNS jsonb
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
    'allocation_id',e.allocation_id,'booking_group',CASE WHEN e.kind='DEBIT' AND (e.snapshot->>'parent_schedule_id' IS NOT NULL OR e.snapshot->>'rrule' IS NOT NULL) THEN coalesce(e.snapshot->>'parent_schedule_id',e.snapshot->>'schedule_id') ELSE NULL END,'allocation_closed',a.closed_at IS NOT NULL,'allocation_refunded',a.refunded_at IS NOT NULL,'schedule',CASE WHEN e.allocation_id IS NOT NULL THEN jsonb_build_object('schedule_id',e.snapshot->'schedule_id','student_id',e.snapshot->'student_id','program_id',e.snapshot->'program_id','start_time',e.snapshot->'start_time','end_time',e.snapshot->'end_time') END)
    || CASE WHEN admin THEN jsonb_build_object('actor_id',e.actor_id,'reason',e.reason,'internal_note',e.internal_note,'snapshot',e.snapshot) ELSE '{}'::jsonb END
    ORDER BY e.event_id DESC),'[]') FROM public.lesson_pass_events e LEFT JOIN public.lesson_pass_allocations a USING(allocation_id)
    WHERE e.pass_id=p_id);
END $$;
