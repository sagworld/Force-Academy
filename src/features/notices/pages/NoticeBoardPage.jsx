import { useAuth } from "../../../app/providers/AuthContext.jsx";
import { useUI } from "../../../app/providers/UIContext.jsx";
import { useStudent } from "../../students/index.js";
import { useNotice } from "../index.js";
import { noticeService } from "../services/noticeService.js";
import { FeatureCrudPage } from "../../records/index.js";
import { StudentReadOnlyPage } from "../../examinations/index.js";

export default function NoticeBoardPage() {
  const { user } = useAuth();
  const { locale } = useUI();
  const { data: students } = useStudent(user);
  const { data: records } = useNotice(user);
  if (user.role !== "admin") {
    return <StudentReadOnlyPage page="Notice Board" user={user} students={students} records={records} locale={locale} />;
  }
  return <FeatureCrudPage page="Notice Board" service={noticeService} />;
}
