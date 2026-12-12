import { useState } from "react";
import { CalendarDays, Check, Clock3, Download, FileText } from "lucide-react";

import { weekdayOrder, headings } from "../../../shared/constants/index.js";
import { translate } from "../../../shared/i18n/index.js";
import { NoteDownloadLink } from "../../notes/index.js";
import { getFileContentUrl } from "../../../services/fileService.js";


import { StatusPill } from "../../../shared/components/ui/index.js";
import { StudentExamRunner } from "./StudentExamRunner.jsx";

export function StudentReadOnlyPage({
  page, user, students = [], batches = [], trainers = [], records, locale, onRefresh,
}) {
  const t = (value) => translate(locale, value);
  const [activeExam, setActiveExam] = useState(null);
  const student = students.find((item) => item.id === user.studentId);
  const personalRecord = (record) => student
    ? record.studentId
      ? record.studentId === student.id
      : record.name?.trim().toLowerCase() === student.name.trim().toLowerCase()
    : record.name?.trim().toLowerCase() === user.name.trim().toLowerCase();
  const pageColumns = {
    Timetable: [["day", "Day"], ["startTime", "Start time"], ["endTime", "End time"], ["activityType", "Session type"], ["name", "Activity"], ["location", "Location"], ["trainer", "Trainer"]],
    "Notice Board": [["name", "Notice title"], ["description", "Message"], ["date", "Date"], ["audience", "Audience"]],
    Notes: [["name", "Notes title"], ["subject", "Subject"], ["attachment", "Attachment"], ["status", "Status"]],
    Examinations: [["name", "Examination"], ["subject", "Subject"], ["date", "Date & time"], ["duration", "Duration"], ["status", "Status"]],
    "Results & Rankings": [["examTitle", "Examination"], ["score", "Score"], ["rank", "Rank"], ["percentile", "Percentile"], ["label", "Performance"]],
  };
  const visibleRecords = page === "Timetable"
    ? records.filter((record) => record.status !== "Cancelled")
      .sort((left, right) => weekdayOrder.indexOf(left.day) - weekdayOrder.indexOf(right.day) || left.startTime.localeCompare(right.startTime))
    : page === "Notice Board"
    ? records.filter((record) => record.status?.toLowerCase() === "published")
    : page === "Notes"
    ? records.filter((record) => record.status?.toLowerCase() === "published" && record.attachment?.id)
    : page === "Examinations"
      ? records
      : page === "Results & Rankings"
        ? records
        : records.filter(personalRecord);
  const displayRecordValue = (record, key) => {
    if (key === "trainer" && record.trainer
      && !trainers.some((trainer) => trainer.name === record.trainer)) return t("Deleted trainer");
    if (page === "Examinations" && key === "name") return t(record.title || record.name || "—");
    if (page === "Examinations" && key === "date") {
      return new Intl.DateTimeFormat(locale === "en" ? "en-IN" : locale, {
        timeZone: "Asia/Kolkata",
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(record.scheduledAt));
    }
    if (page === "Examinations" && key === "duration") return `${record.durationMinutes} min`;
    if (page === "Results & Rankings" && key === "score") return `${record.score} / ${record.total}`;
    return t(record[key] ?? "—");
  };
  const emptyMessage = page === "Timetable"
    ? t("No timetable entries are available for your batch.")
    : page === "Notice Board"
    ? t("No notices have been published yet.")
    : page === "Notes"
    ? t("No published notes are available yet.")
    : page === "Examinations"
      ? t("No available or past exams are available.")
      : t("No results are available for your account yet.");

  return <div className="data-page student-readonly-page">
    <div className="page-intro"><div><h1>{t(headings[page]?.[0] || page)}</h1></div></div>
    {page === "Examinations" && <div className="student-exam-grid">
      {visibleRecords.map((exam) => {
        const now = Date.now();
        const scheduledAt = Date.parse(exam.scheduledAt);
        const closesAt = exam.closesAt ? Date.parse(exam.closesAt) : Number.POSITIVE_INFINITY;
        const canStart = exam.attempt?.status === "InProgress"
          || (Number.isFinite(scheduledAt) && now >= scheduledAt && now < closesAt);
        return <article className="student-exam-card" key={exam.id}>
        <div className="student-exam-card-top"><StatusPill locale={locale}>{exam.status}</StatusPill><span>{exam.subject}</span></div>
        <h2>{t(exam.title || exam.name)}</h2>
        <div className="student-exam-meta">
          <span><CalendarDays size={14} />{displayRecordValue(exam, "date")}</span>
          <span><Clock3 size={14} />{exam.durationMinutes} {t("minutes")}</span>
          <span><Check size={14} />{exam.questionCount || 0} {t("questions")}</span>
        </div>
        {exam.attempt?.score !== undefined && <p className="score-text">
          {t("Score")}: {exam.attempt.score} / {exam.attempt.total} · {exam.attempt.percentage}%
        </p>}
        {exam.attachment && exam.attempt?.id && <a className="question-download-link"
          href={getFileContentUrl(exam.attachment.id)}>{t("Download attachment")}</a>}
        {canStart && (!exam.attempt || exam.attempt.status === "InProgress") && <button
          className="button button-dark" type="button" onClick={() => setActiveExam(exam)}>
          {t(exam.attempt ? "Resume examination" : "Start examination")}
        </button>}
        {!canStart && !exam.attempt && <p className="student-exam-meta">
          {t("Available from")} {new Intl.DateTimeFormat("en-IN", {
            timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short",
          }).format(new Date(exam.scheduledAt))}
        </p>}
      </article>;
      })}
      {visibleRecords.length === 0 && <div className="notice-empty-state"><FileText size={22} /><b>{emptyMessage}</b></div>}
      {activeExam && <StudentExamRunner exam={activeExam} onClose={() => {
        setActiveExam(null);
        onRefresh?.();
      }} locale={locale} />}
    </div>}
    {page !== "Examinations" &&
    <section className="panel records-panel">
      <div className="records-toolbar"><div className="records-count"><b>{visibleRecords.length} {t(visibleRecords.length === 1 ? "record" : "records")}</b></div></div>
      <div className="table-scroll"><table className="data-table"><thead><tr>{pageColumns[page].map(([key, title]) => <th key={key}>{t(title)}</th>)}</tr></thead><tbody>
        {visibleRecords.map((record) => <tr key={record.id}>
          {pageColumns[page].map(([key]) => <td key={key}>
            {key === "attachment"
              ? page === "Notes" && record.attachment?.id
                ? <NoteDownloadLink attachment={record.attachment} user={user} locale={locale} />
                : record.attachment?.data
                  ? <a className="question-download-link" href={record.attachment.data} download={record.attachment.name}><Download size={13} />{t("Download")}</a>
                  : <span>—</span>
              : key === "status" || key === "difficulty"
              ? <StatusPill locale={locale}>{record[key]}</StatusPill>
              : key === "score"
                ? <span className="score-text">{record[key]}</span>
                : <span>{displayRecordValue(record, key)}</span>}
          </td>)}
        </tr>)}
        {visibleRecords.length === 0 && <tr><td className="empty-row" colSpan={pageColumns[page].length}>{emptyMessage}</td></tr>}
      </tbody></table></div>
    </section>}
  </div>;
}
