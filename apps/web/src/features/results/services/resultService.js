import { createCollectionService } from "../../../shared/storage/collectionStore.js";
import { findStudentForUser, recordBelongsToStudent } from "../../../shared/utils/identity.js";
import { resultMapper } from "../mappers/resultMapper.js";

function selectResultsForUser(user, data) {
  const results = Array.isArray(data.results) ? data.results : [];
  if (user?.role === "admin") return results;
  if (user?.role === "teacher") {
    const batchNames = new Set((data.batches || [])
      .filter((batch) => batch.trainer === user.name)
      .map((batch) => batch.name));
    return results.filter((result) => batchNames.has(result.batch));
  }
  if (user?.role !== "student") return [];
  const student = findStudentForUser(data.students || [], user);
  if (!student) {
    const username = String(user?.name || "").trim().toLowerCase();
    return results.filter((result) =>
      String(result.name || "").trim().toLowerCase() === username);
  }
  return results.filter((result) => recordBelongsToStudent(result, student));
}

export const USE_MOCK = true;
export const resultService = createCollectionService("results", selectResultsForUser, {
  mapper: resultMapper,
  useMock: USE_MOCK,
  endpoint: "results",
});
export async function getResultsForUser(user) {
  return resultService.getForUser(user);
}
export async function getResults(user) {
  return resultService.getAll(user);
}
export async function getResultById(id, options) {
  return resultService.getById(id, options);
}
export async function createResult(record) {
  return resultService.create(record);
}
export async function updateResult(id, record) {
  return resultService.update(id, record);
}
export async function deleteResult(id) {
  return resultService.remove(id);
}
