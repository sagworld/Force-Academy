import { useState } from "react";
import { Plus, X } from "lucide-react";


import { translate } from "../../../shared/i18n/index.js";
import { newGroundRowId } from "../../../shared/utils/index.js";
import {
  combineDistanceCentimeters,
  combineTimeSeconds,
  splitDistanceCentimeters,
  splitTimeSeconds,
} from "../utils/activityUnits.js";

export function GroundActivityTabs({ form, analysis, initialTab = "1600", updateActivityRow, removeActivityRow, addActivityRow, locale }) {
  const t = (value) => translate(locale, value);
  const [activeTab, setActiveTab] = useState(initialTab);
  const tabs = [
    ["1600", "1600 m"],
    ["100", "100 m"],
    ["shotPut", "Shot put"],
    ["5000", "5 km"],
    ["10000", "Long run"],
    ["other", "Other"],
  ];
  const isRunningTab = ["100", "5000", "10000", "1600"].includes(activeTab);
  const distance = Number(activeTab);
  const runs = isRunningTab
    ? form.runs.filter((run) => Number(run.distanceMeters) === distance)
    : [];
  const formatDuration = (value) => {
    if (!Number.isFinite(value) || value < 0) return "—";
    const parts = splitTimeSeconds(value);
    return `${parts.minutes} ${t("min")} ${parts.seconds.padStart(2, "0")} ${t("sec")}`;
  };
  const formatDistance = (value) => {
    if (!Number.isFinite(value) || value < 0) return "—";
    const parts = splitDistanceCentimeters(value);
    return `${parts.metres} m ${parts.centimetres} cm`;
  };
  const runAnalysis = analysis?.runs?.find((run) => run.distanceMeters === distance);
  const shotPutAnalysis = analysis?.shotPut;
  const recordedThrows = form.shotPutThrows
    .filter((attempt) => attempt.distanceMeters !== "" && Number(attempt.distanceMeters) > 0)
    .length;
  const addRun = () => addActivityRow("runs", {
    id: newGroundRowId("run"),
    distanceMeters: String(distance),
    timeSeconds: "",
  });
  const updateTimePart = (run, part, value) => {
    const parts = { ...splitTimeSeconds(run.timeSeconds), [part]: value };
    updateActivityRow("runs", run.id, "timeSeconds", combineTimeSeconds(parts.minutes, parts.seconds));
  };
  const updateDistancePart = (attempt, part, value) => {
    const parts = { ...splitDistanceCentimeters(attempt.distanceMeters), [part]: value };
    updateActivityRow("shotPutThrows", attempt.id, "distanceMeters", combineDistanceCentimeters(parts.metres, parts.centimetres));
  };

  return <section className="ground-activity-section ground-tabs-section">
    <div className="ground-activity-tabs" role="tablist" aria-label={t("Training activities")}>
      {tabs.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={activeTab === id} className={activeTab === id ? "active" : ""} onClick={() => setActiveTab(id)}>{t(label)}</button>)}
    </div>
    {isRunningTab && <>
      <div className="ground-tab-heading"><div><h3>{t(tabs.find(([id]) => id === activeTab)?.[1] || activeTab)}</h3><p>{t("Enter each attempt time in minutes and seconds.")}</p></div><button className="button button-outline" type="button" disabled={form.runs.length >= 20} onClick={addRun}><Plus size={14} />{t("Add attempt")}</button></div>
      <div className="ground-best-worst"><span>{t("Best")}: <b>{formatDuration(runAnalysis?.best ?? NaN)}</b></span><span>{t("Worst")}: <b>{formatDuration(runAnalysis?.worst ?? NaN)}</b></span></div>
      <div className="ground-repeater-labels ground-run-tab-labels"><span>{t("min")}</span><span>{t("sec")}</span><span /></div>
      <div className="ground-repeater-list">{runs.map((run) => {
        const parts = splitTimeSeconds(run.timeSeconds);
        return <div className="ground-repeater-row ground-run-tab-row" key={run.id}>
          <input aria-label={t("Minutes")} type="number" min="0" max="600" step="1" value={parts.minutes} onChange={(event) => updateTimePart(run, "minutes", event.target.value)} placeholder="0" />
          <input aria-label={t("Seconds")} type="number" min="0" max="59.99" step="0.01" value={parts.seconds} onChange={(event) => updateTimePart(run, "seconds", event.target.value)} placeholder="0" />
          <button className="ground-remove-button" type="button" onClick={() => removeActivityRow("runs", run.id)} aria-label={t("Remove activity")}><X size={15} /></button>
        </div>;
      })}</div>
    </>}
    {activeTab === "shotPut" && <>
      <div className="ground-tab-heading"><div><h3>{t("Shot put")}</h3><p>{t("Enter the distance for each throw in metres and centimetres.")} · {t("Throws recorded")}: {recordedThrows}</p></div><button className="button button-outline" type="button" disabled={form.shotPutThrows.length >= 20} onClick={() => addActivityRow("shotPutThrows", { id: newGroundRowId("throw"), distanceMeters: "" })}><Plus size={14} />{t("Add attempt")}</button></div>
      <div className="ground-best-worst"><span>{t("Best")}: <b>{formatDistance(shotPutAnalysis?.best ?? NaN)}</b></span><span>{t("Worst")}: <b>{formatDistance(shotPutAnalysis?.worst ?? NaN)}</b></span></div>
      <div className="ground-repeater-labels ground-throw-labels"><span>{t("Metres")}</span><span>{t("Centimetres")}</span><span /></div>
      <div className="ground-repeater-list">{form.shotPutThrows.map((attempt) => {
        const parts = splitDistanceCentimeters(attempt.distanceMeters);
        return <div className="ground-repeater-row ground-throw-row" key={attempt.id}>
          <input aria-label={t("Metres")} type="number" min="0" max="100" step="1" value={parts.metres} onChange={(event) => updateDistancePart(attempt, "metres", event.target.value)} placeholder="0" />
          <input aria-label={t("Centimetres")} type="number" min="0" max="99" step="1" value={parts.centimetres} onChange={(event) => updateDistancePart(attempt, "centimetres", event.target.value)} placeholder="0" />
          <button className="ground-remove-button" type="button" onClick={() => removeActivityRow("shotPutThrows", attempt.id)} aria-label={t("Remove activity")}><X size={15} /></button>
        </div>;
      })}</div>
    </>}
    {activeTab === "other" && <>
      <div className="ground-tab-heading"><div><h3>{t("Other activities")}</h3><p>{t("Add an activity to describe other training such as push-ups or drills.")}</p></div><button className="button button-outline" type="button" disabled={form.otherActivities.length >= 10} onClick={() => addActivityRow("otherActivities", { id: newGroundRowId("activity"), name: "", details: "" })}><Plus size={14} />{t("Add activity")}</button></div>
      {form.otherActivities.length > 0 && <div className="ground-repeater-labels ground-custom-labels"><span>{t("Activity name")}</span><span>{t("Result / details")}</span><span /></div>}
      <div className="ground-repeater-list">{form.otherActivities.map((activity) => <div className="ground-repeater-row ground-custom-row" key={activity.id}>
        <input aria-label={t("Activity name")} maxLength="80" value={activity.name} onChange={(event) => updateActivityRow("otherActivities", activity.id, "name", event.target.value)} placeholder={t("Activity name")} />
        <input aria-label={t("Result / details")} maxLength="500" value={activity.details} onChange={(event) => updateActivityRow("otherActivities", activity.id, "details", event.target.value)} placeholder="e.g. 30 reps" />
        <button className="ground-remove-button" type="button" onClick={() => removeActivityRow("otherActivities", activity.id)} aria-label={t("Remove activity")}><X size={15} /></button>
      </div>)}</div>
    </>}
  </section>;
}
