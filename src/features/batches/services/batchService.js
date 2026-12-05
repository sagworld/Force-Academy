import { createCollectionService } from "../../../shared/storage/collectionStore.js";
import { findStudentForUser } from "../../../shared/utils/identity.js";
import { batchMapper } from "../mappers/batchMapper.js";

function selectBatchesForUser(user, data) {
  const batches = Array.isArray(data.batches) ? data.batches : [];
  if (user?.role === "admin") return batches;
  if (user?.role === "teacher") return batches.filter((batch) => batch.trainer === user.name);
  if (user?.role === "student") {
    const student = findStudentForUser(data.students || [], user);
    return batches.filter((batch) => batch.name === student?.batch);
  }
  return [];
}

export async function getBatchesForUser(user) {
  return batchService.getForUser(user);
}

export const USE_MOCK = true;
export const batchService = createCollectionService("batches", selectBatchesForUser, {
  mapper: batchMapper,
  useMock: USE_MOCK,
  endpoint: "batches",
});
export const getBatches = batchService.getAll;
export const getBatchById = batchService.getById;
export const createBatch = batchService.create;
export const updateBatch = batchService.update;
export const deleteBatch = batchService.remove;
