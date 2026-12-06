import { ArrowRight, ArrowUpRight, ClipboardCheck, Clock3, Plus, Sparkles, Target, Users, Wallet } from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { translate } from "../../../shared/i18n/index.js";
import { formatFeeAmount } from "../../../shared/utils/fees.js";
import { MetricCard } from "../../../shared/components/ui/index.js";

export function Dashboard({ data, onNavigate, locale }) {
  const t = (value) => translate(locale, value);
  const dashboard = data;
  const attendanceTrend = dashboard.attendanceTrend || [];
  const attendance = dashboard.todayAttendance;
  const metricIcons = {
    students: Users,
    trainers: Users,
    batches: ClipboardCheck,
    fees: Wallet,
    outstanding: Wallet,
    admissions: Users,
    exams: Target,
  };
  const metrics = [
    { key: "students", title: "Active students", value: dashboard.activeStudents },
    { key: "trainers", title: "Active trainers", value: dashboard.activeTrainers },
    { key: "batches", title: "In-progress batches", value: dashboard.inProgressBatches },
    { key: "fees", title: "Fees collected this month", value: formatFeeAmount(dashboard.feesCollectedThisMonthPaise / 100) },
    { key: "outstanding", title: "Outstanding balance", value: formatFeeAmount(dashboard.totalOutstandingPaise / 100) },
    { key: "admissions", title: "New admissions", value: dashboard.newAdmissions },
    { key: "exams", title: "Upcoming exams", value: dashboard.upcomingExams.length },
  ];
  const upcomingExams = dashboard.upcomingExams || [];
  const localeCode = locale === "mr" ? "mr-IN" : locale === "hi" ? "hi-IN" : "en-IN";
  const todayLabel = new Intl.DateTimeFormat(localeCode, {
    weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata",
  }).format(new Date());
  const formatExamSchedule = (value, durationMinutes) => {
    const dateTime = new Date(value);
    const date = new Intl.DateTimeFormat(localeCode, {
      weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata",
    }).format(dateTime);
    const time = new Intl.DateTimeFormat(localeCode, {
      hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata",
    }).format(dateTime);
    return `${date} · ${time} · ${durationMinutes} min`;
  };

  return <div className="dashboard-layout">
    <div className="welcome-strip">
      <div className="welcome-copy">
        <div className="eyebrow"><Sparkles size={13} /> {todayLabel}</div>
        <h1>{t("Academy overview")}</h1>
      </div>
      <button className="button button-dark" onClick={() => onNavigate("Admissions")}><Plus size={16} />{t("New admission")}</button>
    </div>
    <div className="metric-grid">
      {metrics.map((metric, index) => <MetricCard
        key={metric.key}
        title={t(metric.title)}
        value={metric.value}
        change=""
        caption=""
        icon={metricIcons[metric.key]}
        tint={["green", "blue", "violet", "amber"][index % 4]}
      />)}
    </div>
    <div className="dashboard-main-grid">
      <section className="panel chart-panel">
        <div className="panel-heading">
          <div><h2>{t("Attendance overview")}</h2><p>{t("Daily attendance rate")}</p></div>
        </div>
        <div className="chart-legend"><span><i className="legend-dot green" />{t("Attendance")}</span></div>
        <div className="chart-wrap">
          {attendanceTrend.every((item) => item.markedRows === 0)
            ? <p className="student-empty-state">{t("No attendance data available.")}</p>
            : <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={attendanceTrend} margin={{ top: 10, right: 4, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="attendanceFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#2f7858" stopOpacity={0.19} /><stop offset="95%" stopColor="#2f7858" stopOpacity={0} /></linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="#edf0ee" strokeDasharray="3 5" />
                <XAxis dataKey="date" tickFormatter={(value) => new Date(`${value}T12:00:00`).toLocaleDateString(localeCode, { weekday: "short" })} axisLine={false} tickLine={false} tick={{ fill: "#919b96", fontSize: 11 }} dy={10} />
                <YAxis axisLine={false} tickLine={false} tick={{ fill: "#919b96", fontSize: 11 }} tickFormatter={(value) => `${value}%`} domain={[0, 100]} />
                <Tooltip contentStyle={{ border: "1px solid #e8ede9", borderRadius: 12, fontSize: 12, boxShadow: "0 8px 24px #17261d14" }} formatter={(value) => [value == null ? "—" : `${value}%`, t("Attendance")]} />
                <Area type="monotone" dataKey="rate" name={t("Attendance")} stroke="#327856" strokeWidth={2.5} fill="url(#attendanceFill)" activeDot={{ r: 5, fill: "#327856", stroke: "#fff", strokeWidth: 3 }} />
              </AreaChart>
            </ResponsiveContainer>}
        </div>
        <div className="chart-footer"><span><i className="tiny-indicator" /> {t("Daily attendance rate")}</span><button className="text-button" onClick={() => onNavigate("Class Attendance")}>{t("View attendance")} <ArrowRight size={14} /></button></div>
      </section>
      <section className="panel activity-panel">
        <div className="panel-heading"><div><h2>{t("Today's attendance")}</h2><p>{t("Present and late over marked records")}</p></div></div>
        <div className="attendance-score">
          <span>{attendance.rate == null ? "—" : `${attendance.rate}%`}</span>
          <small>{t("of")} {attendance.markedRows} {t("marked records")}</small>
          {attendance.rate != null && <span className="score-trend"><ArrowUpRight size={14} /> {attendance.presentLate}</span>}
        </div>
        <div className="progress-track"><span style={{ width: `${attendance.rate ?? 0}%` }} /></div>
        <div className="attendance-breakdown">
          <span><i className="legend-dot green" /> {t("Present / late")} <b>{attendance.presentLate}</b></span>
          <span><i className="legend-dot pale" /> {t("Absent")} <b>{attendance.absentRows}</b></span>
        </div>
      </section>
    </div>
    <div className="dashboard-bottom-grid">
      <section className="panel table-panel">
        <div className="panel-heading"><div><h2>{t("New admissions")}</h2><p>{t("Applications awaiting review")}</p></div><button className="text-button" onClick={() => onNavigate("Admissions")}>{t("All applications")} <ArrowRight size={14} /></button></div>
        <div className="mini-admissions">
          <div className="mini-admission-row"><div className="checkin-name"><b>{dashboard.newAdmissions}</b><small>{t("New applications")}</small></div></div>
        </div>
      </section>
      <section className="panel exam-panel">
        <div className="panel-heading"><div><h2>{t("Coming up")}</h2><p>{t("Academy examination schedule")}</p></div></div>
        {upcomingExams.length
          ? upcomingExams.slice(0, 3).map((exam) => <div className="event-card" key={exam.id}>
            <div className="event-date"><span>{new Intl.DateTimeFormat(localeCode, { month: "short", timeZone: "Asia/Kolkata" }).format(new Date(exam.scheduledAt))}</span><b>{new Intl.DateTimeFormat(localeCode, { day: "2-digit", timeZone: "Asia/Kolkata" }).format(new Date(exam.scheduledAt))}</b></div>
            <div className="event-content"><b>{exam.title}</b><span><Clock3 size={13} /> {formatExamSchedule(exam.scheduledAt, exam.durationMinutes)}</span><span>{exam.subject}</span></div>
            <button aria-label={`${t("View examinations")}: ${exam.title}`} onClick={() => onNavigate("Examinations")}><ArrowRight size={16} /></button>
          </div>)
          : <p className="student-empty-state">{t("No upcoming exams scheduled.")}</p>}
        <div className="exam-foot"><button className="text-button" onClick={() => onNavigate("Examinations")}>{t("Manage exams")}</button></div>
      </section>
    </div>
  </div>;
}
