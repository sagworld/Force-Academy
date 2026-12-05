import useCollection from "../../../shared/hooks/useCollection.js";
import { trainerService } from "../services/trainerService.js";

export default function useTrainer(user) {
  return useCollection(trainerService, user);
}
