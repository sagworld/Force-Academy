import { createCollectionService } from "../../../shared/storage/collectionStore.js";
import { studentMapper } from "../mappers/studentMapper.js";

export const USE_MOCK = false;

export async function getStudentsForUser(user) {
  return (await studentService.list({ page: 1, pageSize: 100, user })).data;
}

const collectionService = createCollectionService("students", null, {
  mapper: studentMapper,
  useMock: USE_MOCK,
  endpoint: "students",
});

export async function createStudent(record) {
  return collectionService.create(record);
}

export const studentService = { ...collectionService, create: createStudent };
export async function getStudents(user, options = {}) {
  return (await studentService.list({ ...options, user })).data;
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
export async function restoreStudent(id) {
  return studentService.restore(id);
}
export async function resetStudentPassword(id) {
  return studentService.resetPassword(id);
}
