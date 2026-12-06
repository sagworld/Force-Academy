
import { Users, X } from "lucide-react";
import { translate } from "../../../shared/i18n/index.js";

import { Avatar, StatusPill } from "../../../shared/components/ui/index.js";

export function CourseStudentsModal({ course, students, onClose, locale }) {
  const t = (value) => translate(locale, value);
  const courseId = typeof course === "string" ? null : course.id;
  const courseName = typeof course === "string" ? course : course.name;
  const courseStudents = (students || []).filter((student) => courseId
    ? student.courseId === courseId
    : student.course === courseName || student.courseName === courseName);
  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <div className="course-students-modal">
      <div className="modal-heading">
        <div><span className="modal-kicker">{t("COURSE OVERVIEW")}</span><h2>{courseName}</h2></div>
        <button type="button" className="icon-button" onClick={onClose} aria-label={t("Close dialog")}><X size={19} /></button>
      </div>
      <div className="course-students-body">
        <div className="course-student-count"><Users size={18} /><div><b>{courseStudents.length}</b><span>{t("students enrolled")}</span></div></div>
        {courseStudents.length ? <div className="course-student-list">{courseStudents.map((student) => <div key={student.id}><Avatar {...student} /><div><b>{student.name}</b><span>{student.prn || "—"} · {t(student.batchName || student.batch || "Deleted batch")}</span></div><StatusPill locale={locale}>{student.status}</StatusPill></div>)}</div> : <p className="student-overview-empty">{t("No students found for this course.")}</p>}
      </div>
    </div>
  </div>;
}
