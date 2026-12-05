import { createCollectionService } from "../../../shared/storage/collectionStore.js";

export const examinationService = createCollectionService("examinations");
export const getExaminations = examinationService.getAll;
export const getExaminationById = examinationService.getById;
export const createExamination = examinationService.create;
export const updateExamination = examinationService.update;
export const deleteExamination = examinationService.remove;
