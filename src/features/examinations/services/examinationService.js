import { createCollectionService } from "../../../shared/storage/collectionStore.js";
import { examinationMapper } from "../mappers/examinationMapper.js";

function selectExaminationsForUser(user, data) {
  const examinations = Array.isArray(data.examinations) ? data.examinations : [];
  if (user?.role === "student") {
    return examinations.filter((exam) => ["upcoming", "completed"].includes(exam.status?.toLowerCase()));
  }
  return user?.role === "admin" || user?.role === "teacher" ? examinations : [];
}

export const USE_MOCK = true;
export const examinationService = createCollectionService("examinations", selectExaminationsForUser, {
  mapper: examinationMapper,
  useMock: USE_MOCK,
  endpoint: "examinations",
});
export async function getExaminationsForUser(user) {
  return examinationService.getForUser(user);
}
export async function getExaminations(user) {
  return examinationService.getAll(user);
}
export async function getExaminationById(id, options) {
  return examinationService.getById(id, options);
}
export async function createExamination(record) {
  return examinationService.create(record);
}
export async function updateExamination(id, record) {
  return examinationService.update(id, record);
}
export async function deleteExamination(id) {
  return examinationService.remove(id);
}
