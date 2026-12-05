import { createCollectionService } from "../../../shared/storage/collectionStore.js";
import { admissionMapper } from "../mappers/admissionMapper.js";

function selectAdmissionsForUser(user, data) {
  return user?.role === "admin" && Array.isArray(data.admissions) ? data.admissions : [];
}

export const USE_MOCK = true;
export const admissionService = createCollectionService("admissions", selectAdmissionsForUser, {
  mapper: admissionMapper,
  useMock: USE_MOCK,
  endpoint: "admissions",
});
export async function getAdmissionsForUser(user) {
  return admissionService.getForUser(user);
}
export const getAdmissions = admissionService.getAll;
export const getAdmissionById = admissionService.getById;
export const createAdmission = admissionService.create;
export const updateAdmission = admissionService.update;
export const deleteAdmission = admissionService.remove;
