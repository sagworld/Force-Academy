import { useState } from "react";
import { ArrowRight, ArrowUpRight, ChevronDown, ChevronRight, ClipboardCheck, Clock3, MoreHorizontal, Plus, Sparkles, Target, Users, Wallet } from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { translate } from "../../../shared/i18n/index.js";


import { Avatar, MetricCard, StatusPill } from "../../../shared/components/ui/index.js";


export function Dashboard({ data, onNavigate, locale }) {
  const t = (value) => translate(locale, value);
  const [range, setRange] = useState("This week");
  const {
    metrics, weeklyAverage, weeklyData, attendanceToday, upcomingExam, recentCheckins,
  } = data.adminDashboard;
  const metricIcons = { users: Users, attendance: ClipboardCheck, wallet: Wallet, target: Target };
  return (
    <div className="dashboard-layout">
      <div className="welcome-strip">
        <div className="welcome-copy">
          <div className="eyebrow"><Sparkles size={13} /> {t("THURSDAY, DECEMBER 3, 2026")}</div>
          <h1>{t("Good morning, Commander")} <span>✦</span></h1>
        </div>
        <button className="button button-dark" onClick={() => onNavigate("Admissions")}><Plus size={16} />{t("New admission")}</button>
      </div>
      <div className="metric-grid">
        {metrics.map((metric) => <MetricCard
          key={metric.title}
          title={t(metric.title)}
          value={metric.value}
          change={t(metric.change)}
          caption={t(metric.caption)}
          icon={metricIcons[metric.icon]}
          tint={metric.tint}
        />)}
      </div>
      <div className="dashboard-main-grid">
        <section className="panel chart-panel">
          <div className="panel-heading">
            <div><h2>{t("Attendance overview")}</h2><p>{t("Cadet attendance throughout the week")}</p></div>
            <button className="select-button" onClick={() => setRange(range === "This week" ? "Last week" : "This week")}>{t(range)}<ChevronDown size={14} /></button>
          </div>
          <div className="chart-legend"><span><i className="legend-dot green" />{t("Attendance")}</span><span><i className="legend-dot pale" />{t("Enrolments")}</span><span className="chart-average"><b>{weeklyAverage}</b><small>{t("weekly average")}</small></span></div>
          <div className="chart-wrap">
            {weeklyData.length === 0
              ? <p className="student-empty-state">{t("No attendance data available.")}</p>
              : <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={weeklyData} margin={{ top: 10, right: 4, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="attendanceFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#2f7858" stopOpacity={0.19} /><stop offset="95%" stopColor="#2f7858" stopOpacity={0} /></linearGradient>
                  <linearGradient id="enrolmentFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#b6d8c6" stopOpacity={0.4} /><stop offset="95%" stopColor="#b6d8c6" stopOpacity={0} /></linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="#edf0ee" strokeDasharray="3 5" />
                <XAxis dataKey="day" tickFormatter={(value) => t(value)} axisLine={false} tickLine={false} tick={{ fill: "#919b96", fontSize: 11 }} dy={10} />
                <YAxis axisLine={false} tickLine={false} tick={{ fill: "#919b96", fontSize: 11 }} tickFormatter={(value) => `${value}%`} domain={[0, 100]} />
                <Tooltip contentStyle={{ border: "1px solid #e8ede9", borderRadius: 12, fontSize: 12, boxShadow: "0 8px 24px #17261d14" }} />
                <Area type="monotone" dataKey="enrolments" name={t("Enrolments")} stroke="#a9ccb8" strokeWidth={2} fill="url(#enrolmentFill)" />
                <Area type="monotone" dataKey="attendance" name={t("Attendance")} stroke="#327856" strokeWidth={2.5} fill="url(#attendanceFill)" activeDot={{ r: 5, fill: "#327856", stroke: "#fff", strokeWidth: 3 }} />
              </AreaChart>
              </ResponsiveContainer>}
          </div>
          <div className="chart-footer"><span><i className="tiny-indicator" /> {t("Daily attendance rate")}</span><button className="text-button" onClick={() => onNavigate("Class Attendance")}>{t("View attendance")} <ArrowRight size={14} /></button></div>
        </section>
        <section className="panel activity-panel">
          <div className="panel-heading"><div><h2>{t("Today’s attendance")}</h2><p>{t("Morning batch check-in")}</p></div><button className="icon-button" aria-label={t("More attendance options")}><MoreHorizontal size={19} /></button></div>
          <div className="attendance-score"><span>{attendanceToday.rate}</span><small>{t("of")} {attendanceToday.total} {t("cadets")}</small><span className="score-trend"><ArrowUpRight size={14} /> {attendanceToday.trend}</span></div>
          <div className="progress-track"><span style={{ width: attendanceToday.rate }} /></div>
          <div className="attendance-breakdown"><span><i className="legend-dot green" /> {t("Present")} <b>{attendanceToday.present}</b></span><span><i className="legend-dot pale" /> {t("Absent")} <b>{attendanceToday.absent}</b></span></div>
          <div className="divider" />
          <div className="subheading-row"><span>{t("Recently checked in")}</span><button className="text-button" onClick={() => onNavigate("Class Attendance")}>{t("See all")}</button></div>
          <div className="checkin-list">
            {recentCheckins.map(({ student, batch, time }) => (
              <div className="checkin-row" key={student.id}><Avatar {...student} /><div className="checkin-name"><b>{student.name}</b><small>{t(batch)}</small></div><span className="checkin-time">{time} AM</span></div>
            ))}
            {recentCheckins.length === 0 && <p className="student-empty-state">{t("No recent check-ins.")}</p>}
          </div>
        </section>
      </div>
      <div className="dashboard-bottom-grid">
        <section className="panel table-panel">
          <div className="panel-heading"><div><h2>{t("Recent admissions")}</h2><p>{t("Applications that need your attention")}</p></div><button className="text-button" onClick={() => onNavigate("Admissions")}>{t("All applications")} <ArrowRight size={14} /></button></div>
          <div className="mini-admissions">
            {data.admissions.slice(0, 3).map((item) => <div className="mini-admission-row" key={item.id}><Avatar {...item} /><div className="checkin-name"><b>{item.name}</b><small>{item.id} · {item.course?.split(" · ")[1] || t("intake")}</small></div><StatusPill locale={locale}>{item.status}</StatusPill><button className="row-arrow" onClick={() => onNavigate("Admissions")} aria-label={`${t("View")} ${item.name}`}><ChevronRight size={16} /></button></div>)}
            {data.admissions.length === 0 && <p className="student-empty-state">{t("No admissions need review.")}</p>}
          </div>
        </section>
        <section className="panel exam-panel">
          <div className="panel-heading"><div><h2>{t("Coming up")}</h2><p>{t("Academy schedule")}</p></div><button className="icon-button" aria-label={t("More schedule options")}><MoreHorizontal size={19} /></button></div>
          <div className="event-card"><div className="event-date"><span>{t(upcomingExam.month)}</span><b>{upcomingExam.day}</b></div><div className="event-content"><b>{t(upcomingExam.name)}</b><span><Clock3 size={13} /> {t(upcomingExam.schedule)}</span><span><Users size={13} /> {t(upcomingExam.enrolled)}</span></div><button aria-label={t("View examinations")} onClick={() => onNavigate("Examinations")}><ArrowRight size={16} /></button></div>
          <div className="exam-foot"><span><i className="pulse-dot" /> {t("Registration open")}</span><button className="text-button" onClick={() => onNavigate("Examinations")}>{t("Manage exams")}</button></div>
        </section>
      </div>
    </div>
  );
}
