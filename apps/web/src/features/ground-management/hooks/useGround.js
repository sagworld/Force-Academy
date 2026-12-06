import useCollection from "../../../shared/hooks/useCollection.js";
import { groundService } from "../services/groundService.js";

export default function useGround(user, query = {}) {
  return useCollection(groundService, user, query);
}
