/** Public RPC projection. Internal notes are only added for authorized admins. */
export interface LessonPassSummary {
  pass_id: string;
  student_id: string;
  name: string;
  initial_credits: number;
  total_credits: number;
  remaining: number;
  reserved: number;
  used: number;
  starts_on: string;
  expires_on: string;
  program_ids: number[];
  cancelled_at: string | null;
  version: number;
  created_at: string;
  usable: boolean;
}

export interface AdminLessonPassSummary extends LessonPassSummary {
  internal_note: string;
  issue_reason: string;
  issued_by: string;
}

export interface LessonPassImpact {
  schedules: { id: number; start_time: string; attendance_version: number }[];
  cancel_count: number;
  in_progress: boolean;
  token: string;
}

export interface LessonPassTemplate {
  template_id: string;
  name: string;
  credits: number;
  valid_months: number;
  program_ids: number[];
  archived: boolean;
  version: number;
}

export interface LessonPassEvent {
  event_id: number;
  kind: string;
  delta: number;
  recorded_at: string;
  allocation_id: string | null;
  allocation_closed?: boolean;
  allocation_refunded?: boolean;
  booking_group?: string | null;
  actor_id?: string;
  reason?: string;
  internal_note?: string;
  snapshot?: Record<string, unknown>;
  schedule: {
    schedule_id: number;
    program_id: number;
    start_time: string;
    end_time: string;
  } | null;
}

export interface PassPerson {
  id: string;
  name: string;
  phone: string | null;
  state: string;
  role: string;
}
export interface PassProgram {
  program_id: number;
  title: string;
  status: string;
}
