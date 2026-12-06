import { useAuth } from "../../../app/providers/AuthContext.jsx";
import { useUI } from "../../../app/providers/UIContext.jsx";
import { useStudent } from "../../students/index.js";
import { useBatch } from "../../batches/index.js";
import { useResult } from "../index.js";
import { resultService } from "../services/resultService.js";
import { FeatureCrudPage } from "../../records/index.js";
import { StudentReadOnlyPage } from "../../examinations/index.js";
import { translate } from "../../../shared/i18n/index.js";

export default function ResultsPage() {
  const { user } = useAuth();
  const { locale } = useUI();
  const studentsState = useStudent(user, { page: 1, pageSize: 100 });
  const recordsState = useResult(user);
  const batchesState = useBatch(user, { page: 1, pageSize: 100 });
  const { data: students } = studentsState;
  const { data: records } = recordsState;
  const t = (value) => translate(locale, value);
  if (user.role === "student") {
    const error = studentsState.error || recordsState.error || batchesState.error;
    if (error) return <div className="content-area"><div className="form-error" role="alert">{t("Could not load results. Please try again.")}</div></div>;
    if (studentsState.loading || recordsState.loading || batchesState.loading) return <div className="content-area" role="status">{t("Loading...")}</div>;
    return <StudentReadOnlyPage
      page="Results & Rankings"
      user={user}
      students={students}
      batches={batchesState.data}
      records={records}
      locale={locale}
    />;
  }
  return <FeatureCrudPage page="Results & Rankings" service={resultService} />;
}
