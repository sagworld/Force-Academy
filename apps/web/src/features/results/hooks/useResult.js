import useCollection from "../../../shared/hooks/useCollection.js";
import { resultService } from "../services/resultService.js";

export default function useResult(user) {
  return useCollection(resultService, user);
}
