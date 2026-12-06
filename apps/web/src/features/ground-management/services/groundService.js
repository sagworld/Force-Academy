import { createCollectionService } from "../../../shared/storage/collectionStore.js";
import { groundMapper } from "../mappers/groundMapper.js";

export const USE_MOCK = false;
export const groundService = createCollectionService("grounds", null, {
  mapper: groundMapper,
  useMock: USE_MOCK,
  endpoint: "facilities",
});
export async function getGrounds(user, options = {}) {
  return (await groundService.list({ ...options, user })).data;
}
export async function getGroundById(id, options) {
  return groundService.getById(id, options);
}
export async function createGround(record) {
  return groundService.create(record);
}
export async function updateGround(id, record) {
  return groundService.update(id, record);
}
export async function deleteGround(id) {
  return groundService.remove(id);
}
