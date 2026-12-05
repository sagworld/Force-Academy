import { FeatureCrudPage } from "../../records/index.js";
import { admissionService } from "../services/admissionService.js";

export default function AdmissionsPage() {
  return <FeatureCrudPage page="Admissions" service={admissionService} />;
}
