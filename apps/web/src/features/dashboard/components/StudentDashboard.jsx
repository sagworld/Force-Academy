
import { useEffect, useState } from "react";
import { ArrowRight, ClipboardCheck, Dumbbell, FileText, GraduationCap, Trophy, Wallet } from "lucide-react";


import { translate } from "../../../shared/i18n/index.js";
import { attendanceDateKey, normalizeGroundEntry } from "../../../shared/utils/index.js";
import { getAttendanceSummary } from "../../attendance/index.js";
import { getFeeSummary } from "../../fees/index.js";
import { formatFeeAmount } from "../../../shared/utils/fees.js";

import { StatusPill } from "../../../shared/components/ui/index.js";


export function StudentDashboard({ user, data, onNavigate, locale }) {
  const t = (value) => translate(locale, value);
  const localeCode = locale === "mr" ? "mr-IN" : locale === "hi" ? "hi-IN" : "en-IN";
  const [attendanceSummary, setAttendanceSummary] = useState(null);
  const [attendanceSummaryError, setAttendanceSummaryError] = useState("");
  const [attendanceSummaryLoading, setAttendanceSummaryLoading] = useState(true);
  const [feeSummary, setFeeSummary] = useState(null);
  const [feeSummaryError, setFeeSummaryError] = useState("");
  const [feeSummaryLoading, setFeeSummaryLoading] = useState(true);
  const userName = String(user.name ?? "").trim().toLowerCase();
  const student = (data.students || []).find((item) =>
    item.email?.toLowerCase() === user.email?.toLowerCase()
      || String(item.name ?? "").trim().toLowerCase() === userName,
  );
  const studentName = String(student?.name ?? "").trim().toLowerCase();
  const sameStudent = (record) => student
    ? record.studentId
      ? record.studentId === student.id
      : String(record.name ?? "").trim().toLowerCase() === studentName
    : String(record.name ?? "").trim().toLowerCase() === userName;
  const attendance = (data.attendance || [])
    .filter((record) => user.studentId && record.studentId === user.studentId)
    .sort((left, right) => attendanceDateKey(right.date).localeCompare(attendanceDateKey(left.date)));
  const training = (data.groundLogs || [])
    .filter(sameStudent)
    .sort((left, right) => right.date.localeCompare(left.date));
  const payments = (data.payments || []).filter(sameStudent);
  const results = (data.results || []).filter(sameStudent);
  const upcomingExams = (data.examinations || [])
    .filter((exam) => exam.status?.toLowerCase() === "upcoming")
    .sort((left, right) => new Date(left.date).getTime() - new Date(right.date).getTime());
  const notices = (data.notices || [])
    .filter((notice) => notice.status?.toLowerCase() === "published"
      && ["All students", "All batches", student?.batch].includes(notice.audience || "All students"))
    .slice(0, 4);
  const todayName = new Date().toLocaleDateString("en-US", { weekday: "long" });
  const todaysSchedule = (data.timetable || [])
    .filter((item) => item.day === todayName && (!student?.batch || item.batch === student.batch) && item.status !== "Cancelled")
    .sort((left, right) => left.startTime.localeCompare(right.startTime));
  const batch = (data.batches || []).find((item) => item.name === student?.batch);
  const batchLabel = student?.batch
    ? batch ? t(student.batch) : t("Deleted batch")
    : t("Unassigned batch");
  const trainer = (data.trainers || []).find((item) => item.name === batch?.trainer);
  const attendanceRate = attendanceSummary?.percentage === null
    || attendanceSummary?.percentage === undefined
    ? "—"
    : `${attendanceSummary.percentage}%`;
  const attendanceCount = Number(attendanceSummary?.total ?? 0);
  const latestResult = results[0];
  useEffect(() => {
    let active = true;
    setAttendanceSummary(null);
    setAttendanceSummaryError("");
    setAttendanceSummaryLoading(true);
    if (!user.studentId) {
      setAttendanceSummaryLoading(false);
      return () => { active = false; };
    }
    getAttendanceSummary({ studentId: user.studentId })
      .then((summary) => {
        if (active) setAttendanceSummary(summary);
      })
      .catch((error) => {
        console.error("Could not load student attendance summary.", error);
        if (active) setAttendanceSummaryError(t("Could not load attendance summary."));
      })
      .finally(() => {
        if (active) setAttendanceSummaryLoading(false);
      });
    return () => { active = false; };
  }, [user.studentId, locale]);

  useEffect(() => {
    let active = true;
    setFeeSummary(null);
    setFeeSummaryError("");
    setFeeSummaryLoading(true);
    if (!user.studentId) {
      setFeeSummaryLoading(false);
      return () => { active = false; };
    }
    getFeeSummary(user.studentId)
      .then((summary) => {
        if (active) setFeeSummary(summary);
      })
      .catch((error) => {
        console.error("Could not load student fee summary.", error);
        if (active) setFeeSummaryError(t("Could not load fee summary."));
      })
      .finally(() => {
        if (active) setFeeSummaryLoading(false);
      });
    return () => { active = false; };
  }, [user.studentId, locale]);

  function formatDate(value) {
    const key = attendanceDateKey(value);
    if (!key) return value || "—";
    return new Date(`${key}T12:00:00`).toLocaleDateString(localeCode, {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  }

  function trainingSummary(entry) {
    const runs = normalizeGroundEntry(entry).runs
      .filter((run) => Number(run.distanceMeters) > 0 && Number(run.timeSeconds) > 0)
      .map((run) => `${run.distanceMeters} m · ${run.timeSeconds} s`);
    const throws = normalizeGroundEntry(entry).shotPutThrows
      .filter((attempt) => Number(attempt.distanceMeters) > 0)
      .map((attempt) => `${attempt.distanceMeters} m`);
    const activities = normalizeGroundEntry(entry).otherActivities
      .filter((activity) => activity.name || activity.details)
      .map((activity) => [activity.name, activity.details].filter(Boolean).join(": "));
    return [...runs, ...throws, ...activities].join(" · ") || t("No activity details");
  }

  return <div className="dashboard-layout student-dashboard">
    <div className="welcome-strip student-welcome">
      <div className="welcome-copy">
        <div className="eyebrow"><GraduationCap size={14} />{t("Your progress")}</div>
        <h1>{t("Welcome back,")} {student?.name || user.name}</h1>
        <p>{student ? `${t(student.course)} · ${batchLabel}` : t("Your student profile is not linked yet.")}</p>
        {student && <div className="student-profile-meta">
          <span>{t("PRN Number")}: <b>{student.prn}</b></span>
          <span>{t("Student ID")}: <b>{student.id}</b></span>
          {trainer && <span>{t("Trainer")}: <b>{trainer.name}</b></span>}
          {batch?.schedule && <span>{t("Schedule")}: <b>{t(batch.schedule)}</b></span>}
        </div>}
      </div>
      <button className="button button-dark" onClick={() => onNavigate("Ground Management")}><Dumbbell size={15} />{t("Go to training")}</button>
    </div>

    <div className="metric-grid">
      <div className="metric-card"><div className="metric-top"><span>{t("Attendance rate")}</span><span className="metric-icon metric-green"><ClipboardCheck size={16} /></span></div><div className="metric-value">{attendanceRate}</div><div className="metric-foot">{attendanceSummaryLoading ? t("Loading...") : attendanceSummaryError || `${attendanceCount} ${t(attendanceCount === 1 ? "day marked" : "days marked")}`}</div></div>
      <div className="metric-card"><div className="metric-top"><span>{t("Training sessions")}</span><span className="metric-icon metric-blue"><Dumbbell size={16} /></span></div><div className="metric-value">{training.length}</div><div className="metric-foot">{t("Recorded for you")}</div></div>
      <div className="metric-card"><div className="metric-top"><span>{t("Fee status")}</span><span className="metric-icon metric-amber"><Wallet size={16} /></span></div><div className="metric-value student-metric-text">{feeSummaryLoading ? t("Loading...") : t(feeSummary?.feeStatus || "No plan")}</div><div className="metric-foot">{feeSummaryError || (feeSummary?.balance == null ? t("No fee plan") : `${formatFeeAmount(feeSummary.balance)} ${t("balance due")}`)}</div></div>
      <div className="metric-card"><div className="metric-top"><span>{t("Latest result")}</span><span className="metric-icon metric-violet"><Trophy size={16} /></span></div><div className="metric-value student-metric-text">{latestResult?.score || "—"}</div><div className="metric-foot">{latestResult ? t(latestResult.status) : t("No exam results yet.")}</div></div>
    </div>

    <div className="student-dashboard-grid">
      <section className="panel student-dashboard-panel">
        <div className="panel-heading"><div><h2>{t("Recent attendance")}</h2><p>{t("Your latest attendance records")}</p></div><button className="text-button" onClick={() => onNavigate("Class Attendance")}>{t("View attendance")} <ArrowRight size={14} /></button></div>
        <div className="student-record-list">
          {attendance.slice(0, 5).map((record) => <div className="student-record-row" key={record.id}>
            <span>{formatDate(record.date)}</span><StatusPill locale={locale}>{record.status}</StatusPill>
          </div>)}
          {attendance.length === 0 && <p className="student-empty-state">{t("No attendance records yet.")}</p>}
        </div>
      </section>

      <section className="panel student-dashboard-panel">
        <div className="panel-heading"><div><h2>{t("Recent training")}</h2><p>{t("Your recorded ground practice")}</p></div><button className="text-button" onClick={() => onNavigate("Ground Management")}>{t("View training")} <ArrowRight size={14} /></button></div>
        <div className="student-record-list">
          {training.slice(0, 4).map((entry) => <div className="student-record-row student-training-row" key={entry.id}>
            <div><b>{formatDate(entry.date)}</b><small>{trainingSummary(entry)}</small></div>
          </div>)}
          {training.length === 0 && <p className="student-empty-state">{t("No training records yet.")}</p>}
        </div>
      </section>

      <section className="panel student-dashboard-panel">
        <div className="panel-heading"><div><h2>{t("Fees & payments")}</h2><p>{t("Your payment history")}</p></div></div>
        <div className="student-record-list">
          {payments.map((payment) => <div className="student-record-row student-payment-row" key={payment.id}>
            <div><b>{t(payment.description)}</b><small>{payment.date}</small></div><div className="student-payment-value"><b>{formatFeeAmount(payment.amount)}</b><StatusPill locale={locale}>{payment.status}</StatusPill></div>
          </div>)}
          {payments.length === 0 && <p className="student-empty-state">{t("No fee records yet.")}</p>}
        </div>
      </section>

      <section className="panel student-dashboard-panel">
        <div className="panel-heading"><div><h2>{t("Exam results")}</h2><p>{t("Your recorded scores and performance")}</p></div></div>
        <div className="student-record-list">
          {results.map((result) => <div className="student-record-row student-result-row" key={result.id}>
            <div><b>{t(result.name || student?.name || "Deleted student")}</b><small>{result.batch ? (data.batches || []).some((item) => item.name === result.batch) ? t(result.batch) : t("Deleted batch") : t("Unassigned batch")}</small></div><div className="student-payment-value"><b>{result.score ?? "—"}</b><StatusPill locale={locale}>{result.status}</StatusPill></div>
          </div>)}
          {results.length === 0 && <p className="student-empty-state">{t("No exam results yet.")}</p>}
        </div>
      </section>

      <section className="panel student-dashboard-panel">
        <div className="panel-heading"><div><h2>{t("Notice board")}</h2><p>{t("Latest academy announcements")}</p></div><button className="text-button" onClick={() => onNavigate("Notice Board")}>{t("View all")} <ArrowRight size={14} /></button></div>
        <div className="student-record-list">
          {notices.map((notice) => <div className="student-record-row student-training-row" key={notice.id}>
            <div><b>{t(notice.name)}</b><small>{notice.date} · {t(notice.description)}</small></div>
          </div>)}
          {notices.length === 0 && <p className="student-empty-state">{t("No notices have been published yet.")}</p>}
        </div>
      </section>

      <section className="panel student-dashboard-panel">
        <div className="panel-heading"><div><h2>{t("Today's timetable")}</h2><p>{student?.batch ? t(student.batch) : t("Your batch schedule")}</p></div><button className="text-button" onClick={() => onNavigate("Timetable")}>{t("View all")} <ArrowRight size={14} /></button></div>
        <div className="student-record-list">
          {todaysSchedule.map((item) => <div className="student-record-row student-training-row" key={item.id}>
            <div><b>{item.startTime}–{item.endTime} · {t(item.name)}</b><small>{t(item.activityType)} · {item.location}{item.trainer ? ` · ${t(item.trainer)}` : ""}</small></div>
          </div>)}
          {todaysSchedule.length === 0 && <p className="student-empty-state">{t("No classes are scheduled for your batch today.")}</p>}
        </div>
      </section>

      <section className="panel student-dashboard-panel student-upcoming-panel">
        <div className="panel-heading"><div><h2>{t("Upcoming exams")}</h2><p>{t("Academy examination schedule")}</p></div><FileText size={17} className="student-panel-icon" /></div>
        <div className="student-record-list">
          {upcomingExams.map((exam) => <div className="student-record-row student-exam-row" key={exam.id}>
            <div><b>{t(exam.name)}</b><small>{t(exam.subject)} · {exam.date}</small></div><StatusPill locale={locale}>{exam.status}</StatusPill>
          </div>)}
          {upcomingExams.length === 0 && <p className="student-empty-state">{t("No upcoming exams scheduled.")}</p>}
        </div>
      </section>
    </div>
  </div>;
}
