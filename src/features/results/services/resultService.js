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
  const student = findStudentForUser(data.students || [], user);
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
export const getResults = resultService.getAll;
export const getResultById = resultService.getById;
export const createResult = resultService.create;
export const updateResult = resultService.update;
export const deleteResult = resultService.remove;
