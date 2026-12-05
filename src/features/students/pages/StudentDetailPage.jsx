import { useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../../../app/providers/AuthContext.jsx";
import { useUI } from "../../../app/providers/UIContext.jsx";
import { useDashboardData } from "../../dashboard/index.js";
import { StudentOverviewModal } from "../index.js";

export default function StudentDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { locale } = useUI();
  const { data } = useDashboardData(user);
  const student = data.students.find((record) => record.id === id);
  if (!student) return <div className="data-page"><h1>Student not found</h1></div>;
  return <StudentOverviewModal
    student={student}
    data={data}
    onClose={() => navigate("/students")}
    locale={locale}
  />;
}
