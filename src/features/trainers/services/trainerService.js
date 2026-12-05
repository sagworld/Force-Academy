import { createCollectionService } from "../../../shared/storage/collectionStore.js";
import { findStudentForUser } from "../../../shared/utils/identity.js";

function selectTrainersForUser(user, data) {
  const trainers = Array.isArray(data.trainers) ? data.trainers : [];
  if (user?.role === "admin") return trainers;
  if (user?.role === "teacher") return trainers.filter((trainer) => trainer.name === user.name);
  if (user?.role === "student") {
    const student = findStudentForUser(data.students || [], user);
    const batch = (data.batches || []).find((item) => item.name === student?.batch);
    return trainers.filter((trainer) => trainer.name === batch?.trainer);
  }
  return [];
}

export const trainerService = createCollectionService("trainers", selectTrainersForUser);
export function getTrainersForUser(user) {
  return trainerService.getForUserSync(user);
}
export const getTrainers = trainerService.getAll;
export const getTrainerById = trainerService.getById;
export const createTrainer = trainerService.create;
export const updateTrainer = trainerService.update;
export const deleteTrainer = trainerService.remove;
