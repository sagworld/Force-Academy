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
  const studentsState = useStudent(user);
  const recordsState = useTimetable(user);
  const batchesState = useBatch(user);
  const trainersState = useTrainer(user);
  const { data: students } = studentsState;
  const { data: records } = recordsState;
  const t = (value) => translate(locale, value);
  if (user.role === "student") {
    const error = studentsState.error || recordsState.error || batchesState.error || trainersState.error;
    if (error) return <div className="content-area"><div className="form-error" role="alert">{t("Could not load timetable. Please try again.")}</div></div>;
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
