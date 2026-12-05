import { createCollectionService } from "../../../shared/storage/collectionStore.js";
import { groundMapper } from "../mappers/groundMapper.js";

function selectGroundsForUser(user, data) {
  const allowedRoles = ["admin", "teacher", "student"];
  return allowedRoles.includes(user?.role) && Array.isArray(data.grounds) ? data.grounds : [];
}

export const USE_MOCK = true;
export const groundService = createCollectionService("grounds", selectGroundsForUser, {
  mapper: groundMapper,
  useMock: USE_MOCK,
  endpoint: "grounds",
});
export async function getGrounds(user) {
  return groundService.getAll(user);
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
