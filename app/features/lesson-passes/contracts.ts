import { z } from "zod";

export const passId = z.string().uuid();
export const programId = z.number().int().positive().safe();
export const passDate = z.string().date();
const reason = z.string().trim().min(1).max(500);
const programs = z
  .array(programId)
  .min(1)
  .max(1000)
  .refine((ids) => new Set(ids).size === ids.length);
const template = z
  .object({
    name: z.string().trim().min(1).max(100),
    credits: z.number().int().min(1).max(999),
    valid_months: z.number().int().min(1).max(120),
    program_ids: programs,
    archived: z.boolean().optional(),
  })
  .strict();
const issue = z
  .object({
    student_ids: z
      .array(passId)
      .min(1)
      .max(50)
      .refine((ids) => new Set(ids).size === ids.length),
    template_id: passId.optional(),
    name: z.string().trim().min(1).max(100).optional(),
    credits: z.number().int().min(1).max(999).optional(),
    starts_on: passDate,
    expires_on: passDate.optional(),
    program_ids: programs.optional(),
    reason,
    internal_note: z.string().max(2000).optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (
      !v.template_id &&
      (!v.name || !v.credits || !v.expires_on || !v.program_ids)
    )
      ctx.addIssue({
        code: "custom",
        message: "직접 발급에는 이름·횟수·종료일·클래스가 필요합니다.",
      });
    if (v.expires_on && v.expires_on < v.starts_on)
      ctx.addIssue({
        code: "custom",
        message: "종료일은 시작일 이후여야 합니다.",
      });
  });
const change = z.discriminatedUnion("operation", [
  z
    .object({
      operation: z.literal("adjust"),
      delta: z
        .number()
        .int()
        .min(-999)
        .max(999)
        .refine((n) => n !== 0),
      reason,
    })
    .strict(),
  z
    .object({ operation: z.literal("extend"), expires_on: passDate, reason })
    .strict(),
  z
    .object({
      operation: z.literal("shorten"),
      expires_on: passDate,
      confirmation: z.string().min(1),
      reason,
    })
    .strict(),
  z
    .object({
      operation: z.literal("revoke"),
      confirmation: z.string().min(1),
      reason,
    })
    .strict(),
]);

export const adminPassCommand = z.discriminatedUnion("operation", [
  z
    .object({
      operation: z.literal("issue"),
      request_key: passId,
      values: issue,
    })
    .strict(),
  z
    .object({
      operation: z.literal("template"),
      template_id: passId.optional(),
      version: z.number().int().nonnegative().optional(),
      values: template,
    })
    .strict(),
  z
    .object({
      operation: z.literal("program-mode"),
      program_id: programId,
      mode: z.enum(["course_period", "lesson_pass"]),
    })
    .strict(),
  z
    .object({
      operation: z.literal("manage"),
      pass_id: passId,
      version: z.number().int().nonnegative(),
      request_key: passId,
      values: change,
    })
    .strict(),
  z
    .object({
      operation: z.literal("refund-attendance"),
      schedule_id: programId,
      attendance_version: z.number().int().nonnegative(),
      reason,
    })
    .strict(),
]);

export function lessonPassFailure(error: {
  message?: string;
  code?: string;
  details?: string;
}) {
  const code = error.message ?? "";
  const messages: Record<string, string> = {
    lesson_pass_unavailable:
      "이 수업에 사용할 수강권이 없거나 횟수가 부족합니다.",
    lesson_pass_reselection_required:
      "이동할 날짜에 사용할 수강권을 다시 선택해 주세요.",
    lesson_pass_repeat_end_required:
      "반복 예약의 종료일 또는 총 예약 건수를 지정해 주세요.",
    lesson_pass_recharge_confirmation_required:
      "횟수 복원을 취소하고 다시 차감할지 확인해 주세요.",
    lesson_pass_started_schedule_locked:
      "시작된 수강권 예약은 이동하거나 재배정할 수 없습니다.",
    lesson_pass_confirmation_required: "변경할 예약 목록을 다시 확인해 주세요.",
    lesson_pass_conflict: "수강권이 변경되었습니다. 최신 정보를 확인해 주세요.",
    lesson_pass_request_conflict:
      "같은 요청 키로 다른 내용을 처리할 수 없습니다.",
    lesson_pass_not_authorized: "수강권을 처리할 권한이 없습니다.",
  };
  const conflict = /conflict|confirmation|reselection/.test(code);
  return {
    status:
      error.code === "42501"
        ? 403
        : conflict
          ? 409
          : /not_found/.test(code)
            ? 404
            : /^lesson_pass_|^schedule_|^attendance_/.test(code) ||
                /^(22|23)/.test(error.code ?? "")
              ? 400
              : 500,
    error:
      messages[code] ??
      (/^lesson_pass_|^schedule_|^attendance_/.test(code)
        ? "수강권·예약 조건과 입력값을 확인해 주세요."
        : "수강권을 처리하지 못했습니다."),
    code,
    ...(code === "lesson_pass_confirmation_required" && error.details
      ? { impact: JSON.parse(error.details) as unknown }
      : {}),
  };
}
