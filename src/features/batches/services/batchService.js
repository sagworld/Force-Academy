import { createCollectionService } from "../../../shared/storage/collectionStore.js";

export const batchService = createCollectionService("batches");
export const getBatches = batchService.getAll;
export const getBatchById = batchService.getById;
export const createBatch = batchService.create;
export const updateBatch = batchService.update;
export const deleteBatch = batchService.remove;
