import { apiClient } from "../../../services/apiClient.js";

export async function listPrimeAcademies() {
  const response = await apiClient.get("prime/academies");
  if (!Array.isArray(response?.data)) throw new Error("Academy list response is invalid.");
  return response.data;
}

export async function connectPrimeAcademy(code) {
  const response = await apiClient.post("prime/academies/connect", { code });
  return response?.data ?? response;
}

export async function listPrimeAcademyBatches(academyId) {
  const response = await apiClient.get(`prime/academies/${encodeURIComponent(academyId)}/batches`);
  if (!Array.isArray(response?.data)) throw new Error("Academy batch response is invalid.");
  return response.data;
}

export async function listPrimeExaminations() {
  const response = await apiClient.get("prime/exams");
  if (!Array.isArray(response?.data)) throw new Error("Paper list response is invalid.");
  return response.data;
}

export async function createPrimeExamination(record) {
  const response = await apiClient.post("prime/exams", record);
  return response?.data ?? response;
}

export async function resendPrimeExamination(id) {
  const response = await apiClient.post(`prime/exams/${encodeURIComponent(id)}/send`, {});
  return response?.data ?? response;
}

export async function syncPrimeExamination(id) {
  const response = await apiClient.post(`prime/exams/${encodeURIComponent(id)}/sync`, {});
  return response?.data ?? response;
}
