import {
  peakConcurrentCount,
  schedulesOverlap,
} from "../../schedules/utils/schedule-validation.ts";

export interface RegistrationBooking {
  program: number | null;
  id: string;
  name: string;
  start: string;
  end: string;
  recurring: boolean;
}

export function registrationSlot(
  bookings: RegistrationBooking[],
  program: number,
  capacity: number,
  date: string,
  time: string,
  minutes: number,
) {
  const startTime = new Date(date + "T" + time + ":00+09:00");
  const endTime = new Date(+startTime + minutes * 60000);
  const interval = { startTime, endTime };
  const members: RegistrationBooking[] = [];
  const conflicts = new Set<string>();
  const occupied = [];
  for (const booking of bookings) {
    const other = {
      startTime: new Date(booking.start),
      endTime: new Date(booking.end),
    };
    if (!schedulesOverlap(interval, other)) continue;
    conflicts.add(booking.id);
    if (booking.program !== program) continue;
    occupied.push(other);
    if (+other.startTime === +startTime && +other.endTime === +endTime)
      members.push(booking);
  }
  return {
    ...interval,
    members,
    conflicts,
    remaining: Math.max(0, capacity - peakConcurrentCount(interval, occupied)),
  };
}
