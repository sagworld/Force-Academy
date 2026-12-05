import { useAuth } from "../../../app/providers/AuthContext.jsx";
import { useUI } from "../../../app/providers/UIContext.jsx";
import { useExamination } from "../index.js";
import { examinationService } from "../services/examinationService.js";
import { FeatureCrudPage } from "../../records/index.js";
import { StudentReadOnlyPage } from "../components/StudentReadOnlyPage.jsx";
import { translate } from "../../../shared/i18n/index.js";

export default function ExaminationsPage() {
  const { user } = useAuth();
  const { locale } = useUI();
  const recordsState = useExamination(user);
  const { data: records } = recordsState;
  const t = (value) => translate(locale, value);
  if (user.role === "student") {
    if (recordsState.error) return <div className="content-area"><div className="form-error" role="alert">{t("Could not load examinations. Please try again.")}</div></div>;
    if (recordsState.loading) return <div className="content-area" role="status">{t("Loading...")}</div>;
    return <StudentReadOnlyPage page="Examinations" user={user} students={[]} records={records} locale={locale} />;
  }
  return <FeatureCrudPage page="Examinations" service={examinationService} />;
}
