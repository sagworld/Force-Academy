import { createCollectionService } from "../../../shared/storage/collectionStore.js";

export const groundService = createCollectionService("grounds");
export const getGrounds = groundService.getAll;
export const getGroundById = groundService.getById;
export const createGround = groundService.create;
export const updateGround = groundService.update;
export const deleteGround = groundService.remove;
