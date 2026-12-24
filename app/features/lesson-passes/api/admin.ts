import type { Route } from "./+types/admin";

import { data } from "react-router";

import { requireMethod } from "~/core/lib/guards.server";
import { RequestBodyError, readBoundedJson } from "~/core/lib/request-body";
import makeServerClient from "~/core/lib/supa-client.server";
import { requireAdminRole } from "~/features/admin/guards.server";

import {
  adminPassCommand,
  lessonPassFailure,
  passDate,
  passId,
} from "../contracts";

async function context(request: Request) {
  const [client, headers] = makeServerClient(request);
  headers.set("Cache-Control", "private, no-store");
  const org = new URL(request.url).searchParams.get("organization_id");
  if (org && !passId.safeParse(org).success)
    throw data({ error: "업체를 확인해 주세요." }, { status: 400, headers });
  const { organizationId } = await requireAdminRole(client, org ?? undefined);
  return { client, headers, organizationId };
}

export async function loader({ request }: Route.LoaderArgs) {
  requireMethod("GET")(request);
  const { client, headers, organizationId } = await context(request);
  const params = new URL(request.url).searchParams;
  const student = params.get("student_id"),
    pass = params.get("pass_id"),
    end = params.get("expires_on");
  if (
    [student, pass].some((v) => v !== null && !passId.safeParse(v).success) ||
    (end !== null && !passDate.safeParse(end).success)
  )
    return data(
      { error: "조회 조건을 확인해 주세요." },
      { status: 400, headers },
    );
  const query = params.get("view");
  if (
    (query !== null && !["templates", "impact", "history"].includes(query)) ||
    (["impact", "history"].includes(query ?? "") && !pass)
  )
    return data(
      { error: "조회 조건을 확인해 주세요." },
      { status: 400, headers },
    );
  const result =
    query === "templates"
      ? await client.rpc("get_lesson_pass_templates", { p_org: organizationId })
      : query === "impact" && pass
        ? await client.rpc("lesson_pass_impact", {
            p_org: organizationId,
            p_id: pass,
            ...(end ? { p_end: end } : {}),
          })
        : query === "history" && pass
          ? await client.rpc("get_lesson_pass_history", {
              p_org: organizationId,
              p_id: pass,
            })
          : await client.rpc("get_lesson_passes", {
              p_org: organizationId,
              ...(student ? { p_student: student } : {}),
            });
  if (result.error) {
    const { status, ...failure } = lessonPassFailure(result.error);
    return data(failure, { status, headers });
  }
  return data({ success: true, result: result.data }, { headers });
}

export async function action({ request }: Route.ActionArgs) {
  requireMethod("POST")(request);
  const { client, headers, organizationId } = await context(request);
  let input: unknown;
  try {
    input = await readBoundedJson(request, 32768);
  } catch (error) {
    if (error instanceof RequestBodyError)
      return data({ error: error.message }, { status: error.status, headers });
    throw error;
  }
  const parsed = adminPassCommand.safeParse(input);
  if (!parsed.success)
    return data(
      { error: "수강권 입력값을 확인해 주세요.", issues: parsed.error.issues },
      { status: 400, headers },
    );
  const cmd = parsed.data;
  const result =
    cmd.operation === "issue"
      ? await client.rpc("issue_lesson_passes", {
          p_org: organizationId,
          p_request_key: cmd.request_key,
          p_values: cmd.values,
        })
      : cmd.operation === "template"
        ? await client.rpc("save_lesson_pass_template", {
            p_org: organizationId,
            p_values: cmd.values,
            ...(cmd.template_id ? { p_id: cmd.template_id } : {}),
            ...(cmd.version !== undefined ? { p_version: cmd.version } : {}),
          })
        : cmd.operation === "program-mode"
          ? await client.rpc("set_program_entitlement_mode", {
              p_org: organizationId,
              p_program: cmd.program_id,
              p_mode: cmd.mode,
            })
          : cmd.operation === "manage"
            ? await client.rpc("manage_lesson_pass", {
                p_org: organizationId,
                p_id: cmd.pass_id,
                p_version: cmd.version,
                p_request_key: cmd.request_key,
                p_values: cmd.values,
              })
            : await client.rpc("refund_lesson_attendance", {
                p_org: organizationId,
                p_schedule: cmd.schedule_id,
                p_reason: cmd.reason,
                p_version: cmd.attendance_version,
              });
  if (result.error) {
    const { status, ...failure } = lessonPassFailure(result.error);
    return data({ success: false, ...failure }, { status, headers });
  }
  return data({ success: true, result: result.data }, { headers });
}
