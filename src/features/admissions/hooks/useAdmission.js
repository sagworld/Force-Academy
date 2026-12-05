import useCollection from "../../../shared/hooks/useCollection.js";
import { admissionService } from "../services/admissionService.js";

export default function useAdmission(user) {
  return useCollection(admissionService, user);
}
