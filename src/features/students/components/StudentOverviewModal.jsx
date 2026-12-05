
import { X } from "lucide-react";
import { translate } from "../../../shared/i18n/index.js";

import { Avatar, StatusPill } from "../../../shared/components/ui/index.js";

export function StudentOverviewModal({ student, data, onClose, locale }) {
  const t = (value) => translate(locale, value);
  const attendanceRecords = (data.attendance || []).filter((record) =>
    record.studentId === student.id
    || record.name?.trim().toLowerCase() === student.name?.trim().toLowerCase()
  );
  const groundRecord = (data.groundLogs || []).find((record) =>
    record.studentId === student.id
    || record.name?.trim().toLowerCase() === student.name?.trim().toLowerCase()
  );
  const paymentRecords = (data.payments || []).filter((record) =>
    record.studentId === student.id
    || record.name?.trim().toLowerCase() === student.name?.trim().toLowerCase()
  );
  const presentCount = attendanceRecords.filter((record) => ["Present", "Late"].includes(record.status)).length;
  const details = [
    ["PRN Number", student.prn],
    ["Course", student.course],
    ["Batch", student.batch],
    ["Phone number", student.phone],
    ["Age", student.age],
    ["Date of birth", student.dob],
    ["Weight", student.weight],
    ["Height", student.height],
    ["Blood group", student.bloodGroup],
    ["Parents number", student.parentPhone],
    ["Address", student.address],
  ];
  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <div className="student-overview-modal">
      <div className="modal-heading">
        <div className="student-overview-title"><Avatar {...student} size="large" /><div><span className="modal-kicker">{t("STUDENT OVERVIEW")}</span><h2>{student.name}</h2><p>{student.id}</p></div></div>
        <button type="button" className="icon-button" onClick={onClose} aria-label={t("Close dialog")}><X size={19} /></button>
      </div>
      <div className="student-overview-body">
        <div className="student-overview-stats">
          <div><span>{t("Attendance")}</span><b>{student.attendance || "0%"}</b></div>
          <div><span>{t("Present days")}</span><b>{presentCount}</b></div>
          <div><span>{t("Payment records")}</span><b>{paymentRecords.length}</b></div>
        </div>
        <div className="student-overview-section">
          <h3>{t("Student details")}</h3>
          <div className="student-detail-grid">{details.map(([label, value]) => <div key={label}><span>{t(label)}</span><b>{value || "—"}</b></div>)}</div>
        </div>
        <div className="student-overview-section">
          <h3>{t("Recent attendance")}</h3>
          {attendanceRecords.length ? <div className="student-overview-list">{attendanceRecords.slice(-5).reverse().map((record) => <div key={record.id}><span>{record.date} · {record.time}</span><StatusPill locale={locale}>{record.status}</StatusPill></div>)}</div> : <p className="student-overview-empty">{t("No attendance records yet.")}</p>}
        </div>
        <div className="student-overview-section">
          <h3>{t("Training record")}</h3>
          {groundRecord ? <div className="student-overview-grid"><div><span>{t("Running records")}</span><b>{groundRecord.runs?.length || 0}</b></div><div><span>{t("Shot-put throws")}</span><b>{groundRecord.shotPutThrows?.length || 0}</b></div><div><span>{t("Other activities")}</span><b>{groundRecord.otherActivities?.length || 0}</b></div></div> : <p className="student-overview-empty">{t("No training records yet.")}</p>}
        </div>
        <div className="student-overview-section">
          <h3>{t("Payment history")}</h3>
          {paymentRecords.length ? <div className="student-overview-list">{paymentRecords.map((record) => <div key={record.id}><span>{record.description} · {record.date}</span><b>{record.amount}</b></div>)}</div> : <p className="student-overview-empty">{t("No fee records yet.")}</p>}
        </div>
      </div>
    </div>
  </div>;
}
