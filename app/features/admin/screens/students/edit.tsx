import type { Route } from "./+types/edit";

import makeServerClient from "~/core/lib/supa-client.server";

import { getStudentTypes } from "../../../organizations/student-types.server";
import StudentForm from "../../components/student-form";
import { requireAdminRole } from "../../guards.server";
import { getStudentById } from "../../queries";

export async function loader({ request, params }: Route.LoaderArgs) {
  const [client] = makeServerClient(request);
  const { organizationId } = await requireAdminRole(client);

  const student = await getStudentById(client, {
    organizationId,
    studentId: params.studentId,
  });

  const studentTypes = await getStudentTypes(client, organizationId);
  return { student, studentTypes };
}

export default function StudentEditScreen({
  loaderData,
}: Route.ComponentProps) {
  const { student } = loaderData;

  return (
    <StudentForm
      mode="edit"
      title="수강생 수정"
      backTo={`/admin/students/${student.profile_id}`}
      navRight={student.name}
      studentTypes={loaderData.studentTypes}
      defaultValues={{
        profile_id: student.profile_id,
        email: student.contact_email || undefined,
        name: student.name,
        type: student.type || undefined,
        region: student.region || undefined,
        birth_date: student.birth_date || undefined,
        description: student.description || undefined,
        class_start_date: student.class_start_date || undefined,
        class_end_date: student.class_end_date || undefined,
        phone: student.phone || undefined,
        parent_name: student.parent_name || undefined,
        parent_phone: student.parent_phone || undefined,
        color: student.color || undefined,
      }}
    />
  );
}
