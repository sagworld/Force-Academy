import { setStudentFee } from "../../fees/index.js";
import { createStudent, deleteStudent, getStudents, updateStudent } from "../../students/index.js";
import { prnForRecord } from "../../../shared/utils/index.js";
import {
  createAdmission, deleteAdmission, getAdmissionById, getAdmissions, updateAdmission,
} from "./admissionService.js";
export { USE_MOCK } from "./admissionService.js";

const adminUser = { role: "admin" };

function isSameApplicant(student, admission) {
  return (student.prn && admission.prn && student.prn === admission.prn)
    || (student.name?.trim().toLowerCase() === admission.name?.trim().toLowerCase()
      && String(student.phone || "").replace(/\D/g, "") === String(admission.phone || "").replace(/\D/g, ""));
}

export async function approveAdmission(admissionId) {
  const admission = await getAdmissionById(admissionId, { user: adminUser });
  if (!admission) throw new Error(`Admission not found: ${admissionId}`);

  const [students, admissions] = await Promise.all([
    getStudents(adminUser),
    getAdmissions(adminUser),
  ]);
  const prn = admission.prn || prnForRecord({ students, admissions }, admission);
  const existingStudent = students.find((student) => isSameApplicant(student, { ...admission, prn }));
  const studentData = {
    ...admission,
    prn,
    id: existingStudent?.id || `STU-${Date.now().toString().slice(-4)}`,
    batch: admission.batch || "",
    attendance: "0%",
    status: "Active",
  };
  const student = existingStudent
    ? await updateStudent(existingStudent.id, studentData)
    : await createStudent(studentData);

  const courseFee = Number(admission.courseFee);
  if (Number.isFinite(courseFee) && courseFee > 0) {
    await setStudentFee(student.id, courseFee);
  }
  await deleteAdmission(admission.id);
  return student;
}

export async function saveAdmissionRecord(record, existingId) {
  const [students, admissions] = await Promise.all([getStudents(adminUser), getAdmissions(adminUser)]);
  const savedRecord = {
    ...record,
    ...(existingId ? { id: existingId } : { prn: prnForRecord({ students, admissions }, record) }),
  };
  const shouldApprove = savedRecord.status === "Approved";
  const persistableRecord = shouldApprove ? { ...savedRecord, status: "Pending" } : savedRecord;
  const admission = existingId
    ? await updateAdmission(existingId, persistableRecord)
    : await createAdmission(persistableRecord);

  if (shouldApprove) return approveAdmission(admission.id);

  const matchingStudents = students.filter((student) => isSameApplicant(student, admission));
  await Promise.all(matchingStudents.map((student) => deleteStudent(student.id)));
  return admission;
}
