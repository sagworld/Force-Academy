import { createCollectionService } from "../../../shared/storage/collectionStore.js";
import { getDataSnapshot } from "../../../shared/storage/index.js";
import { findStudentForUser } from "../../../shared/utils/identity.js";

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

export function getBatchesForUser(user) {
  return selectBatchesForUser(user, getDataSnapshot());
}

export const batchService = createCollectionService("batches", selectBatchesForUser);
export const getBatches = batchService.getAll;
export const getBatchById = batchService.getById;
export const createBatch = batchService.create;
export const updateBatch = batchService.update;
export const deleteBatch = batchService.remove;
