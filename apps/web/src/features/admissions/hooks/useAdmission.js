import useCollection from "../../../shared/hooks/useCollection.js";
import { admissionService } from "../services/admissionService.js";
import { approveAdmission, saveAdmissionRecord } from "../services/admissionWorkflow.js";

export default function useAdmission(user) {
  return {
    ...useCollection(admissionService, user),
    approveAdmission,
    saveAdmissionRecord,
  };
}
