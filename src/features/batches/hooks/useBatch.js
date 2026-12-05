import useCollection from "../../../shared/hooks/useCollection.js";
import { batchService } from "../services/batchService.js";

export default function useBatch() {
  return useCollection(batchService);
}
