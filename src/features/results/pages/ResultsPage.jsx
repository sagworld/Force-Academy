import { useAuth } from "../../../app/providers/AuthContext.jsx";
import { useUI } from "../../../app/providers/UIContext.jsx";
import { useStudent } from "../../students/index.js";
import { useResult } from "../index.js";
import { resultService } from "../services/resultService.js";
import { FeatureCrudPage } from "../../records/index.js";
import { StudentReadOnlyPage } from "../../examinations/index.js";

export default function ResultsPage() {
  const { user } = useAuth();
  const { locale } = useUI();
  const { data: students } = useStudent(user);
  const { data: records } = useResult(user);
  if (user.role === "student") {
    return <StudentReadOnlyPage page="Results & Rankings" user={user} students={students} records={records} locale={locale} />;
  }
  return <FeatureCrudPage page="Results & Rankings" service={resultService} />;
}
