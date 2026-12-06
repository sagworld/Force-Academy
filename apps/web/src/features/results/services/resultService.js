import { apiClient } from "../../../services/apiClient.js";
import { resultMapper } from "../mappers/resultMapper.js";

export const USE_MOCK = false;

function queryString(values = {}) {
  const params = new URLSearchParams();
  Object.entries(values).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "" && key !== "user") {
      params.set(key, String(value));
    }
  });
  const query = params.toString();
  return query ? `?${query}` : "";
}

export async function listResults(options = {}) {
  const response = await apiClient.get(`results${queryString(options)}`);
  if (!Array.isArray(response?.data)) {
    throw new Error("The results API response must contain a data array.");
  }
  return {
    data: response.data.map(resultMapper.fromApi),
    total: Number(response.meta?.total ?? response.data.length),
    page: Number(response.meta?.page ?? 1),
    pageSize: Number(response.meta?.pageSize ?? response.data.length),
  };
}

export async function getResultsForUser(user) {
  return (await listResults({ user, page: 1, pageSize: 100 })).data;
}

export async function getResults(user) {
  return getResultsForUser(user);
}

export async function getResultById(id) {
  const response = await apiClient.get(`results/${encodeURIComponent(id)}`);
  const record = response?.data ?? response;
  return record ? resultMapper.fromApi(record) : null;
}

export async function publishResults(examId) {
  return apiClient.post(`exams/${encodeURIComponent(examId)}/results/publish`, {});
}

export async function unpublishResults(examId) {
  return apiClient.post(`exams/${encodeURIComponent(examId)}/results/unpublish`, {});
}

export const resultService = {
  list: async (options = {}) => listResults(options),
  getForUser: getResultsForUser,
  getAll: getResults,
  getById: getResultById,
};
