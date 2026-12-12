import { useOutletContext } from "react-router-dom";
import { FeatureCrudPage } from "../../records/index.js";
import { admissionService } from "../services/admissionService.js";
import AdmissionApplicationWizard from "../components/AdmissionApplicationWizard.jsx";

export default function AdmissionsPage() {
  const { academyProfile } = useOutletContext();
  return <FeatureCrudPage
    page="Admissions"
    service={admissionService}
    CreateFlow={AdmissionApplicationWizard}
    academyProfile={academyProfile}
  />;
}
