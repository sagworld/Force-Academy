import { createCollectionService } from "../../../shared/storage/collectionStore.js";

function selectExaminationsForUser(user, data) {
  const examinations = Array.isArray(data.examinations) ? data.examinations : [];
  if (user?.role === "student") {
    return examinations.filter((exam) => ["upcoming", "completed"].includes(exam.status?.toLowerCase()));
  }
  return user?.role === "admin" || user?.role === "teacher" ? examinations : [];
}

export const examinationService = createCollectionService("examinations", selectExaminationsForUser);
export function getExaminationsForUser(user) {
  return examinationService.getForUserSync(user);
}
export const getExaminations = examinationService.getAll;
export const getExaminationById = examinationService.getById;
export const createExamination = examinationService.create;
export const updateExamination = examinationService.update;
export const deleteExamination = examinationService.remove;
