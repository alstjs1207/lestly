// A block matches a Korean start date, optionally a class and a start minute.
// It does not describe cancellation or a physical closure interval.
export interface BookingBlock {
  block_id: string;
  blocked_date: string;
  program_id: number | null;
  program_title: string | null;
  start_time: string | null;
  internal_note: string;
  existing_bookings: number;
  created_at: string;
}

export interface BookingBlockValues {
  date: string;
  programId: number | null;
  startTime: string | null;
  note: string;
}

export function validBookingBlockDate(date: string): boolean {
  const parsed = new Date(date + "T00:00:00Z");
  return (
    Number.isFinite(+parsed) &&
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    date >= "2000-01-01" &&
    date <= "2100-12-31" &&
    parsed.toISOString().slice(0, 10) === date
  );
}

export function bookingBlockValues(form: FormData): BookingBlockValues {
  const date = String(form.get("date") ?? "");
  const program = String(form.get("program_id") ?? "");
  const startTime = String(form.get("start_time") ?? "") || null;
  const note = String(form.get("internal_note") ?? "").trim();
  const programId = program ? Number(program) : null;
  if (
    !validBookingBlockDate(date) ||
    (program &&
      (!/^[1-9]\d*$/.test(program) || !Number.isSafeInteger(programId))) ||
    (startTime &&
      (!programId || !/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime))) ||
    note.length > 1000
  )
    throw new Error("booking_block_invalid");
  return { date, programId, startTime, note };
}

export function matchesBookingBlock(
  block: Pick<BookingBlock, "blocked_date" | "program_id" | "start_time">,
  date: string,
  programId: number,
  time?: string,
) {
  return (
    block.blocked_date === date &&
    (block.program_id === null || block.program_id === programId) &&
    (block.start_time === null || block.start_time.slice(0, 5) === time)
  );
}

export function bookingBlockMonthRange(month: string) {
  if (
    !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) ||
    !validBookingBlockDate(month + "-01")
  )
    throw new Error("booking_block_invalid");
  const last = new Date(month + "-01T00:00:00Z");
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  return { from: month + "-01", to: last.toISOString().slice(0, 10) };
}
