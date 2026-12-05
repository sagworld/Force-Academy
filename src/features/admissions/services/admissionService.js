import { createCollectionService } from "../../../shared/storage/collectionStore.js";

function selectAdmissionsForUser(user, data) {
  return user?.role === "admin" && Array.isArray(data.admissions) ? data.admissions : [];
}

export const admissionService = createCollectionService("admissions", selectAdmissionsForUser);
export function getAdmissionsForUser(user) {
  return admissionService.getForUserSync(user);
}
export const getAdmissions = admissionService.getAll;
export const getAdmissionById = admissionService.getById;
export const createAdmission = admissionService.create;
export const updateAdmission = admissionService.update;
export const deleteAdmission = admissionService.remove;
