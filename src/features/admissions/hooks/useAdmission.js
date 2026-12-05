import useCollection from "../../../shared/hooks/useCollection.js";
import { admissionService } from "../services/admissionService.js";

export default function useAdmission() {
  return useCollection(admissionService);
}
