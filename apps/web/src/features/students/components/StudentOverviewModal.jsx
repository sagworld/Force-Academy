import { useEffect, useState } from "react";
import { CalendarDays, TrendingUp, X } from "lucide-react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { translate } from "../../../shared/i18n/index.js";

import { Avatar, StatusPill } from "../../../shared/components/ui/index.js";
import { getGroundLogs } from "../../ground-management/index.js";
import { listResults } from "../../results/services/resultService.js";
import { getStudentById } from "../services/studentService.js";
import { formatFeeAmount } from "../../../shared/utils/fees.js";
import { istDateKey } from "../../../../../../shared/dates.js";

function getCurrentWeekRange() {
  const today = istDateKey(new Date());
  const monday = new Date(`${today}T00:00:00.000Z`);
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  const sunday = new Date(monday);
  sunday.setUTCDate(sunday.getUTCDate() + 6);
  return {
    from: monday.toISOString().slice(0, 10),
    to: sunday.toISOString().slice(0, 10),
  };
}

async function getAllStudentResults(studentId) {
  const pageSize = 100;
  const firstPage = await listResults({ studentId, page: 1, pageSize });
  const results = [...firstPage.data];
  for (let page = 2; results.length < firstPage.total; page += 1) {
    const nextPage = await listResults({ studentId, page, pageSize });
    results.push(...nextPage.data);
    if (!nextPage.data.length) break;
  }
  return results;
}

function formatRunSeconds(seconds) {
  const value = Number(seconds);
  if (!Number.isFinite(value) || value <= 0) return "—";
  if (value < 60) return `${value.toFixed(value % 1 ? 1 : 0)} s`;
  const minutes = Math.floor(value / 60);
  const remainder = (value % 60).toFixed(value % 1 ? 1 : 0).padStart(2, "0");
  return `${minutes}m ${remainder}s`;
}

function formatRunDistance(distanceMeters, t) {
  if (!(distanceMeters > 0)) return "";
  if (distanceMeters === 5000) return t("5 km");
  if (distanceMeters === 10000) return t("Long run");
  if (distanceMeters === 100 || distanceMeters === 1600) return t(`${distanceMeters} m`);
  return `${distanceMeters} m`;
}

function getGroundActivityItems(entry, t) {
  const activities = [];
  (entry.runs || []).forEach((run, index) => {
    const timeSeconds = Number(run.timeSeconds);
    if (!(timeSeconds > 0)) return;
    const distanceMeters = Number(run.distanceMeters);
    const distance = formatRunDistance(distanceMeters, t);
    activities.push({
      id: `run-${run.id || index}`,
      label: t("Running"),
      value: [distance, formatRunSeconds(timeSeconds)].filter(Boolean).join(" · "),
    });
  });
  (entry.shotPutThrows || []).forEach((attempt, index) => {
    const distanceMeters = Number(attempt.distanceMeters);
    if (!(distanceMeters > 0)) return;
    activities.push({
      id: `shot-put-${attempt.id || index}`,
      label: t("Shot put"),
      value: `${attempt.distanceMeters} m`,
    });
  });
  (entry.otherActivities || []).forEach((activity, index) => {
    if (!activity.name && !activity.details) return;
    activities.push({
      id: `other-${activity.id || index}`,
      label: activity.name || t("Other activities"),
      value: activity.details || "",
    });
  });
  return activities;
}

