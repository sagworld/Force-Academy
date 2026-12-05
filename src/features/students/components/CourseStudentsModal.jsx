
import { Users, X } from "lucide-react";
import { translate } from "../../../shared/i18n/index.js";

import { Avatar, StatusPill } from "../../../shared/components/ui/index.js";

export function CourseStudentsModal({ course, students, onClose, locale }) {
  const t = (value) => translate(locale, value);
  const courseStudents = (students || []).filter((student) => student.course === course);
  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <div className="course-students-modal">
      <div className="modal-heading">
        <div><span className="modal-kicker">{t("COURSE OVERVIEW")}</span><h2>{course}</h2></div>
        <button type="button" className="icon-button" onClick={onClose} aria-label={t("Close dialog")}><X size={19} /></button>
      </div>
      <div className="course-students-body">
        <div className="course-student-count"><Users size={18} /><div><b>{courseStudents.length}</b><span>{t("students enrolled")}</span></div></div>
        {courseStudents.length ? <div className="course-student-list">{courseStudents.map((student) => <div key={student.id}><Avatar {...student} /><div><b>{student.name}</b><span>{student.prn || "—"} · {t(student.batch)}</span></div><StatusPill locale={locale}>{student.status}</StatusPill></div>)}</div> : <p className="student-overview-empty">{t("No students found for this course.")}</p>}
      </div>
    </div>
  </div>;
}
