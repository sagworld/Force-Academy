import { createCollectionService } from "../../../shared/storage/collectionStore.js";
import { trainerMapper } from "../mappers/trainerMapper.js";

export const USE_MOCK = false;
export const trainerService = createCollectionService("trainers", null, {
  mapper: trainerMapper,
  useMock: USE_MOCK,
  endpoint: "trainers",
});
export async function getTrainersForUser(user) {
  return (await trainerService.list({ page: 1, pageSize: 100, user })).data;
}
export async function getTrainers(user, options = {}) {
  return (await trainerService.list({ ...options, user })).data;
}
export async function getTrainerById(id, options) {
  return trainerService.getById(id, options);
}
export async function createTrainer(record) {
  return trainerService.create(record);
}
export async function updateTrainer(id, record) {
  return trainerService.update(id, record);
}
export async function deleteTrainer(id) {
  return trainerService.remove(id);
}
export async function restoreTrainer(id) {
  return trainerService.restore(id);
}
export async function resetTrainerPassword(id) {
  return trainerService.resetPassword(id);
}
