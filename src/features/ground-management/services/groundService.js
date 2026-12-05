import { createCollectionService } from "../../../shared/storage/collectionStore.js";
import { groundMapper } from "../mappers/groundMapper.js";

export const USE_MOCK = true;
export const groundService = createCollectionService("grounds", null, {
  mapper: groundMapper,
  useMock: USE_MOCK,
  endpoint: "grounds",
});
export const getGrounds = groundService.getAll;
export const getGroundById = groundService.getById;
export const createGround = groundService.create;
export const updateGround = groundService.update;
export const deleteGround = groundService.remove;
