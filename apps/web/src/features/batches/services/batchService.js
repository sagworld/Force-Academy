import { createCollectionService } from "../../../shared/storage/collectionStore.js";
import { batchMapper } from "../mappers/batchMapper.js";

export async function getBatchesForUser(user) {
  return (await batchService.list({ page: 1, pageSize: 100, user })).data;
}

export const USE_MOCK = false;
export const batchService = createCollectionService("batches", null, {
  mapper: batchMapper,
  useMock: USE_MOCK,
  endpoint: "batches",
});
export async function getBatches(user, options = {}) {
  return (await batchService.list({ ...options, user })).data;
}
export async function getBatchById(id, options) {
  return batchService.getById(id, options);
}
export async function createBatch(record) {
  return batchService.create(record);
}
export async function updateBatch(id, record) {
  return batchService.update(id, record);
}
export async function deleteBatch(id) {
  return batchService.remove(id);
}
export async function restoreBatch(id) {
  return batchService.restore(id);
}
