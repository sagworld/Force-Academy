import { createCollectionService } from "../../../shared/storage/collectionStore.js";

export const trainerService = createCollectionService("trainers");
export const getTrainers = trainerService.getAll;
export const getTrainerById = trainerService.getById;
export const createTrainer = trainerService.create;
export const updateTrainer = trainerService.update;
export const deleteTrainer = trainerService.remove;
