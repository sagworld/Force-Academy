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
export async function getAdmissions(user) {
  return admissionService.getAll(user);
}
export async function getAdmissionById(id, options) {
  return admissionService.getById(id, options);
}
export async function createAdmission(record) {
  return admissionService.create(record);
}
export async function updateAdmission(id, record) {
  return admissionService.update(id, record);
}
export async function deleteAdmission(id) {
  return admissionService.remove(id);
}