function getGroundPerformanceGroups(entries, t) {
  const groups = new Map();
  const addSample = (id, label, unit, lowerIsBetter, date, value) => {
    if (!Number.isFinite(value) || value <= 0) return;
    if (!groups.has(id)) groups.set(id, { id, label, unit, lowerIsBetter, samples: [] });
    groups.get(id).samples.push({ date, value });
  };

  entries.forEach((entry) => {
    (entry.runs || []).forEach((run) => {
      const timeSeconds = Number(run.timeSeconds);
      if (!(timeSeconds > 0)) return;
      const distanceMeters = Number(run.distanceMeters);
      const distanceLabel = formatRunDistance(distanceMeters, t);
      addSample(
        `run-${distanceMeters > 0 ? distanceMeters : "unknown"}`,
        [t("Running"), distanceLabel].filter(Boolean).join(" · "),
        "s",
        true,
        entry.date,
        timeSeconds,
      );
    });
    (entry.shotPutThrows || []).forEach((attempt) => {
      const distanceMeters = Number(attempt.distanceMeters);
      if (!(distanceMeters > 0)) return;
      addSample("shot-put", t("Shot put"), "m", false, entry.date, distanceMeters);
    });
  });

  return [...groups.values()].map((group) => {
    const dailyMetrics = new Map();
    group.samples.forEach(({ date, value }) => {
      const current = dailyMetrics.get(date);
      if (!current) {
        dailyMetrics.set(date, { best: value, worst: value });
        return;
      }
      dailyMetrics.set(date, {
        best: group.lowerIsBetter ? Math.min(current.best, value) : Math.max(current.best, value),
        worst: group.lowerIsBetter ? Math.max(current.worst, value) : Math.min(current.worst, value),
      });
    });
    return {
      ...group,
      dailyMetrics: Object.fromEntries(dailyMetrics.entries()),
      points: [...dailyMetrics.entries()]
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([date, metrics]) => ({ date, best: metrics.best, worst: metrics.worst })),
    };
  }).sort((left, right) => {
    const distanceOrder = (group) => {
      if (group.id === "shot-put") return Infinity;
      const distance = Number(group.id.slice("run-".length));
      return Number.isFinite(distance) ? distance : Number.MAX_SAFE_INTEGER;
    };
    return distanceOrder(left) - distanceOrder(right);
  });
}

function formatPerformanceValue(value, unit) {
  return unit === "s"
    ? formatRunSeconds(value)
    : `${Number(value).toFixed(Number.isInteger(Number(value)) ? 0 : 1)} m`;
}

function getPerformanceDomain(points) {
  const { minimum, maximum } = points.reduce((range, point) => ({
    minimum: Math.min(range.minimum, point.best, point.worst),
    maximum: Math.max(range.maximum, point.best, point.worst),
  }), { minimum: Infinity, maximum: -Infinity });
  if (!Number.isFinite(minimum) || !Number.isFinite(maximum)) return ["auto", "auto"];
  const padding = (maximum - minimum) * 0.1 || maximum * 0.1 || 1;
  return [Math.max(0, minimum - padding), maximum + padding];
}

