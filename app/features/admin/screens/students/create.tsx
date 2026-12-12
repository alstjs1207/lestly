import type { Route } from "./+types/create";

import makeServerClient from "~/core/lib/supa-client.server";

import { getStudentTypes } from "../../../organizations/student-types.server";
import StudentForm from "../../components/student-form";
import { requireAdminRole } from "../../guards.server";
import { getDefaultStudentClassDates } from "../../lib/student-class-dates";

export async function loader({ request }: Route.LoaderArgs) {
  const [client] = makeServerClient(request);
  const { organizationId } = await requireAdminRole(client);
  const studentTypes = await getStudentTypes(client, organizationId);
  return { ...getDefaultStudentClassDates(), studentTypes };
}

export default function StudentCreateScreen({
  loaderData,
}: Route.ComponentProps) {
  return (
    <StudentForm
      mode="create"
      title="수강생 등록"
      backTo="/admin/students"
      studentTypes={loaderData.studentTypes}
      defaultValues={{
        class_start_date: loaderData.classStartDate,
        class_end_date: loaderData.classEndDate,
      }}
    />
  );
}
