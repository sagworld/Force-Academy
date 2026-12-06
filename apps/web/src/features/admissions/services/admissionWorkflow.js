import { setStudentFee } from "../../fees/index.js";
import { createStudent, getStudents, updateStudent } from "../../students/index.js";
import { getCourses } from "../../courses/services/courseService.js";
import { getBatches } from "../../batches/services/batchService.js";
import { localDateKey } from "../../../shared/utils/date.js";
import {
  createAdmission, deleteAdmission, getAdmissionById, getAdmissions, updateAdmission,
} from "./admissionService.js";
export { USE_MOCK } from "./admissionService.js";

const adminUser = { role: "admin" };
const lookups = { page: 1, pageSize: 100 };

function isSameApplicant(student, admission) {
  return student.name?.trim().toLowerCase() === admission.name?.trim().toLowerCase()
    && String(student.phone || "").replace(/\D/g, "") === String(admission.phone || "").replace(/\D/g, "");
}

function findByName(items, name) {
  const normalized = String(name || "").trim().toLowerCase();
  return items.find((item) => item.name?.trim().toLowerCase() === normalized);
}

function admissionDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || "")) ? value : localDateKey(new Date());
}

export async function approveAdmission(admissionId, { courses: suppliedCourses, batches: suppliedBatches } = {}) {
  const admission = await getAdmissionById(admissionId, { user: adminUser });
  if (!admission) throw new Error(`Admission not found: ${admissionId}`);

  const [students, courses, batches] = await Promise.all([
    getStudents(adminUser, lookups),
    suppliedCourses ? Promise.resolve(suppliedCourses) : getCourses(adminUser, lookups),
    suppliedBatches ? Promise.resolve(suppliedBatches) : getBatches(adminUser, lookups),
  ]);
  const course = findByName(courses, admission.course);
  const batch = batches.find((item) => item.name?.trim().toLowerCase() === String(admission.batch || "").trim().toLowerCase()
    && (!course || item.courseId === course.id));
  const studentData = {
    name: admission.name,
    email: admission.email || null,
    phone: admission.phone,
    parentPhone: admission.parentPhone || null,
    courseId: course?.id || null,
    batchId: batch?.id || null,
    status: "Active",
    joinedOn: admissionDate(admission.date),
  };
  const existingStudent = students.find((student) => isSameApplicant(student, admission));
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

export async function saveAdmissionRecord(record, existingId, options = {}) {
  const savedRecord = {
    ...record,
    ...(existingId ? { id: existingId } : {}),
  };
  delete savedRecord.prn;
  const shouldApprove = savedRecord.status === "Approved";
  const persistableRecord = shouldApprove ? { ...savedRecord, status: "Pending" } : savedRecord;
  const admission = existingId
    ? await updateAdmission(existingId, persistableRecord)
    : await createAdmission(persistableRecord);

  if (shouldApprove) return approveAdmission(admission.id, options);
  return admission;
}
