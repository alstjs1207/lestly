import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "database.types";

import type { StudentFormValues } from "./student-form.server.ts";

import { getDefaultStudentClassDates } from "./student-class-dates.ts";
import { studentLifecycleFailure } from "./student-lifecycle.server.ts";

export async function saveManagedStudent(
  client: SupabaseClient<Database>,
  organizationId: string,
  values: Pick<StudentFormValues, "name" | "phone" | "region" | "type"> &
    Partial<StudentFormValues> & {
      lifecycle_confirmation?: string;
    },
  studentId?: string,
) {
  const payload = { ...values };
  if (!studentId && values.registration_mode !== "lesson_pass") {
    payload.class_start_date ||= getDefaultStudentClassDates().classStartDate;
  }
  if (payload.class_start_date && !payload.class_end_date) {
    throw { code: "22023", message: "student_course_end_required" };
  }
  const { data, error } = await client.rpc("save_managed_student", {
    p_organization_id: organizationId,
    p_values: payload,
    ...(studentId ? { p_student_id: studentId } : {}),
  });
  if (error) throw error;
  if (!data) throw new Error("Missing saved student ID");
  return data;
}

export function studentSaveFailure(error: unknown) {
  if (
    error &&
    typeof error === "object" &&
    "message" in error &&
    error.message === "student_course_end_required"
  ) {
    return {
      status: 400,
      error: "수업 종료일을 입력하거나 기간을 선택해 주세요.",
      fieldErrors: {
        class_end_date: ["수업 종료일을 입력하거나 기간을 선택해 주세요."],
      },
    };
  }
  const lifecycle = studentLifecycleFailure(error);
  if (lifecycle) return lifecycle;
  const code =
    error && typeof error === "object" && "code" in error
      ? error.code
      : undefined;
  if (code === "23505") {
    return {
      status: 409,
      error: "동일한 전화번호의 수강생이 이미 등록되어 있습니다.",
      fieldErrors: {
        phone: ["동일한 전화번호의 수강생이 이미 등록되어 있습니다."],
      },
    };
  }
  if (code === "P0002")
    return { status: 404, error: "수정할 수강생을 찾을 수 없습니다." };
  if (code === "42501")
    return { status: 403, error: "수강생을 저장할 권한이 없습니다." };
  if (code === "22023" || code === "23503")
    return {
      status: 400,
      error:
        "수강생 유형 설정이 변경되었을 수 있습니다. 사용 가능한 유형과 입력값을 확인해 주세요.",
      fieldErrors: { type: ["사용 가능한 유형을 다시 선택해 주세요."] },
    };
  return {
    status: 500,
    error:
      "수강생 정보를 저장하지 못했습니다. 입력 내용은 유지됩니다. 잠시 후 다시 시도해 주세요.",
  };
}
