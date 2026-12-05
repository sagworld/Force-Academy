
import { ArrowRight, CalendarClock, ClipboardCheck, GraduationCap, Users } from "lucide-react";


import { translate } from "../../../shared/i18n/index.js";
import { displayPaymentDate } from "../../../shared/utils/index.js";

import { MetricCard, StatusPill } from "../../../shared/components/ui/index.js";


export function TeacherDashboard({ user, data, onNavigate, locale }) {
  const t = (value) => translate(locale, value);
  const batches = (data.batches || []).filter((batch) => batch.trainer === user.name);
  const batchNames = new Set(batches.map((batch) => batch.name));
  const students = (data.students || []).filter((student) => batchNames.has(student.batch));
  const todayName = new Date().toLocaleDateString("en-US", { weekday: "long" });
  const todaySchedule = (data.timetable || [])
    .filter((item) => batchNames.has(item.batch) && item.day === todayName && item.status !== "Cancelled")
    .sort((left, right) => left.startTime.localeCompare(right.startTime));
  const recentAbsences = (data.attendance || [])
    .filter((record) => batchNames.has(record.batch) && record.status?.toLowerCase() === "absent")
    .slice(0, 4);

  return <div className="dashboard-layout">
    <div className="welcome-strip">
      <div className="welcome-copy">
        <div className="eyebrow"><GraduationCap size={14} />{t("TEACHER PORTAL")}</div>
        <h1>{t("Welcome back,")} {user.name}</h1>
        <p>{t("Manage your assigned batches, classes and student progress.")}</p>
      </div>
      <button className="button button-dark" onClick={() => onNavigate("Class Attendance")}><ClipboardCheck size={15} />{t("Take attendance")}</button>
    </div>
    <div className="metric-grid">
      <MetricCard title={t("My assigned batches")} value={batches.length} change={t("Assigned")} caption={t("Batches")} icon={Users} tint="green" />
      <MetricCard title={t("My students")} value={students.length} change={t("Assigned")} caption={t("Students")} icon={GraduationCap} tint="blue" />
      <MetricCard title={t("Today's classes")} value={todaySchedule.length} change={t(todayName)} caption={t("Timetable")} icon={CalendarClock} tint="violet" />
      <MetricCard title={t("Absences to review")} value={recentAbsences.length} change={t("Attendance")} caption={t("Recent records")} icon={ClipboardCheck} tint="amber" />
    </div>
    <div className="student-dashboard-grid">
      <section className="panel student-dashboard-panel">
        <div className="panel-heading"><div><h2>{t("Today's timetable")}</h2><p>{t(todayName)} · {t("Your assigned batches")}</p></div><button className="text-button" onClick={() => onNavigate("Timetable")}>{t("View all")} <ArrowRight size={14} /></button></div>
        <div className="student-record-list">
          {todaySchedule.map((item) => <div className="student-record-row student-training-row" key={item.id}>
            <div><b>{item.startTime}–{item.endTime} · {t(item.name)}</b><small>{t(item.batch)} · {t(item.activityType)} · {item.location}</small></div>
          </div>)}
          {todaySchedule.length === 0 && <p className="student-empty-state">{t("No classes are scheduled for your batches today.")}</p>}
        </div>
      </section>
      <section className="panel student-dashboard-panel">
        <div className="panel-heading"><div><h2>{t("Recent absences")}</h2><p>{t("Attendance records for your assigned batches")}</p></div><button className="text-button" onClick={() => onNavigate("Class Attendance")}>{t("Review attendance")} <ArrowRight size={14} /></button></div>
        <div className="student-record-list">
          {recentAbsences.map((record) => {
            const student = students.find((item) => record.studentId
              ? item.id === record.studentId
              : item.name === record.name);
            const batchLabel = batches.some((batch) => batch.name === record.batch)
              ? t(record.batch)
              : t("Deleted batch");
            return <div className="student-record-row" key={record.id}><div><b>{student?.name || t("Deleted student")}</b><small>{batchLabel} · {displayPaymentDate(record.date)}</small></div><StatusPill locale={locale}>{record.status}</StatusPill></div>;
          })}
          {recentAbsences.length === 0 && <p className="student-empty-state">{t("No recent absences.")}</p>}
        </div>
      </section>
    </div>
  </div>;
}
