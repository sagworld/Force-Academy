
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { translate } from "../../../shared/i18n/index.js";

import { Avatar, StatusPill } from "../../../shared/components/ui/index.js";
import { getAttendanceForStudent, getAttendanceSummary } from "../../attendance/index.js";
import { getFeeSummary, getPayments } from "../../fees/index.js";
import { getGroundLogs } from "../../ground-management/index.js";
import { formatFeeAmount, displayPaymentDate } from "../../../shared/utils/fees.js";

export function StudentOverviewModal({ student, user, onClose, locale }) {
  const t = (value) => translate(locale, value);
  const [attendanceRecords, setAttendanceRecords] = useState([]);
  const [attendanceSummary, setAttendanceSummary] = useState(null);
  const [feeSummary, setFeeSummary] = useState(null);
  const [paymentRecords, setPaymentRecords] = useState([]);
  const [groundRecords, setGroundRecords] = useState([]);
  const [attendanceError, setAttendanceError] = useState("");
  const groundRecord = groundRecords[0];
  const presentCount = Number(attendanceSummary?.present ?? 0) + Number(attendanceSummary?.late ?? 0);

  useEffect(() => {
    let active = true;
    setAttendanceRecords([]);
    setAttendanceSummary(null);
    setGroundRecords([]);
    setAttendanceError("");
    Promise.all([
      getAttendanceForStudent(student.id, { page: 1, pageSize: 5, sort: "date:desc" }),
      getAttendanceSummary({ studentId: student.id }),
      getFeeSummary(student.id),
      getPayments(user, { studentId: student.id, page: 1, pageSize: 5, sort: "paidOn:desc" }),
      getGroundLogs(user, { studentId: student.id, sort: "date:desc" }),
    ]).then(([records, summary, fees, payments, groundLogs]) => {
      if (active) {
        setAttendanceRecords(records);
        setAttendanceSummary(summary);
        setFeeSummary(fees);
        setPaymentRecords(payments.data);
        setGroundRecords(groundLogs);
      }
    }).catch((error) => {
      console.error("Could not load student overview details.", error);
      if (active) setAttendanceError(t("Could not load student details."));
    });
    return () => { active = false; };
  }, [student.id, user, locale]);

  const details = [
    ["PRN Number", student.prn],
    ["Course", student.courseName || (student.courseId ? "Deleted course" : "—")],
    ["Batch", student.batchName || (student.batchId ? "Deleted batch" : "—")],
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
        {attendanceError && <p className="form-error" role="alert">{attendanceError}</p>}
        <div className="student-overview-stats">
          <div><span>{t("Attendance")}</span><b>{attendanceSummary?.percentage === null || attendanceSummary?.percentage === undefined ? "—" : `${attendanceSummary.percentage}%`}</b></div>
          <div><span>{t("Present days")}</span><b>{presentCount}</b></div>
          <div><span>{t("Fee status")}</span><b>{t(feeSummary?.feeStatus || "No plan")}</b></div>
        </div>
        <div className="student-overview-section">
          <h3>{t("Student details")}</h3>
          <div className="student-detail-grid">{details.map(([label, value]) => <div key={label}><span>{t(label)}</span><b>{value || "—"}</b></div>)}</div>
        </div>
        <div className="student-overview-section">
          <h3>{t("Recent attendance")}</h3>
          {attendanceRecords.length ? <div className="student-overview-list">{attendanceRecords.map((record) => <div key={record.id}><span>{record.date || "—"}</span><StatusPill locale={locale}>{record.status}</StatusPill></div>)}</div> : <p className="student-overview-empty">{t("No attendance records yet.")}</p>}
        </div>
        <div className="student-overview-section">
          <h3>{t("Training record")}</h3>
          {groundRecord ? <div className="student-overview-grid"><div><span>{t("Running records")}</span><b>{groundRecord.runs?.length || 0}</b></div><div><span>{t("Shot-put throws")}</span><b>{groundRecord.shotPutThrows?.length || 0}</b></div><div><span>{t("Other activities")}</span><b>{groundRecord.otherActivities?.length || 0}</b></div></div> : <p className="student-overview-empty">{t("No training records yet.")}</p>}
        </div>
        <div className="student-overview-section">
          <h3>{t("Payment history")} · {paymentRecords.length}</h3>
          {paymentRecords.length ? <div className="student-overview-list">{paymentRecords.map((record) => <div key={record.id}><span>{record.description} · {displayPaymentDate(record.date)}</span><b>{formatFeeAmount(record.amount)}</b></div>)}</div> : <p className="student-overview-empty">{t("No fee records yet.")}</p>}
          {feeSummary?.balance != null && <p className="student-overview-empty">{t("Balance due")}: {formatFeeAmount(feeSummary.balance)}</p>}
        </div>
      </div>
    </div>
  </div>;
}
