import { createCollectionService } from "../../../shared/storage/collectionStore.js";
import { getDataSnapshot, updateStoredData } from "../../../shared/storage/index.js";
import { findStudentForUser } from "../../../shared/utils/identity.js";
import { normalizePrn, prnForRecord } from "../../../shared/utils/prnUtils.js";

function selectStudentsForUser(user, data) {
  const students = Array.isArray(data.students) ? data.students : [];
  if (user?.role === "admin") return students;
  if (user?.role === "teacher") {
    const batchNames = new Set((data.batches || [])
      .filter((batch) => batch.trainer === user.name)
      .map((batch) => batch.name));
    return students.filter((student) => batchNames.has(student.batch));
  }
  const student = findStudentForUser(students, user);
  return student ? [student] : [];
}

export function getStudentsForUser(user) {
  return selectStudentsForUser(user, getDataSnapshot());
}

const collectionService = createCollectionService("students", selectStudentsForUser);

export async function createStudent(record) {
  let created;
  updateStoredData((data) => {
    const records = Array.isArray(data.students) ? data.students : [];
    const applicants = (data.admissions || []).filter((application) =>
      application.prn === record.prn
      && application.name?.trim().toLowerCase() === record.name?.trim().toLowerCase()
      && String(application.phone || "").replace(/\D/g, "") === String(record.phone || "").replace(/\D/g, ""),
    );
    const usedPrns = new Set([
      ...records.map((item) => normalizePrn(item.prn)),
      ...(data.admissions || [])
        .filter((application) => !applicants.includes(application))
        .map((item) => normalizePrn(item.prn)),
    ].filter(Boolean));
    const savedPrn = normalizePrn(record.prn);
    const prn = savedPrn && !usedPrns.has(savedPrn) ? savedPrn : prnForRecord(data, record);
    created = {
      ...record,
      prn,
      id: record.id || `students-${Date.now()}`,
    };
    return { ...data, students: [created, ...records] };
  });
  return created;
}

export const studentService = { ...collectionService, create: createStudent };
export const getStudents = studentService.getAll;
export const getStudentById = studentService.getById;
export const updateStudent = studentService.update;
export const deleteStudent = studentService.remove;
