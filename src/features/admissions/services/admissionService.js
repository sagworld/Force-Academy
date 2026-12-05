import { createCollectionService } from "../../../shared/storage/collectionStore.js";

export const admissionService = createCollectionService("admissions");
export const getAdmissions = admissionService.getAll;
export const getAdmissionById = admissionService.getById;
export const createAdmission = admissionService.create;
export const updateAdmission = admissionService.update;
export const deleteAdmission = admissionService.remove;
