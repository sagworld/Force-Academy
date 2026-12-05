import { useAuth } from "../../../app/providers/AuthContext.jsx";
import { useUI } from "../../../app/providers/UIContext.jsx";
import { useNote } from "../index.js";
import { noteService } from "../services/noteService.js";
import { FeatureCrudPage } from "../../records/index.js";
import { StudentReadOnlyPage } from "../../examinations/index.js";

export default function NotesPage() {
  const { user } = useAuth();
  const { locale } = useUI();
  const { data: records } = useNote(user);
  if (user.role === "student") {
    return <StudentReadOnlyPage page="Notes" user={user} students={[]} records={records} locale={locale} />;
  }
  return <FeatureCrudPage page="Notes" service={noteService} />;
}
