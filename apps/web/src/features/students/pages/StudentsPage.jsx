import { useOutletContext } from "react-router-dom";
import { FeatureCrudPage } from "../../records/index.js";
import { studentService } from "../services/studentService.js";

export default function StudentsPage() {
  const { academyProfile } = useOutletContext();
  return <FeatureCrudPage page="Students" service={studentService} academyProfile={academyProfile} />;
}
