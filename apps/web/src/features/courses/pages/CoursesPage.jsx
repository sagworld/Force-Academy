import { FeatureCrudPage } from "../../records/index.js";
import { courseService } from "../services/courseService.js";

export default function CoursesPage() {
  return <FeatureCrudPage page="Courses" service={courseService} />;
}
