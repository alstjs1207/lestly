import type { Route } from "./+types/attendance";

import { data } from "react-router";

import { requireMethod } from "~/core/lib/guards.server";
import { RequestBodyError, readBoundedJson } from "~/core/lib/request-body";
import makeServerClient from "~/core/lib/supa-client.server";
import { requireAdminRole } from "~/features/admin/guards.server";
import { lessonPassFailure } from "~/features/lesson-passes/contracts";

import AttendanceManager from "../components/attendance-manager";
import {
  attendanceDate,
  attendanceFailure,
  parseAttendanceChanges,
} from "../lib/attendance";
import {
  getAttendanceMarks,
  getAttendanceSchedules,
  saveAttendance,
} from "../queries.server";

// Keep a local route component so React Router's build transform supplies
// loaderData through withComponentProps during both SSR and client navigation.
export default function AttendanceScreen(props: Route.ComponentProps) {
  return <AttendanceManager {...props} />;
}

export const meta: Route.MetaFunction = () => [{ title: "출결 관리 | Lestly" }];

export async function loader({ request }: Route.LoaderArgs) {
  const [client, headers] = makeServerClient(request);
  const { organizationId } = await requireAdminRole(client);
  const params = new URL(request.url).searchParams;
  let date: string;
  try {
    date = attendanceDate(params.get("date"));
  } catch {
    throw data({ error: "날짜를 확인해 주세요." }, { status: 400, headers });
  }
  const pageValue = Number(params.get("page") ?? 1);
  const page =
    Number.isSafeInteger(pageValue) && pageValue > 0 && pageValue <= 10000
      ? pageValue
      : 1;
  const pendingOnly = params.get("view") === "pending";
  const now = new Date();
  const [id, start, end] = (params.get("session") ?? "").split("|");
  const session =
    Number.isSafeInteger(+id) &&
    +id > 0 &&
    Number.isFinite(Date.parse(start)) &&
    Number.isFinite(Date.parse(end))
      ? { program: +id, start, end }
      : undefined;
  const [result, marks] = await Promise.all([
    getAttendanceSchedules(client, {
      organizationId,
      date,
      pendingOnly,
      session,
      page,
      now,
    }),
    // Decorations only (count chip, week-strip dots, 휴무 days): never block
    // the roster when they fail.
    getAttendanceMarks(client, {
      organizationId,
      date,
      now,
    }).catch((error) => {
      console.error("Failed to load attendance marks", error);
      return null;
    }),
  ]);
  return data(
    {
      ...result,
      date,
      pendingOnly,
      page,
      now: now.toISOString(),
      organizationId,
      pendingCount: marks?.pendingCount ?? null,
      pendingDays: marks?.pendingDays ?? [],
      daysOff: marks?.daysOff ?? [],
    },
    { headers },
  );
}

export async function action({ request }: Route.ActionArgs) {
  requireMethod("POST")(request);
  const [client, headers] = makeServerClient(request);
  const { organizationId } = await requireAdminRole(client);
  let changes;
  let confirmRecharge = false;
  try {
    const body = await readBoundedJson(request, 32768);
    const input = body as { changes?: unknown; confirmRecharge?: unknown };
    confirmRecharge = !Array.isArray(body) && input?.confirmRecharge === true;
    changes = parseAttendanceChanges(
      Array.isArray(body) ? body : input?.changes,
    );
  } catch (error) {
    return data(
      {
        success: false,
        error:
          error instanceof Error ? error.message : "출결 정보를 확인해 주세요.",
      },
      {
        status: error instanceof RequestBodyError ? error.status : 400,
        headers,
      },
    );
  }
  try {
    const changed = await saveAttendance(
      client,
      organizationId,
      changes,
      confirmRecharge,
    );
    return data({ success: true, changed, error: null }, { headers });
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "message" in error &&
      String(error.message).startsWith("lesson_pass_")
    ) {
      const { status, ...failure } = lessonPassFailure(
        error as { message: string },
      );
      return data({ success: false, ...failure }, { status, headers });
    }
    const failure = attendanceFailure(error);
    if (failure.status === 500)
      console.error("Failed to save attendance", error);
    return data(
      { success: false, error: failure.error },
      { status: failure.status, headers },
    );
  }
}
