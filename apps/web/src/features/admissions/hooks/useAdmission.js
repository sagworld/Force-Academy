import useCollection from "../../../shared/hooks/useCollection.js";
import { admissionService } from "../services/admissionService.js";
import { approveAdmission, saveAdmissionRecord } from "../services/admissionWorkflow.js";

export default function useAdmission(user, query = {}) {
  return {
    ...useCollection(admissionService, user, query),
    approveAdmission,
    saveAdmissionRecord,
  };
}
