import { useAuth } from "../../../app/providers/AuthContext.jsx";
import { useUI } from "../../../app/providers/UIContext.jsx";
import { useStudent } from "../../students/index.js";
import { useTimetable } from "../index.js";
import { useBatch } from "../../batches/index.js";
import { useTrainer } from "../../trainers/index.js";
import { timetableService } from "../services/timetableService.js";
import { FeatureCrudPage } from "../../records/index.js";
import { StudentReadOnlyPage } from "../../examinations/index.js";
import { translate } from "../../../shared/i18n/index.js";

export default function TimetablePage() {
  const { user } = useAuth();
  const { locale } = useUI();
  const studentsState = useStudent(user, { page: 1, pageSize: 100 });
  const recordsState = useTimetable(user, { page: 1, pageSize: 100, sort: "dayOfWeek:asc" });
  const batchesState = useBatch(user, { page: 1, pageSize: 100 });
  const trainersState = useTrainer(user, { page: 1, pageSize: 100 });
  const { data: students } = studentsState;
  const { data: records } = recordsState;
  const t = (value) => translate(locale, value);
  if (user.role === "student") {
    const error = studentsState.error || recordsState.error || batchesState.error || trainersState.error;
    if (error) return <div className="content-area"><div className="form-error" role="alert">{t("Could not load timetable. Please try again.")}<button type="button" className="button button-outline" onClick={() => Promise.all([studentsState.refresh(), recordsState.refresh(), batchesState.refresh(), trainersState.refresh()])}>{t("Retry")}</button></div></div>;
    if (studentsState.loading || recordsState.loading || batchesState.loading || trainersState.loading) return <div className="content-area" role="status">{t("Loading...")}</div>;
    return <StudentReadOnlyPage
      page="Timetable"
      user={user}
      students={students}
      batches={batchesState.data}
      trainers={trainersState.data}
      records={records}
      locale={locale}
    />;
  }
  return <FeatureCrudPage page="Timetable" service={timetableService} />;
}
