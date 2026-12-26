import type { Route } from "./+types/booking-blocks";

import { data } from "react-router";

import { requireMethod } from "~/core/lib/guards.server";
import makeServerClient from "~/core/lib/supa-client.server";
import {
  bookingBlockMonthRange,
  bookingBlockValues,
} from "~/features/app-settings/booking-blocks";
import { getAdminBookingBlocks } from "~/features/app-settings/booking-blocks.server";
import { toKSTDateString } from "~/features/schedules/utils/kst";

import { requireAdminRole } from "../../guards.server";

export async function loader({ request }: Route.LoaderArgs) {
  const [client, headers] = makeServerClient(request);
  const { organizationId } = await requireAdminRole(client);
  headers.set("Cache-Control", "private, no-store");
  const month =
    new URL(request.url).searchParams.get("month") ??
    toKSTDateString(new Date()).slice(0, 7);
  let range;
  try {
    range = bookingBlockMonthRange(month);
  } catch {
    return data(
      { error: "조회할 월을 확인해 주세요." },
      { status: 400, headers },
    );
  }
  try {
    return data(
      {
        month,
        blocks: await getAdminBookingBlocks(
          client,
          organizationId,
          range.from,
          range.to,
        ),
      },
      { headers },
    );
  } catch {
    return data(
      {
        month,
        error: "차단 목록을 불러오지 못했어요. 잠시 후 다시 확인해 주세요.",
      },
      { status: 503, headers },
    );
  }
}

export async function action({ request }: Route.ActionArgs) {
  requireMethod("POST")(request);
  const [client, headers] = makeServerClient(request);
  const { organizationId } = await requireAdminRole(client);
  headers.set("Cache-Control", "private, no-store");
  const form = await request.formData();
  const intent = form.get("intent");
  let result;
  if (intent === "release") {
    const id = String(form.get("block_id") ?? "");
    if (!/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(id))
      return data(
        { success: false, error: "해제할 차단을 확인해 주세요." },
        { status: 400, headers },
      );
    result = await client.rpc("release_booking_block", {
      p_org: organizationId,
      p_block: id,
    });
  } else if (intent === "preview" || intent === "create") {
    let values;
    try {
      values = bookingBlockValues(form);
    } catch {
      return data(
        {
          success: false,
          error:
            "날짜·클래스·시작 시간을 확인해 주세요. 메모는 1,000자까지 입력할 수 있어요.",
        },
        { status: 400, headers },
      );
    }
    const args = {
      p_org: organizationId,
      p_date: values.date,
      ...(values.programId ? { p_program: values.programId } : {}),
      ...(values.startTime ? { p_time: values.startTime } : {}),
    };
    result =
      intent === "preview"
        ? await client.rpc("preview_booking_block", args)
        : await client.rpc("create_booking_block", {
            ...args,
            p_note: values.note,
          });
  } else
    return data(
      { success: false, error: "처리할 작업을 확인해 주세요." },
      { status: 400, headers },
    );
  if (result.error) {
    const errors: Record<string, string> = {
      booking_block_invalid:
        "오늘 이후의 날짜와 올바른 시작 시간을 선택해 주세요.",
      booking_block_program_invalid: "차단할 활성 클래스를 다시 선택해 주세요.",
      booking_block_not_found:
        "해당 차단을 찾을 수 없어요. 목록을 다시 확인해 주세요.",
      booking_block_not_authorized: "예약 차단을 관리할 권한이 없어요.",
    };
    return data(
      {
        success: false,
        error:
          errors[result.error.message] ??
          "예약 차단을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.",
      },
      { status: 400, headers },
    );
  }
  return data({ success: true, intent, result: result.data }, { headers });
}
