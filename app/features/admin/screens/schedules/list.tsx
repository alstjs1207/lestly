import type { Route } from "./+types/list";

import {
  CalendarIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  PlusIcon,
} from "lucide-react";
import { useState } from "react";
import { Link, data, useSearchParams } from "react-router";

import { Badge } from "~/core/components/ui/badge";
import { Button } from "~/core/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/core/components/ui/table";
import makeServerClient from "~/core/lib/supa-client.server";
import { getMonthlySchedules } from "~/features/schedules/queries";
import { parseCalendarMonth } from "~/features/schedules/utils/calendar-month";
import { nowKST, toKSTDateString } from "~/features/schedules/utils/kst";

import { requireAdminRole } from "../../guards.server";

export async function loader({ request }: Route.LoaderArgs) {
  const [client, headers] = makeServerClient(request);
  const { organizationId } = await requireAdminRole(client);

  const url = new URL(request.url);
  const now = nowKST();
  const { year, month } = parseCalendarMonth(url.searchParams);

  const schedules = await getMonthlySchedules(client, {
    organizationId,
    year,
    month,
  });

  // Group schedules by KST date
  const schedulesByDate = schedules.reduce(
    (acc, schedule) => {
      const date = toKSTDateString(new Date(schedule.start_time));
      if (!acc[date]) {
        acc[date] = [];
      }
      acc[date].push(schedule);
      return acc;
    },
    {} as Record<string, typeof schedules>,
  );

  // Get all days in the month
  const todayStr = `${now.year}-${String(now.month + 1).padStart(2, "0")}-${String(now.day).padStart(2, "0")}`;
  const daysInMonth = new Date(year, month, 0).getDate();
  const allDays = Array.from({ length: daysInMonth }, (_, i) => {
    const day = i + 1;
    const dateStr = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    return {
      date: dateStr,
      day,
      schedules: schedulesByDate[dateStr] || [],
      isToday: dateStr === todayStr,
      isPast: dateStr < todayStr,
    };
  });

  return data({ allDays, year, month }, { headers });
}

export default function ScheduleListScreen({
  loaderData,
}: Route.ComponentProps) {
  const { allDays, year, month } = loaderData;
  const [, setSearchParams] = useSearchParams();
  const [showEmptyDays, setShowEmptyDays] = useState(false);
  const displayedDays = showEmptyDays
    ? allDays
    : allDays.filter((day) => day.schedules.length > 0 || day.isToday);

  const handlePrevMonth = () => {
    const prevMonth = month === 1 ? 12 : month - 1;
    const prevYear = month === 1 ? year - 1 : year;
    setSearchParams({ year: String(prevYear), month: String(prevMonth) });
  };

  const handleNextMonth = () => {
    const nextMonth = month === 12 ? 1 : month + 1;
    const nextYear = month === 12 ? year + 1 : year;
    setSearchParams({ year: String(nextYear), month: String(nextMonth) });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-xl font-bold md:text-2xl">일정 관리</h1>
          <p className="text-muted-foreground hidden md:block">
            수강생들의 수업 일정을 관리합니다.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" asChild>
            <Link to={`/admin/schedules?year=${year}&month=${month}`}>
              <CalendarIcon className="h-4 w-4 md:mr-2" />
              <span>캘린더</span>
            </Link>
          </Button>
          <Button asChild>
            <Link to="/admin/schedules/new">
              <PlusIcon className="h-4 w-4 md:mr-2" />
              <span>일정 등록</span>
            </Link>
          </Button>
        </div>
      </div>

      <div className="flex items-center justify-center gap-4">
        <Button
          variant="outline"
          size="icon"
          className="size-11"
          aria-label="이전 달"
          onClick={handlePrevMonth}
        >
          <ChevronLeftIcon className="h-4 w-4" />
        </Button>
        <h2 className="text-xl font-semibold">
          {year}년 {month}월
        </h2>
        <Button
          variant="outline"
          size="icon"
          className="size-11"
          aria-label="다음 달"
          onClick={handleNextMonth}
        >
          <ChevronRightIcon className="h-4 w-4" />
        </Button>
      </div>

      <div className="flex items-center justify-between gap-3">
        <p className="text-muted-foreground text-sm">
          {showEmptyDays ? "이번 달 전체 날짜" : "일정이 있는 날짜 중심"}
        </p>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          aria-pressed={showEmptyDays}
          onClick={() => setShowEmptyDays((current) => !current)}
        >
          {showEmptyDays ? "빈 날짜 숨기기" : "빈 날짜 포함"}
        </Button>
      </div>

      <div className="overflow-x-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-20 md:w-32">날짜</TableHead>
              <TableHead className="hidden w-16 md:table-cell">요일</TableHead>
              <TableHead>일정</TableHead>
              <TableHead className="w-16 md:w-20"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {displayedDays.length === 0 ? (
              <TableRow>
                <TableCell colSpan={4} className="py-10 text-center">
                  <p className="text-muted-foreground text-sm">
                    이 달에는 등록된 일정이 없어요.
                  </p>
                  <Button className="mt-4 min-h-11" asChild>
                    <Link to="/admin/schedules/new">일정 등록</Link>
                  </Button>
                </TableCell>
              </TableRow>
            ) : (
              displayedDays.map(({ date, day, schedules, isToday, isPast }) => {
                const dayOfWeek = new Date(
                  date + "T00:00:00+09:00",
                ).toLocaleDateString("ko-KR", {
                  timeZone: "Asia/Seoul",
                  weekday: "short",
                });
                return (
                  <TableRow
                    key={date}
                    className={`${isToday ? "bg-accent" : ""} ${isPast ? "opacity-60" : ""}`}
                  >
                    <TableCell className="font-medium">
                      {month}월 {day}일
                    </TableCell>
                    <TableCell
                      className={`hidden md:table-cell ${dayOfWeek === "일" ? "text-red-500" : ""} ${dayOfWeek === "토" ? "text-blue-500" : ""}`}
                    >
                      {dayOfWeek}
                    </TableCell>
                    <TableCell>
                      {schedules.length === 0 ? (
                        <span className="text-muted-foreground">-</span>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {schedules.map((schedule) => (
                            <Badge
                              key={schedule.schedule_id}
                              variant="outline"
                              className="hover:bg-accent cursor-pointer"
                              style={{
                                borderColor:
                                  schedule.student?.color || "#3B82F6",
                                backgroundColor: `${schedule.student?.color || "#3B82F6"}20`,
                              }}
                              asChild
                            >
                              <Link
                                to={`/admin/schedules/${schedule.schedule_id}/edit`}
                              >
                                {schedule.student?.name || "알 수 없음"}
                                {schedule.program?.title && (
                                  <span className="text-muted-foreground ml-1 hidden md:inline">
                                    ({schedule.program.title})
                                  </span>
                                )}{" "}
                                {new Date(
                                  schedule.start_time,
                                ).toLocaleTimeString("ko-KR", {
                                  timeZone: "Asia/Seoul",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                                -
                                {new Date(schedule.end_time).toLocaleTimeString(
                                  "ko-KR",
                                  {
                                    timeZone: "Asia/Seoul",
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  },
                                )}
                              </Link>
                            </Badge>
                          ))}
                        </div>
                      )}
                    </TableCell>
                    <TableCell>
                      {!isPast && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="min-h-11"
                          asChild
                        >
                          <Link to={`/admin/schedules/new?date=${date}`}>
                            추가
                          </Link>
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