export function StudentOverviewModal({ student, initialTab = "basic", user, onClose, locale }) {
  const t = (value) => translate(locale, value);
  const overviewTabs = initialTab === "basic"
    ? [["basic", "Basic info"]]
    : [["academic", "Academic info"], ["ground", "Ground activities"]];
  const [activeTab, setActiveTab] = useState(initialTab);
  const [fullStudent, setFullStudent] = useState(student);
  const [groundRecords, setGroundRecords] = useState([]);
  const [examResults, setExamResults] = useState([]);
  const [loading, setLoading] = useState(true);
  const [groundLoading, setGroundLoading] = useState(true);
  const [showGroundProgress, setShowGroundProgress] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [academicDateRange, setAcademicDateRange] = useState(getCurrentWeekRange);
  const isAcademicDateRangeValid = Boolean(
    academicDateRange.from
      && academicDateRange.to
      && academicDateRange.from <= academicDateRange.to,
  );

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab, student.id]);

  useEffect(() => {
    let active = true;
    setFullStudent(student);
    setExamResults([]);
    setLoadError("");
    setLoading(true);
    Promise.all([
      getStudentById(student.id, { user }).catch(() => null),
      getAllStudentResults(student.id).catch(() => []),
    ]).then(([studentDetails, results]) => {
      if (!active) return;
      if (studentDetails) setFullStudent((current) => ({ ...current, ...studentDetails }));
      setExamResults(results);
    }).catch((error) => {
      console.error("Could not load student overview details.", error);
      if (active) setLoadError(t("Could not load student details."));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [student, user, locale]);

  useEffect(() => {
    let active = true;
    setGroundRecords([]);
    setLoadError("");
    setGroundLoading(true);
    getGroundLogs(user, {
      studentId: student.id,
      sort: "date:desc",
    }).then((groundLogs) => {
      if (active) setGroundRecords(groundLogs);
    }).catch((error) => {
      console.error("Could not load student ground activity.", error);
      if (active) setLoadError(t("Could not load student details."));
    }).finally(() => {
      if (active) setGroundLoading(false);
    });
    return () => { active = false; };
  }, [student.id, user, locale]);

  const detail = fullStudent || student;
  const latestGround = groundRecords[0];
  const latestAssessment = latestGround?.analysis?.label || "No submission";
  const groundPerformanceGroups = getGroundPerformanceGroups(groundRecords, t);
  const groundRangeDates = [...new Set(groundRecords.map((entry) => entry.date).filter(Boolean))].sort();
  const rangedExamResults = examResults.filter((result) => {
    const timestamp = Date.parse(result.createdAt || "");
    if (!Number.isFinite(timestamp)) return false;
    const resultDate = istDateKey(new Date(timestamp));
    return isAcademicDateRangeValid
      && resultDate >= academicDateRange.from
      && resultDate <= academicDateRange.to;
  }).sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt));
  const groundActivityCount = groundRecords.reduce(
    (total, entry) => total + getGroundActivityItems(entry, t).length,
    0,
  );
  const courseName = detail.courseName || (detail.courseId ? t("Deleted course") : "—");
  const batchName = detail.batchName || (detail.batchId ? t("Deleted batch") : "—");
  const averageExamPercent = rangedExamResults.length
    ? `${Math.round(rangedExamResults.reduce((sum, item) => sum + Number(item.percentage || 0), 0) / rangedExamResults.length)}%`
    : "—";
  const bestExamRank = rangedExamResults.reduce((best, item) => {
    const rank = Number(item.rank);
    if (!Number.isFinite(rank) || rank <= 0) return best;
    return best === null || rank < best ? rank : best;
  }, null);

  const basicDetails = [
    ["PRN Number", detail.prn],
    ["Student ID", detail.id],
    ...(detail.admissionCode ? [["Application ID", detail.admissionCode]] : []),
    ["Course", courseName],
    ["Batch", batchName],
    ["Joined on", detail.joinedOn],
    ...(detail.appliedOn ? [["Application date", detail.appliedOn]] : []),
    ["Phone number", detail.phone],
    ["Parents number", detail.parentPhone],
    ["Email", detail.email],
    ["Father's name", detail.fatherName],
    ["Mother's name", detail.motherName],
    ["Date of birth", detail.dateOfBirth || detail.dob],
    ["Birth place", detail.birthPlace],
    ["Gender", detail.gender ? t(detail.gender) : "—"],
    ["Marital status", detail.maritalStatus ? t(detail.maritalStatus) : "—"],
    ...(detail.maritalStatus === "Married" || detail.spouseName
      ? [["Spouse name", detail.spouseName]]
      : []),
    ["Address", detail.address],
    ...(detail.aadhaarNumber ? [["Aadhaar number", detail.aadhaarNumber]] : []),
    ["Caste category", detail.casteCategory ? t(detail.casteCategory) : "—"],
    ["Caste", detail.caste],
    ["Education", detail.education],
    ...(detail.courseFeePaise != null
      ? [["Course fee", formatFeeAmount(detail.courseFeePaise / 100)]]
      : []),
  ];

  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <div className="student-overview-modal" role="dialog" aria-modal="true" aria-labelledby="student-overview-heading">
      <div className="modal-heading">
        <div className="student-overview-title">
          <Avatar {...detail} size="large" />
          <div>
            <span className="modal-kicker">{t("STUDENT OVERVIEW")}</span>
            <h2 id="student-overview-heading">{detail.name}</h2>
            <p>{detail.prn ? `${detail.prn} · ` : ""}{detail.id}</p>
          </div>
        </div>
        <button type="button" className="icon-button" onClick={onClose} aria-label={t("Close dialog")}><X size={19} /></button>
      </div>
      <div className="student-overview-tabs" role="tablist" aria-label={t("Student overview sections")}>
        {overviewTabs.map(([tabKey, label]) => (
          <button
            key={tabKey}
            type="button"
            role="tab"
            aria-selected={activeTab === tabKey}
            className={activeTab === tabKey ? "active" : ""}
            onClick={() => setActiveTab(tabKey)}
          >
            {t(label)}
          </button>
        ))}
      </div>
      <div className="student-overview-body">
        {loadError && <p className="form-error" role="alert">{loadError}</p>}
        {loading && <p className="student-overview-empty" role="status">{t("Loading...")}</p>}

        {activeTab === "basic" && <>
          <div className="student-overview-section">
            <h3>{t("Basic information")}</h3>
            <div className="student-detail-grid">{basicDetails.map(([label, value]) => <div key={label}><span>{t(label)}</span><b>{value || "—"}</b></div>)}</div>
          </div>
        </>}

        {activeTab === "academic" && <>
          <div className="student-overview-section">
            <div className="student-overview-section-heading">
              <h3>{t("Tests & examinations")}</h3>
              <div className="student-overview-date-range">
                <label className="student-overview-date-field">
                  <CalendarDays size={14} aria-hidden="true" />
                  <span>{t("From")}</span>
                  <input
                    type="date"
                    aria-label={t("From date")}
                    value={academicDateRange.from}
                    max={academicDateRange.to || undefined}
                    required
                    onChange={(event) => setAcademicDateRange((current) => ({
                      ...current,
                      from: event.target.value,
                    }))}
                  />
                </label>
                <label className="student-overview-date-field">
                  <CalendarDays size={14} aria-hidden="true" />
                  <span>{t("To")}</span>
                  <input
                    type="date"
                    aria-label={t("To date")}
                    value={academicDateRange.to}
                    min={academicDateRange.from || undefined}
                    required
                    onChange={(event) => setAcademicDateRange((current) => ({
                      ...current,
                      to: event.target.value,
                    }))}
                  />
                </label>
              </div>
            </div>
            {!isAcademicDateRangeValid && <p className="student-overview-empty">{t("Choose a valid date range.")}</p>}
            <div className="student-overview-grid">
              <div><span>{t("Tests in selected date range")}</span><b>{rangedExamResults.length}</b></div>
              <div><span>{t("Average score")}</span><b>{averageExamPercent}</b></div>
              <div><span>{t("Best rank")}</span><b>{bestExamRank != null ? `#${bestExamRank}` : "—"}</b></div>
            </div>
            {isAcademicDateRangeValid && (rangedExamResults.length
              ? <div className="student-overview-list student-overview-spaced">
                {rangedExamResults.map((result) => (
                  <div key={result.id}>
                    <div>
                      <b>{result.examTitle}</b>
                      <small className="student-overview-subtext">
                        {result.subject} · {istDateKey(new Date(result.createdAt))} · {result.publishedAt ? t("Published") : t("Draft")}
                      </small>
                    </div>
                    <div className="student-overview-row-end">
                      <b>{result.score} / {result.total} ({result.percentage}%)</b>
                      <span className="student-overview-rank">
                        <span>{t("Rank")}</span>
                        <b>{Number(result.rank) > 0 ? `#${result.rank}` : "—"}</b>
                      </span>
                      {result.label && <StatusPill locale={locale}>{result.label}</StatusPill>}
                    </div>
                  </div>
                ))}
              </div>
              : <p className="student-overview-empty student-overview-spaced">{t("No test results in selected date range.")}</p>)}
          </div>
        </>}

        {activeTab === "ground" && <>
          <div className="student-overview-section">
            <div className="student-overview-ground-heading">
              <h3>{t("Ground activities")}</h3>
              <button
                type="button"
                className="student-overview-graph-toggle"
                aria-expanded={showGroundProgress}
                onClick={() => setShowGroundProgress((visible) => !visible)}
              >
                <TrendingUp size={15} aria-hidden="true" />
                {t(showGroundProgress ? "Hide graph" : "Show graph")}
              </button>
            </div>
            <div className="student-overview-grid">
              <div><span>{t("Activities")}</span><b>{groundActivityCount}</b></div>
              <div><span>{t("Ground sessions")}</span><b>{groundRecords.length}</b></div>
              <div><span>{t("Latest assessment")}</span><b>{t(latestAssessment)}</b></div>
            </div>
            {groundPerformanceGroups.length > 0 && <div className="student-overview-performance-table-wrap student-overview-spaced">
              <table className="student-overview-performance-table">
                <thead>
                  <tr>
                    <th scope="col">{t("Training date")}</th>
                    {groundPerformanceGroups.map((group) => <th scope="col" key={group.id}>{group.label}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {groundRangeDates.map((date) => (
                    <tr key={date}>
                      <th scope="row">{date}</th>
                      {groundPerformanceGroups.map((group) => {
                        const metrics = group.dailyMetrics[date];
                        return <td key={group.id}>
                          {metrics
                            ? <div className="student-overview-performance-day">
                              <div className="is-best"><span>{t("Best")}</span><b>{formatPerformanceValue(metrics.best, group.unit)}</b></div>
                              <div className="is-worst"><span>{t("Worst")}</span><b>{formatPerformanceValue(metrics.worst, group.unit)}</b></div>
                            </div>
                            : <span className="student-overview-performance-empty">—</span>}
                        </td>;
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>}
            {showGroundProgress && <div className="student-overview-progress-graphs student-overview-spaced" id="student-ground-progress">
              {groundLoading
                ? <p className="student-overview-empty" role="status">{t("Loading...")}</p>
                : groundPerformanceGroups.length > 0
                  ? groundPerformanceGroups.map((group) => (
                    <div className="student-overview-progress-card" key={group.id}>
                      <div className="student-overview-performance-title">
                        <b>{group.label}</b>
                        <small>{t(group.lowerIsBetter ? "Lower time is better" : "Higher distance is better")}</small>
                      </div>
                      <div className="student-overview-progress-chart" role="group" aria-label={`${t("Progress graph")}: ${group.label}`}>
                        <ResponsiveContainer width="100%" height={210}>
                          <LineChart data={group.points} margin={{ top: 8, right: 12, bottom: 0, left: 8 }}>
                            <CartesianGrid stroke="#e8eee9" strokeDasharray="3 3" />
                            <XAxis dataKey="date" tickFormatter={(date) => date.slice(5)} tick={{ fontSize: 10 }} />
                            <YAxis
                              width={58}
                              domain={getPerformanceDomain(group.points)}
                              tickFormatter={(value) => formatPerformanceValue(value, group.unit)}
                              tick={{ fontSize: 10 }}
                            />
                            <Tooltip
                              labelFormatter={(date) => date}
                              formatter={(value, name) => [formatPerformanceValue(Number(value), group.unit), name]}
                            />
                            <Legend iconType="circle" wrapperStyle={{ fontSize: 11 }} />
                            <Line
                              type="monotone"
                              dataKey="best"
                              name={t("Best")}
                              stroke="#1677ff"
                              strokeWidth={2}
                              dot={{ r: 3, fill: "#1677ff" }}
                              activeDot={{ r: 5 }}
                              isAnimationActive={false}
                            />
                            <Line
                              type="monotone"
                              dataKey="worst"
                              name={t("Worst")}
                              stroke="#dc2626"
                              strokeWidth={2}
                              dot={{ r: 3, fill: "#dc2626" }}
                              activeDot={{ r: 5 }}
                              isAnimationActive={false}
                            />
                          </LineChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  ))
                  : <p className="student-overview-empty">{t("No measurable activity data for a graph in this date range.")}</p>}
            </div>}
            {!groundLoading && groundRecords.length > 0 && <div className="student-overview-ground-history student-overview-spaced">
              <h3>{t("Ground session details")}</h3>
              <div className="student-overview-ground-session-list">
                {groundRecords.map((entry) => {
                  const activities = getGroundActivityItems(entry, t);
                  return <section className="student-overview-ground-session" key={entry.id}>
                    <div className="student-overview-ground-session-heading">
                      <div>
                        <b>{entry.date}</b>
                        <small>{entry.batchName || t("Unassigned batch")}</small>
                      </div>
                      {entry.analysis?.label && <StatusPill locale={locale}>{entry.analysis.label}</StatusPill>}
                    </div>
                    {activities.length
                      ? <div className="student-overview-ground-activities">
                        {activities.map((activity) => <div key={activity.id}>
                          <span>{activity.label}</span>
                          <b>{activity.value || "—"}</b>
                        </div>)}
                      </div>
                      : <p className="student-overview-empty">{t("No activity details were recorded.")}</p>}
                    {entry.notes && <div className="student-overview-ground-notes">
                      <span>{t("Notes")}</span>
                      <p>{entry.notes}</p>
                    </div>}
                  </section>;
                })}
              </div>
            </div>}
            {groundLoading
              ? <p className="student-overview-empty student-overview-spaced" role="status">{t("Loading...")}</p>
              : !groundRecords.length && (
                <p className="student-overview-empty student-overview-spaced">
                  {t("No ground activities recorded for this student.")}
                </p>
              )}
          </div>
        </>}
      </div>
    </div>
  </div>;
}
