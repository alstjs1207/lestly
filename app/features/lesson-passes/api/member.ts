import type { Route } from "./+types/member";

import { data } from "react-router";

import { requireMethod } from "~/core/lib/guards.server";
import makeServerClient, {
  getSessionUser,
} from "~/core/lib/supa-client.server";

import { lessonPassFailure, passDate, passId, programId } from "../contracts";

export async function loader({ request }: Route.LoaderArgs) {
  requireMethod("GET")(request);
  const [client, headers] = makeServerClient(request);
  headers.set("Cache-Control", "private, no-store");
  if (!(await getSessionUser(client)))
    throw new Response(null, { status: 401, headers });
  const params = new URL(request.url).searchParams;
  const org = params.get("organization_id"),
    id = params.get("pass_id"),
    day = params.get("date"),
    program = params.get("program_id");
  if (
    !passId.safeParse(org).success ||
    (id !== null && !passId.safeParse(id).success) ||
    (day !== null && !passDate.safeParse(day).success) ||
    (program !== null && !programId.safeParse(Number(program)).success)
  )
    return data(
      { error: "조회 조건을 확인해 주세요." },
      { status: 400, headers },
    );
  const result = id
    ? await client.rpc("get_lesson_pass_history", { p_org: org!, p_id: id })
    : await client.rpc("get_lesson_passes", {
        p_org: org!,
        ...(day ? { p_date: day } : {}),
        ...(program ? { p_program: Number(program) } : {}),
      });
  if (result.error) {
    const { status, ...failure } = lessonPassFailure(result.error);
    return data(failure, { status, headers });
  }
  return data({ success: true, result: result.data }, { headers });
}
