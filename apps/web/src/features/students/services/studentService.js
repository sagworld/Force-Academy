import { createCollectionService } from "../../../shared/storage/collectionStore.js";
import { updateStoredData } from "../../../shared/storage/index.js";
import { findStudentForUser } from "../../../shared/utils/identity.js";
import { normalizePrn, prnForRecord } from "../../../shared/utils/prnUtils.js";
import { mockDelay } from "../../../shared/utils/mockDelay.js";
import { studentMapper } from "../mappers/studentMapper.js";

export const USE_MOCK = true;

function selectStudentsForUser(user, data) {
  const students = Array.isArray(data.students) ? data.students : [];
  if (user?.role === "admin") return students;
  if (user?.role === "teacher") {
    const batchNames = new Set((data.batches || [])
      .filter((batch) => batch.trainer === user.name)
      .map((batch) => batch.name));
    return students.filter((student) => batchNames.has(student.batch));
  }
  if (user?.role !== "student") return [];
  const student = findStudentForUser(students, user);
  return student ? [student] : [];
}

export async function getStudentsForUser(user) {
  return studentService.getForUser(user);
}

const collectionService = createCollectionService("students", selectStudentsForUser, {
  mapper: studentMapper,
  useMock: USE_MOCK,
  endpoint: "students",
});

export async function createStudent(record) {
  if (!USE_MOCK) return collectionService.create(record);
  await mockDelay();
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
    const stored = studentMapper.toStored({
      ...record,
      prn,
      id: record.id || `students-${Date.now()}`,
    });
    created = studentMapper.fromStored(stored);
    return { ...data, students: [stored, ...records] };
  });
  return created;
}

export const studentService = { ...collectionService, create: createStudent };
export async function getStudents(user) {
  return studentService.getAll(user);
}
export async function getStudentById(id, options) {
  return studentService.getById(id, options);
}
export async function updateStudent(id, record) {
  return studentService.update(id, record);
}
export async function deleteStudent(id) {
  return studentService.remove(id);
}
