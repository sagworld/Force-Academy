import { createCollectionService } from "../../../shared/storage/collectionStore.js";
import { apiClient } from "../../../services/apiClient.js";
import { admissionMapper } from "../mappers/admissionMapper.js";

export const USE_MOCK = false;
export const admissionService = createCollectionService("admissions", null, {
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
export async function approveAdmission(id, { force = false } = {}) {
  const suffix = force ? "?force=true" : "";
  const response = await apiClient.post(`admissions/${encodeURIComponent(id)}/approve${suffix}`, {});
  return response?.data ?? response;
}
export async function unapproveAdmission(id) {
  const response = await apiClient.post(`admissions/${encodeURIComponent(id)}/unapprove`, {});
  return response?.data ?? response;
}
