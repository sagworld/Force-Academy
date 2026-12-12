import { useAuth } from "../../../app/providers/AuthContext.jsx";
import { useUI } from "../../../app/providers/UIContext.jsx";
import { useBatch } from "../../batches/index.js";
import { useCourse } from "../../courses/index.js";
import { useStudent } from "../../students/index.js";
import { saveGroundLog, useGroundLogs } from "../index.js";
import { GroundManagement } from "../index.js";
import { translate } from "../../../shared/i18n/index.js";

export default function GroundManagementPage() {
  const { user } = useAuth();
  const { locale, search, setSearch, setToast } = useUI();
  const studentsState = useStudent(user, { page: 1, pageSize: 100 });
  const batchesState = useBatch(user, { page: 1, pageSize: 100 });
  const coursesState = useCourse(user, { page: 1, pageSize: 100 });
  const groundState = useGroundLogs(user);
  const { data: students } = studentsState;
  const { data: batches } = batchesState;
  const { data: courses } = coursesState;
  const { entries } = groundState;
  const t = (value) => translate(locale, value);

  const error = studentsState.error || batchesState.error || coursesState.error || groundState.error;
  const loading = studentsState.loading || batchesState.loading || coursesState.loading || groundState.loading;
  if (error) return <div className="content-area"><div className="form-error" role="alert">{t("Could not load ground management data. Please try again.")}<button type="button" className="button button-outline" onClick={() => Promise.all([studentsState.refresh(), batchesState.refresh(), coursesState.refresh(), groundState.refresh()])}>{t("Retry")}</button></div></div>;
  if (loading) return <div className="content-area" role="status">{t("Loading...")}</div>;

  async function saveEntry(entry) {
    try {
      await saveGroundLog(entry);
      await groundState.refresh();
      setToast(t("Daily training log saved."));
    } catch (error) {
      console.error("Could not save the daily training log.", error);
      setToast(t("Could not save the daily training log. Please try again."));
    }
  }

  return <GroundManagement
    user={user}
    students={students}
    courses={courses}
    batches={batches}
    entries={entries}
    search={search}
    setSearch={setSearch}
    onSaveEntry={saveEntry}
    locale={locale}
  />;
}
