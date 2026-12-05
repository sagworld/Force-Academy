import { FeatureCrudPage } from "../../records/index.js";
import { studentService } from "../services/studentService.js";

export default function StudentsPage() {
  return <FeatureCrudPage page="Students" service={studentService} />;
}
