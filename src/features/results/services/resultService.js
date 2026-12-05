import { createCollectionService } from "../../../shared/storage/collectionStore.js";

export const resultService = createCollectionService("results");
export const getResults = resultService.getAll;
export const getResultById = resultService.getById;
export const createResult = resultService.create;
export const updateResult = resultService.update;
export const deleteResult = resultService.remove;
