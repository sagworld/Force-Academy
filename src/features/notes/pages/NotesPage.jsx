import { useAuth } from "../../../app/providers/AuthContext.jsx";
import { useUI } from "../../../app/providers/UIContext.jsx";
import { useNote } from "../index.js";
import { noteService } from "../services/noteService.js";
import { FeatureCrudPage } from "../../records/index.js";
import { StudentReadOnlyPage } from "../../examinations/index.js";
import { translate } from "../../../shared/i18n/index.js";

export default function NotesPage() {
  const { user } = useAuth();
  const { locale } = useUI();
  const recordsState = useNote(user);
  const { data: records } = recordsState;
  if (user.role === "student") {
    const t = (value) => translate(locale, value);
    if (recordsState.error) return <div className="content-area">
      <div className="form-error" role="alert">
        {t("Could not load notes. Please try again.")}
        <button type="button" className="button button-outline" onClick={recordsState.refresh}>
          {t("Retry")}
        </button>
      </div>
    </div>;
    if (recordsState.loading) return <div className="content-area" role="status">{t("Loading...")}</div>;
    return <StudentReadOnlyPage page="Notes" user={user} students={[]} records={records} locale={locale} />;
  }
  return <FeatureCrudPage page="Notes" service={noteService} />;
}
