import { FeatureCrudPage } from "../../records/index.js";
import { academyProfileService } from "../services/academyProfileService.js";

export default function AcademyProfilePage() {
  return <FeatureCrudPage page="Academy Profile" service={academyProfileService} />;
}
