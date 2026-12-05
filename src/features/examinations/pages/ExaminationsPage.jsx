import { useAuth } from "../../../app/providers/AuthContext.jsx";
import { useUI } from "../../../app/providers/UIContext.jsx";
import { useExamination } from "../index.js";
import { examinationService } from "../services/examinationService.js";
import { FeatureCrudPage } from "../../records/index.js";
import { StudentReadOnlyPage } from "../components/StudentReadOnlyPage.jsx";

export default function ExaminationsPage() {
  const { user } = useAuth();
  const { locale } = useUI();
  const { data: records } = useExamination(user);
  if (user.role === "student") {
    return <StudentReadOnlyPage page="Examinations" user={user} students={[]} records={records} locale={locale} />;
  }
  return <FeatureCrudPage page="Examinations" service={examinationService} />;
}
