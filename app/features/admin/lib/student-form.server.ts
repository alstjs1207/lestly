import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "database.types";

import { z } from "zod";

import {
  DEFAULT_STUDENT_TYPES,
  type StudentTypeOption,
} from "../../organizations/student-types.ts";
import { getDefaultStudentClassDates } from "./student-class-dates.ts";
import {
  normalizePhone,
  studentFields,
  studentTypeField,
} from "./student-fields.ts";

export { normalizePhone } from "./student-fields.ts";

const optionalDate = z.preprocess(
  (value) => (String(value || "").trim() ? value : null),
  z.string().date().nullable(),
);

const studentFormObject = z.object({
  ...studentFields,
  email: z.preprocess(
    (value) => (String(value || "").trim() ? value : null),
    z.string().trim().email("이메일 형식을 확인해 주세요.").nullable(),
  ),
  birth_date: optionalDate.refine(
    (value) =>
      value === null || value <= getDefaultStudentClassDates().classStartDate,
    "생년월일은 오늘 이후 날짜를 입력할 수 없어요.",
  ),
  class_start_date: optionalDate,
  class_end_date: optionalDate,
  registration_mode: z.enum(["course_period", "lesson_pass"]).optional(),
  parent_name: z.preprocess(
    (value) => String(value || "").trim() || null,
    z.string().nullable(),
  ),
  parent_phone: z.preprocess(
    (value) => String(value || "").trim() || null,
    studentFields.phone.nullable(),
  ),
  description: z.preprocess(
    (value) => String(value || "").trim() || null,
    z.string().nullable(),
  ),
  color: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default("#3B82F6"),
});

const studentCourseDatesSchema = studentFormObject
  .pick({
    class_start_date: true,
    class_end_date: true,
    registration_mode: true,
  })
  .refine(
    (values) => !values.class_start_date || Boolean(values.class_end_date),
    {
      path: ["class_end_date"],
      message: "수업 종료일을 입력하거나 기간을 선택해 주세요.",
    },
  )
  .refine(
    (values) =>
      !values.class_start_date ||
      !values.class_end_date ||
      values.class_end_date >= values.class_start_date,
    {
      path: ["class_end_date"],
      message: "수업 종료일은 시작일 이후여야 합니다.",
    },
  );

function studentFormSchema(
  types: StudentTypeOption[],
  currentType?: string | null,
) {
  return studentFormObject
    .extend({ type: studentTypeField(types, currentType) })
    .superRefine((values, context) => {
      const dates = studentCourseDatesSchema.safeParse(values);
      if (!dates.success)
        dates.error.issues.forEach((issue) => context.addIssue(issue));
    });
}

function studentFormEntries(formData: FormData, creating: boolean) {
  const values = Object.fromEntries(formData);
  if (
    creating &&
    values.registration_mode !== "lesson_pass" &&
    !String(values.class_start_date || "").trim()
  ) {
    values.class_start_date = getDefaultStudentClassDates().classStartDate;
  }
  return values;
}

export function parseStudentCourseDates(
  formData: FormData,
  { creating = false } = {},
) {
  return studentCourseDatesSchema.safeParse(
    studentFormEntries(formData, creating),
  );
}

export type StudentFormValues = z.infer<ReturnType<typeof studentFormSchema>>;

export function parseStudentForm(
  formData: FormData,
  types = DEFAULT_STUDENT_TYPES,
  currentType?: string | null,
  { creating = false } = {},
) {
  return studentFormSchema(types, currentType).safeParse(
    studentFormEntries(formData, creating),
  );
}

export async function findDuplicateStudentPhone(
  client: SupabaseClient<Database>,
  {
    organizationId,
    phone,
    excludeProfileId,
  }: {
    organizationId: string;
    phone: string;
    excludeProfileId?: string;
  },
) {
  let query = client
    .from("organization_members")
    .select("state, profiles!inner(profile_id, name, phone)")
    .eq("organization_id", organizationId)
    .eq("role", "STUDENT")
    .eq("profiles.phone_normalized", normalizePhone(phone));
  if (excludeProfileId) query = query.neq("profile_id", excludeProfileId);
  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  return data ? { ...data.profiles, state: data.state } : null;
}
