import { useAuth } from "../../../app/providers/AuthContext.jsx";
import { useUI } from "../../../app/providers/UIContext.jsx";
import { useStudent } from "../../students/index.js";
import { useTimetable } from "../index.js";
import { timetableService } from "../services/timetableService.js";
import { FeatureCrudPage } from "../../records/index.js";
import { StudentReadOnlyPage } from "../../examinations/index.js";

export default function TimetablePage() {
  const { user } = useAuth();
  const { locale } = useUI();
  const { data: students } = useStudent(user);
  const { data: records } = useTimetable(user);
  if (user.role === "student") {
    return <StudentReadOnlyPage page="Timetable" user={user} students={students} records={records} locale={locale} />;
  }
  return <FeatureCrudPage page="Timetable" service={timetableService} />;
}
