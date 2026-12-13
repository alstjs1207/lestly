import assert from "node:assert/strict";
import test from "node:test";

import {
  addMonthsToDateString,
  addYearsToDateString,
  getDefaultStudentClassDates,
} from "../app/features/admin/lib/student-class-dates.ts";
import {
  normalizePhone,
  parseStudentForm,
} from "../app/features/admin/lib/student-form.server.ts";

function validStudentForm() {
  const formData = new FormData();
  const entries = [
    ["name", "홍길동"],
    ["phone", "010-1234-5678"],
    ["email", ""],
    ["type", "STUDENT"],
    ["region", "서울"],
    ["birth_date", ""],
    ["class_start_date", "2026-08-23"],
    ["class_end_date", "2027-08-23"],
    ["parent_name", ""],
    ["parent_phone", ""],
    ["description", ""],
    ["color", "#3B82F6"],
  ] as const;

  for (const [key, value] of entries) formData.append(key, value);
  return formData;
}

test("student form accepts a formatted phone and empty optional fields", () => {
  const result = parseStudentForm(validStudentForm());

  assert.equal(result.success, true);
  if (!result.success) return;
  assert.equal(result.data.email, null);
  assert.equal(result.data.birth_date, null);
  assert.equal(normalizePhone(result.data.phone), "01012345678");
});

test("student form rejects an invalid phone number", () => {
  const formData = validStudentForm();
  formData.set("phone", "010-12");

  const result = parseStudentForm(formData);

  assert.equal(result.success, false);
  if (result.success) return;
  assert.deepEqual(result.error.flatten().fieldErrors.phone, [
    "전화번호 형식을 확인해 주세요.",
  ]);
});

test("student form accepts omitted email but validates a provided address", () => {
  const formData = validStudentForm();
  formData.delete("email");
  const result = parseStudentForm(formData);
  assert.equal(result.success, true);
  if (result.success) assert.equal(result.data.email, null);
  formData.set("email", "invalid-address");
  assert.equal(parseStudentForm(formData).success, false);
});

test("student form rejects an end date earlier than the start date", () => {
  const formData = validStudentForm();
  formData.set("class_end_date", "2026-08-22");

  const result = parseStudentForm(formData);

  assert.equal(result.success, false);
  if (result.success) return;
  assert.deepEqual(result.error.flatten().fieldErrors.class_end_date, [
    "수업 종료일은 시작일 이후여야 합니다.",
  ]);
});

test("student form accepts empty class dates", () => {
  const formData = validStudentForm();
  formData.set("class_start_date", "");
  formData.set("class_end_date", "");

  const result = parseStudentForm(formData);

  assert.equal(result.success, true);
  if (!result.success) return;
  assert.equal(result.data.class_start_date, null);
  assert.equal(result.data.class_end_date, null);
});

test("region is optional and blank or omitted values normalize to null", () => {
  for (const region of [undefined, "", "   "]) {
    const form = validStudentForm();
    if (region === undefined) form.delete("region");
    else form.set("region", region);
    const result = parseStudentForm(form);
    assert.equal(result.success, true);
    if (result.success) assert.equal(result.data.region, null);
  }
});

test("student type remains required and rejects unconfigured text values", () => {
  for (const type of [undefined, "", "UNKNOWN", "EXAMINEE", "DROPPER"]) {
    const form = validStudentForm();
    if (type === undefined) form.delete("type");
    else form.set("type", type);
    assert.equal(parseStudentForm(form).success, false);
  }
  const form = validStudentForm();
  form.set("type", "ADULT");
  assert.equal(parseStudentForm(form).success, true);
});

test("default class dates use KST today without automatically setting an end", () => {
  const result = getDefaultStudentClassDates(
    new Date("2026-08-23T15:30:00.000Z"),
  );

  assert.deepEqual(result, {
    classStartDate: "2026-08-24",
    classEndDate: "",
  });
});

test("one-year class date defaults clamp leap day to February 28", () => {
  assert.equal(addYearsToDateString("2024-02-29"), "2025-02-28");
});

test("course presets clamp month ends and roll across years", () => {
  assert.equal(addMonthsToDateString("2026-01-31", 1), "2026-02-28");
  assert.equal(addMonthsToDateString("2024-01-31", 1), "2024-02-29");
  assert.equal(addMonthsToDateString("2026-11-30", 3), "2027-02-28");
  assert.equal(addMonthsToDateString("2026-08-31", 6), "2027-02-28");
  assert.equal(addMonthsToDateString("2024-02-29", 12), "2025-02-28");
});

test("start dates require explicit ends and new registrations require ends even with an omitted start", () => {
  const form = validStudentForm();
  form.set("class_end_date", "");
  assert.equal(parseStudentForm(form).success, false);
  form.set("class_start_date", "");
  assert.equal(
    parseStudentForm(form, undefined, undefined, { creating: true }).success,
    false,
  );
  form.set("class_end_date", "2099-12-31");
  const parsed = parseStudentForm(form, undefined, undefined, {
    creating: true,
  });
  assert.equal(parsed.success, true);
  if (parsed.success) {
    assert.equal(
      parsed.data.class_start_date,
      getDefaultStudentClassDates().classStartDate,
    );
    assert.equal(parsed.data.class_end_date, "2099-12-31");
  }
  form.set("class_end_date", "2000-01-01");
  assert.equal(
    parseStudentForm(form, undefined, undefined, { creating: true }).success,
    false,
  );
});

test("optional guardian phones reject partial numbers but keep empty and formatted values", () => {
  for (const [phone, valid] of [
    ["", true],
    ["02-987-6543", true],
    ["010-1234-5678", true],
    ["010-12", false],
  ] as const) {
    const form = validStudentForm();
    form.set("parent_phone", phone);
    const result = parseStudentForm(form);
    assert.equal(result.success, valid, phone);
    if (!result.success)
      assert.ok(result.error.flatten().fieldErrors.parent_phone);
  }
});

test("birth dates cannot be future dates but the KST current day is allowed", () => {
  const form = validStudentForm();
  form.set("birth_date", "2999-01-01");
  const future = parseStudentForm(form);
  assert.equal(future.success, false);
  if (!future.success) assert.ok(future.error.flatten().fieldErrors.birth_date);
  form.set("birth_date", getDefaultStudentClassDates().classStartDate);
  assert.equal(parseStudentForm(form).success, true);
});
