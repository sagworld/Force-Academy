export { default as useAdmission } from "./hooks/useAdmission.js";
export {
  getAdmissions, getAdmissionsForUser, getAdmissionById, createAdmission,
  updateAdmission, deleteAdmission, approveAdmission, unapproveAdmission,
} from "./services/admissionService.js";
