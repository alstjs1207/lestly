import type { Route } from "./+types/session-actions";

import { z } from "zod";

import { requireMethod } from "~/core/lib/guards.server";
import makeServerClient from "~/core/lib/supa-client.server";

import { requireAdminRole } from "../../guards.server";

const id = z.number().int().positive().safe();
const ids = z
  .array(id)
  .nonempty()
  .refine((values) => new Set(values).size === values.length);
const instant = z.string().datetime();
const source = z
  .object({
    program: id,
    start: instant,
    end: instant,
    note: z.string().max(1000).optional(),
  })
  .strict();
const input = z.discriminatedUnion("action", [
  source.extend({
    action: z.literal("move_all"),
    close: z.boolean(),
    destination: instant,
  }),
  source.extend({ action: z.literal("move"), ids, destination: instant }),
  source.extend({ action: z.literal("suspend") }),
  source.extend({
    action: z.literal("cancel"),
    ids,
    reason: z.enum(["member", "company"]),
  }),
  source.extend({ action: z.literal("reopen") }),
]);
const body = z
  .object({
    input,
    optionsFor: z.string().date().optional(),
    confirmation: z
      .object({
        token: z.string().regex(/^[a-f0-9]{64}$/),
        key: z.string().uuid(),
      })
      .strict()
      .optional(),
  })
  .strict();

const messages: Record<string, string> = {
  session_invalid: "회차와 작업 범위를 다시 확인해 주세요.",
  session_changed:
    "명단이나 처리 조건이 바뀌었어요. 내용을 다시 확인해 주세요.",
  session_started: "이미 시작된 수업은 일괄 변경할 수 없어요.",
  session_attendance: "출결 기록이 있는 예약은 변경할 수 없어요.",
  schedule_session_closed:
    "휴강 또는 이동한 회차예요. 다른 시간을 선택해 주세요.",
  schedule_capacity_exceeded:
    "남은 자리가 부족해요. 다른 시간을 선택해 주세요.",
  schedule_student_conflict: "다른 일정과 겹치는 수강생이 있어요.",
  lesson_pass_reselection_required:
    "기존 수강권을 사용할 수 없는 수강생이 있어요.",
  booking_block_not_authorized: "회차 관리 권한이 없어요.",
};

export async function action({ request }: Route.ActionArgs) {
  requireMethod("POST")(request);
  const [client, headers] = makeServerClient(request);
  const { organizationId } = await requireAdminRole(client);
  headers.set("Cache-Control", "private, no-store");
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return Response.json(
      { error: messages.session_invalid },
      { status: 400, headers },
    );
  const { input, confirmation, optionsFor } = parsed.data;
  if (optionsFor) {
    if (
      confirmation ||
      (input.action !== "move_all" && input.action !== "move")
    )
      return Response.json(
        { error: messages.session_invalid },
        { status: 400, headers },
      );
    const options = await client.rpc("session_move_options", {
      p_org: organizationId,
      p_input: input,
      p_day: optionsFor,
    });
    if (options.error)
      return Response.json(
        { error: "추천 시간을 조회하지 못했어요. 직접 입력해 주세요." },
        { status: 400, headers },
      );
    return Response.json({ result: options.data }, { headers });
  }
  const { data, error } = await client.rpc("manage_session", {
    p_org: organizationId,
    p_input: input,
    ...(confirmation
      ? { p_confirm: confirmation.token, p_request: confirmation.key }
      : {}),
  });
  if (error)
    return Response.json(
      {
        error:
          messages[error.message] ??
          "처리 결과를 확인할 수 없어요. 명단을 새로 확인해 주세요.",
      },
      {
        status:
          error.code === "42501"
            ? 403
            : error.message === "session_changed"
              ? 409
              : 400,
        headers,
      },
    );
  return Response.json({ result: data }, { headers });
}
