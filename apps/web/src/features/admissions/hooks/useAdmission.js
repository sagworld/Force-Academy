import useCollection from "../../../shared/hooks/useCollection.js";
import { admissionService } from "../services/admissionService.js";

export default function useAdmission(user, query = {}) {
  return useCollection(admissionService, user, query);
}
