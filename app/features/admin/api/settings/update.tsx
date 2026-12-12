import type { Route } from "./+types/update";

import { adminNoticeHeaders } from "../../lib/admin-notice.server";
import { data, redirect } from "react-router";

import { requireMethod } from "~/core/lib/guards.server";
import makeServerClient from "~/core/lib/supa-client.server";
import {
  DISABLED_BOOKING_DAYS_KEY,
  disabledBookingDaysFromForm,
} from "~/features/app-settings/booking-days";
import {
  DISABLED_BOOKING_TIMES_KEY,
  disabledBookingTimesFromForm,
} from "~/features/app-settings/booking-times";
import { SETTING_KEYS } from "~/features/app-settings/schema";

import {
  BOOKING_POLICY_KEY,
  bookingPolicySchema,
} from "../../../app-settings/booking-policy";
import { getBookingPolicy } from "../../../app-settings/booking-policy.server";
import {
  BOOKING_WINDOW_KEY,
  bookingWindowFromForm,
} from "../../../app-settings/booking-window";
import {
  CANCELLATION_POLICY_KEY,
  cancellationPolicyFromForm,
} from "../../../app-settings/cancellation-policy";
import { settingsSectionFromForm } from "../../../app-settings/settings-sections";
import { requireAdminRole } from "../../guards.server";

export async function action({ request }: Route.ActionArgs) {
  requireMethod("POST")(request);

  const [client] = makeServerClient(request);
  const { organizationId } = await requireAdminRole(client);

  const formData = await request.formData();

  if (formData.has("section")) {
    let submission;
    try {
      submission = settingsSectionFromForm(formData);
    } catch {
      return data(
        { success: false, error: "이 영역의 입력값을 확인해 주세요." },
        { status: 400 },
      );
    }
    try {
      const { error } = await client.rpc("save_booking_settings_section", {
        p_org: organizationId,
        p_section: submission.section,
        p_values: submission.values,
      });
      if (error) throw error;
    } catch (error) {
      console.error("Failed to update settings section", error);
      const code = (error as { code?: string })?.code;
      const status =
        code === "42501"
          ? 403
          : ["22023", "P0001", "23514", "22P02"].includes(code ?? "")
            ? 400
            : 500;
      return data(
        {
          success: false,
          section: submission.section,
          error: "저장하지 못했습니다. 입력값을 확인하고 다시 시도해 주세요.",
        },
        { status },
      );
    }
    return data({ success: true, section: submission.section, error: null });
  }

  const numberField = (key: string) => {
    const raw = formData.get(key);
    return typeof raw === "string" && /^\d+$/.test(raw) ? Number(raw) : NaN;
  };
  const maxConcurrentStudents = numberField("max_concurrent_students");
  let bookingWindow;
  let cancellationPolicy;
  try {
    const current =
      !formData.has("bookingWindowMode") || !formData.has("cancellationMode")
        ? await getBookingPolicy(client, { organizationId })
        : null;
    cancellationPolicy = formData.has("cancellationMode")
      ? cancellationPolicyFromForm(formData)
      : current!.cancellationPolicy;
    // A form opened before the upgrade must preserve the current window.
    bookingWindow = formData.has("bookingWindowMode")
      ? bookingWindowFromForm(formData)
      : current!.bookingWindow;
  } catch {
    return data(
      {
        error:
          "예약 오픈 방식·취소 기한을 확인하거나 설정을 새로 불러와 주세요.",
      },
      { status: 400 },
    );
  }
  const parsed = bookingPolicySchema.safeParse({
    durationMinutes: String(formData.get("durationMinutes") ?? "")
      .trim()
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number),
    defaultDurationMinutes: numberField("defaultDurationMinutes"),
    firstStart: formData.get("firstStart"),
    lastStart: formData.get("lastStart"),
    startIntervalMinutes: numberField("startIntervalMinutes"),
    leadMinutes: numberField("leadMinutes"),
    bookingWindow,
    cancellationPolicy,
  });
  if (
    !parsed.success ||
    !Number.isInteger(maxConcurrentStudents) ||
    maxConcurrentStudents < 1 ||
    maxConcurrentStudents > 100
  )
    return data(
      {
        error:
          "수업 길이·기본값·시작 시각·간격·접수 마감·정원을 확인해 주세요.",
      },
      { status: 400 },
    );
  let disabledTimes: string[];
  try {
    disabledTimes = disabledBookingTimesFromForm(formData);
  } catch {
    return data({ error: "신청 가능 시간을 확인해 주세요." }, { status: 400 });
  }

  let disabledDays: number[];
  try {
    disabledDays = disabledBookingDaysFromForm(formData);
  } catch {
    return data({ error: "신청 차단 요일을 확인해 주세요." }, { status: 400 });
  }

  try {
    const {
      bookingWindow: window,
      cancellationPolicy: cancellation,
      ...timePolicy
    } = parsed.data;
    const { error } = await client.from("settings").upsert(
      [
        {
          organization_id: organizationId,
          setting_key: SETTING_KEYS.MAX_CONCURRENT_STUDENTS,
          setting_value: { value: maxConcurrentStudents },
        },
        {
          organization_id: organizationId,
          setting_key: BOOKING_POLICY_KEY,
          setting_value: timePolicy,
        },
        {
          organization_id: organizationId,
          setting_key: DISABLED_BOOKING_TIMES_KEY,
          setting_value: { value: disabledTimes },
        },
        {
          organization_id: organizationId,
          setting_key: DISABLED_BOOKING_DAYS_KEY,
          setting_value: { value: disabledDays },
        },
        {
          organization_id: organizationId,
          setting_key: BOOKING_WINDOW_KEY,
          setting_value: window,
        },
        {
          organization_id: organizationId,
          setting_key: CANCELLATION_POLICY_KEY,
          setting_value: cancellation,
        },
      ],
      { onConflict: "organization_id,setting_key" },
    );
    if (error) throw error;
  } catch (error) {
    console.error("Failed to update settings", error);
    return data(
      {
        error: "설정을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.",
      },
      { status: 500 },
    );
  }

  const destination = "/admin/settings";
  return redirect(destination, await adminNoticeHeaders(destination, "설정을 저장했어요"));
}
