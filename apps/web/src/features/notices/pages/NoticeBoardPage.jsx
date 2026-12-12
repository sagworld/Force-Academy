import { useAuth } from "../../../app/providers/AuthContext.jsx";
import { useUI } from "../../../app/providers/UIContext.jsx";
import { useStudent } from "../../students/index.js";
import { useNotice } from "../index.js";
import { noticeService } from "../services/noticeService.js";
import { FeatureCrudPage } from "../../records/index.js";
import { StudentReadOnlyPage } from "../../examinations/index.js";
import { translate } from "../../../shared/i18n/index.js";

function StudentNoticeBoard({ user, locale }) {
  const studentsState = useStudent(user, { page: 1, pageSize: 100 });
  const noticesState = useNotice(user, { page: 1, pageSize: 100, sort: "createdAt:desc" });
  const { data: students } = studentsState;
  const { data: records } = noticesState;
  const t = (value) => translate(locale, value);
  const error = studentsState.error || noticesState.error;
  if (error) return <div className="content-area">
    <div className="form-error" role="alert">
      {t("Could not load notices. Please try again.")}
      <button
        type="button"
        className="button button-outline"
        onClick={() => Promise.all([studentsState.refresh(), noticesState.refresh()])}
      >
        {t("Retry")}
      </button>
    </div>
  </div>;
  if (studentsState.loading || noticesState.loading) {
    return <div className="content-area" role="status">{t("Loading...")}</div>;
  }
  return <StudentReadOnlyPage page="Notice Board" user={user} students={students} records={records} locale={locale} />;
}

export default function NoticeBoardPage() {
  const { user } = useAuth();
  const { locale } = useUI();
  if (user.role === "student") return <StudentNoticeBoard user={user} locale={locale} />;
  return <FeatureCrudPage page="Notice Board" service={noticeService} />;
}
