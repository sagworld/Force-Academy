import useCollection from "../../../shared/hooks/useCollection.js";
import { groundService } from "../services/groundService.js";

export default function useGround() {
  return useCollection(groundService);
}
