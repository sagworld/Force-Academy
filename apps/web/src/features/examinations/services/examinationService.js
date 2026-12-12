import { apiClient } from "../../../services/apiClient.js";
import { examinationMapper } from "../mappers/examinationMapper.js";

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

function listResponse(response) {
  if (!Array.isArray(response?.data)) {
    throw new Error("The exams API response must contain a data array.");
  }
  return {
    data: response.data.map(examinationMapper.fromApi),
    total: Number(response.meta?.total ?? response.data.length),
    page: Number(response.meta?.page ?? 1),
    pageSize: Number(response.meta?.pageSize ?? response.data.length),
  };
}

function responseData(response) {
  const record = response?.data ?? response;
  if (!record || typeof record !== "object") throw new Error("The exam API response is invalid.");
  return examinationMapper.fromApi(record);
}

export async function listExaminations(options = {}) {
  const response = await apiClient.get(`exams${queryString(options)}`);
  return listResponse(response);
}

export async function getExaminationsForUser(user) {
  return (await listExaminations({ user, page: 1, pageSize: 100 })).data;
}

export async function getExaminations(user) {
  return getExaminationsForUser(user);
}

export async function getExaminationById(id) {
  return responseData(await apiClient.get(`exams/${encodeURIComponent(id)}`));
}

export async function createExamination(record) {
  return responseData(await apiClient.post("exams", examinationMapper.toApi(record)));
}

export async function updateExamination(id, record) {
  return responseData(await apiClient.put(
    `exams/${encodeURIComponent(id)}`,
    examinationMapper.toApi(record),
  ));
}

export async function deleteExamination(id) {
  return apiClient.delete(`exams/${encodeURIComponent(id)}`);
}

export async function replaceExamQuestions(id, questions) {
  const payload = questions.map((question) => ({
    text: question.text,
    options: question.options,
    correctIndex: Number.isInteger(question.correctIndex)
      ? question.correctIndex
      : question.options.indexOf(question.answer),
  }));
  return responseData(await apiClient.put(
    `exams/${encodeURIComponent(id)}/questions`,
    { questions: payload },
  ));
}

export async function setExamStatus(id, status) {
  return responseData(await apiClient.post(
    `exams/${encodeURIComponent(id)}/status`,
    { status },
  ));
}

export async function listExamApprovalQueue() {
  const response = await apiClient.get("exams/approval-queue");
  if (!Array.isArray(response?.data)) {
    throw new Error("The exam approval response must contain a data array.");
  }
  return response.data;
}

export async function decideExamApproval(id, status, note = "") {
  const response = await apiClient.post(
    `exams/${encodeURIComponent(id)}/approval`,
    { status, ...(note ? { note } : {}) },
  );
  return response?.data ?? response;
}

export async function getExamAttempts(id, options = {}) {
  const response = await apiClient.get(
    `exams/${encodeURIComponent(id)}/attempts${queryString(options)}`,
  );
  if (!Array.isArray(response?.data)) {
    throw new Error("The exam attempts response must contain a data array.");
  }
  return response.data;
}

export async function startExamAttempt(id) {
  const response = await apiClient.post(`exams/${encodeURIComponent(id)}/start`, {});
  return response?.data ?? response;
}

export async function saveExamAnswers(id, answers) {
  return apiClient.put(`attempts/${encodeURIComponent(id)}/answers`, { answers });
}

export async function submitExamAttempt(id, values = {}) {
  const response = await apiClient.post(`attempts/${encodeURIComponent(id)}/submit`, values);
  return response?.data ?? response;
}

export async function getExamAttempt(id) {
  const response = await apiClient.get(`attempts/${encodeURIComponent(id)}`);
  return response?.data ?? response;
}

export async function resetExamAttempt(id) {
  return apiClient.delete(`attempts/${encodeURIComponent(id)}`);
}

export const examinationService = {
  list: listExaminations,
  getForUser: getExaminationsForUser,
  getAll: getExaminations,
  getById: getExaminationById,
  create: createExamination,
  update: updateExamination,
  remove: deleteExamination,
};
