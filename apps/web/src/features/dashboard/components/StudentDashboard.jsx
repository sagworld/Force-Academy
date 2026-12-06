import { ArrowRight, CalendarClock, ClipboardCheck, Dumbbell, FileText, GraduationCap, Trophy, Wallet } from "lucide-react";
import { translate } from "../../../shared/i18n/index.js";
import { formatFeeAmount, displayPaymentDate } from "../../../shared/utils/index.js";
import { StatusPill } from "../../../shared/components/ui/index.js";

export function StudentDashboard({ user, data, onNavigate, locale }) {
  const t = (value) => translate(locale, value);
  const attendance = data.attendance;
  const feeSummary = data.fees;
  const latestResult = data.latestPublishedResult;
  const timetable = data.nextTimetableEntries || [];
  const upcomingExams = data.upcomingExams || [];
  const attendanceRate = attendance.rate == null ? "—" : `${attendance.rate}%`;
  const resultValue = latestResult ? `${latestResult.score}/${latestResult.total}` : "—";

  return <div className="dashboard-layout student-dashboard">
    <div className="welcome-strip student-welcome">
      <div className="welcome-copy">
        <div className="eyebrow"><GraduationCap size={14} />{t("Your progress")}</div>
        <h1>{t("Welcome back,")} {user.name}</h1>
      </div>
      <button className="button button-dark" onClick={() => onNavigate("Ground Management")}><Dumbbell size={15} />{t("Go to training")}</button>
    </div>

    <div className="metric-grid">
      <div className="metric-card"><div className="metric-top"><span>{t("Attendance rate")}</span><span className="metric-icon metric-green"><ClipboardCheck size={16} /></span></div><div className="metric-value">{attendanceRate}</div><div className="metric-foot">{attendance.markedRows} {t(attendance.markedRows === 1 ? "day marked" : "days marked")}</div></div>
      <div className="metric-card"><div className="metric-top"><span>{t("Training sessions")}</span><span className="metric-icon metric-blue"><Dumbbell size={16} /></span></div><div className="metric-value">{data.trainingSessions}</div><div className="metric-foot">{t("Recorded for you")}</div></div>
      <div className="metric-card"><div className="metric-top"><span>{t("Fee status")}</span><span className="metric-icon metric-amber"><Wallet size={16} /></span></div><div className="metric-value student-metric-text">{t(feeSummary.feeStatus)}</div><div className="metric-foot">{feeSummary.balancePaise == null ? t("No fee plan") : `${formatFeeAmount(feeSummary.balancePaise / 100)} ${t("balance due")}`}</div></div>
      <div className="metric-card"><div className="metric-top"><span>{t("Latest result")}</span><span className="metric-icon metric-violet"><Trophy size={16} /></span></div><div className="metric-value student-metric-text">{resultValue}</div><div className="metric-foot">{latestResult ? t(latestResult.examTitle) : t("No exam results yet.")}</div></div>
    </div>

    <div className="student-dashboard-grid">
      <section className="panel student-dashboard-panel">
        <div className="panel-heading"><div><h2>{t("Next timetable entries")}</h2><p>{t("Your training schedule")}</p></div><button className="text-button" onClick={() => onNavigate("Timetable")}>{t("View all")} <ArrowRight size={14} /></button></div>
        <div className="student-record-list">
          {timetable.map((item) => <div className="student-record-row student-training-row" key={item.id}>
            <div><b>{t(item.dayOfWeek)} · {item.startTime}–{item.endTime} · {t(item.title)}</b><small>{t(item.activityType)} · {item.location}</small></div>
            <CalendarClock size={15} className="student-panel-icon" />
          </div>)}
          {timetable.length === 0 && <p className="student-empty-state">{t("No classes are scheduled for your batch.")}</p>}
        </div>
      </section>
      <section className="panel student-dashboard-panel student-upcoming-panel">
        <div className="panel-heading"><div><h2>{t("Upcoming exams")}</h2><p>{t("Academy examination schedule")}</p></div><FileText size={17} className="student-panel-icon" /></div>
        <div className="student-record-list">
          {upcomingExams.map((exam) => <div className="student-record-row student-exam-row" key={exam.id}>
            <div><b>{t(exam.title)}</b><small>{t(exam.subject)} · {displayPaymentDate(exam.scheduledAt)}</small></div>
            <StatusPill locale={locale}>{t("Scheduled")}</StatusPill>
          </div>)}
          {upcomingExams.length === 0 && <p className="student-empty-state">{t("No upcoming exams scheduled.")}</p>}
        </div>
      </section>
    </div>
    {latestResult && <section className="panel student-dashboard-panel">
      <div className="panel-heading"><div><h2>{t("Latest published result")}</h2><p>{t(latestResult.examTitle)} · {displayPaymentDate(latestResult.publishedAt)}</p></div></div>
      <div className="student-record-list">
        <div className="student-record-row"><b>{t(latestResult.subject)}</b><div className="student-payment-value"><b>{resultValue}</b><StatusPill locale={locale}>{latestResult.label}</StatusPill></div></div>
      </div>
    </section>}
  </div>;
}
