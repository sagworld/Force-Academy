import { ArrowRight, ArrowUpRight, ClipboardCheck, Plus, Sparkles, Users } from "lucide-react";
import { translate } from "../../../shared/i18n/index.js";
import { MetricCard } from "../../../shared/components/ui/index.js";
import SelectionCard from "../../selections/components/SelectionCard.jsx";

export function Dashboard({ data, onNavigate, locale }) {
  const t = (value) => translate(locale, value);
  const dashboard = data;
  const attendance = dashboard.todayAttendance;
  const selectedStudents = dashboard.selectedStudents || [];
  const metricIcons = {
    students: Users,
    trainers: Users,
    batches: ClipboardCheck,
  };
  const metrics = [
    { key: "students", title: "Active students", value: dashboard.activeStudents },
    { key: "trainers", title: "Active trainers", value: dashboard.activeTrainers },
    { key: "batches", title: "In-progress batches", value: dashboard.inProgressBatches },
  ];
  const localeCode = locale === "mr" ? "mr-IN" : locale === "hi" ? "hi-IN" : "en-IN";
  const todayLabel = new Intl.DateTimeFormat(localeCode, {
    weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata",
  }).format(new Date());
  return <div className="dashboard-layout">
    <div className="welcome-strip">
      <div className="welcome-copy">
        <div className="eyebrow"><Sparkles size={13} /> {todayLabel}</div>
        <h1>{t("Academy overview")}</h1>
      </div>
      <button className="button button-dark" onClick={() => onNavigate("Admissions")}><Plus size={16} />{t("New admission")}</button>
    </div>
    <div className="metric-grid dashboard-overview-metrics">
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
      <section className="panel selected-students-panel">
        <div className="panel-heading">
          <div><h2>{t("Selected students")}</h2><p>{t("Students selected for a post")}</p></div>
          <button className="text-button" onClick={() => onNavigate("Selection")}>
            {t("Manage selection")} <ArrowRight size={14} />
          </button>
        </div>
        {selectedStudents.length > 0
          ? <div className="selection-card-grid selection-dashboard-grid">
            {selectedStudents.map((selection) => <SelectionCard key={selection.id} selection={selection} />)}
          </div>
          : <p className="selection-empty">{t("No selected students yet.")}</p>}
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
  </div>;
}
