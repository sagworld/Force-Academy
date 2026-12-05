import { useState } from "react";
import { Plus, X } from "lucide-react";


import { translate } from "../../../shared/i18n/index.js";
import { newGroundRowId } from "../../../shared/utils/index.js";




export function GroundActivityTabs({ form, updateActivityRow, removeActivityRow, addActivityRow, locale }) {
  const t = (value) => translate(locale, value);
  const [activeTab, setActiveTab] = useState("100");
  const tabs = [["100", "100 m"], ["1600", "1600 m"], ["shotPut", "Shot put"], ["other", "Other"]];
  const distance = Number(activeTab);
  const runs = activeTab === "100" || activeTab === "1600"
    ? form.runs.filter((run) => Number(run.distanceMeters) === distance)
    : [];
  const runTimes = runs.map((run) => Number(run.timeSeconds)).filter((time) => Number.isFinite(time) && time > 0);
  const throws = form.shotPutThrows.map((attempt) => Number(attempt.distanceMeters))
    .filter((value) => Number.isFinite(value) && value > 0);
  const best = activeTab === "shotPut" ? Math.max(...throws) : Math.min(...runTimes);
  const worst = activeTab === "shotPut" ? Math.min(...throws) : Math.max(...runTimes);
  const formatMetric = (value, unit) => Number.isFinite(value) ? `${Number.isInteger(value) ? value : value.toFixed(1)} ${unit}` : "—";
  const addRun = () => addActivityRow("runs", {
    id: newGroundRowId("run"),
    distanceMeters: String(distance),
    timeSeconds: "",
  });

  return <section className="ground-activity-section ground-tabs-section">
    <div className="ground-activity-tabs" role="tablist" aria-label={t("Training activities")}>
      {tabs.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={activeTab === id} className={activeTab === id ? "active" : ""} onClick={() => setActiveTab(id)}>{t(label)}</button>)}
    </div>
    {(activeTab === "100" || activeTab === "1600") && <>
      <div className="ground-tab-heading"><div><h3>{t(activeTab === "100" ? "100 m" : "1600 m")}</h3><p>{t("Enter each attempt time in seconds.")}</p></div><button className="button button-outline" type="button" onClick={addRun}><Plus size={14} />{t("Add attempt")}</button></div>
      <div className="ground-best-worst"><span>{t("Best")}: <b>{formatMetric(runTimes.length ? Math.min(...runTimes) : NaN, "s")}</b></span><span>{t("Worst")}: <b>{formatMetric(runTimes.length ? Math.max(...runTimes) : NaN, "s")}</b></span></div>
      <div className="ground-repeater-labels ground-run-tab-labels"><span>{t("Time taken (seconds)")}</span><span /></div>
      <div className="ground-repeater-list">{runs.map((run) => <div className="ground-repeater-row ground-run-tab-row" key={run.id}>
        <input aria-label={t("Time taken (seconds)")} type="number" min="0.1" max="3600" step="0.1" value={run.timeSeconds} onChange={(event) => updateActivityRow("runs", run.id, "timeSeconds", event.target.value)} placeholder="e.g. 18.5" />
        <button className="ground-remove-button" type="button" onClick={() => removeActivityRow("runs", run.id)} aria-label={t("Remove activity")}><X size={15} /></button>
      </div>)}</div>
    </>}
    {activeTab === "shotPut" && <>
      <div className="ground-tab-heading"><div><h3>{t("Shot put")}</h3><p>{t("Enter the distance for each throw in metres.")}</p></div><button className="button button-outline" type="button" onClick={() => addActivityRow("shotPutThrows", { id: newGroundRowId("throw"), distanceMeters: "" })}><Plus size={14} />{t("Add attempt")}</button></div>
      <div className="ground-best-worst"><span>{t("Best")}: <b>{formatMetric(throws.length ? Math.max(...throws) : NaN, "m")}</b></span><span>{t("Worst")}: <b>{formatMetric(throws.length ? Math.min(...throws) : NaN, "m")}</b></span></div>
      <div className="ground-repeater-labels ground-throw-labels"><span>{t("Throw distance (metres)")}</span><span>{t("Throws recorded")}: {form.shotPutThrows.filter((attempt) => attempt.distanceMeters !== "").length}</span><span /></div>
      <div className="ground-repeater-list">{form.shotPutThrows.map((attempt) => <div className="ground-repeater-row ground-throw-row" key={attempt.id}>
        <input aria-label={t("Throw distance (metres)")} type="number" min="0.1" max="30" step="0.1" value={attempt.distanceMeters} onChange={(event) => updateActivityRow("shotPutThrows", attempt.id, "distanceMeters", event.target.value)} placeholder="e.g. 6.2" />
        <span className="ground-row-unit">m</span>
        <button className="ground-remove-button" type="button" onClick={() => removeActivityRow("shotPutThrows", attempt.id)} aria-label={t("Remove activity")}><X size={15} /></button>
      </div>)}</div>
    </>}
    {activeTab === "other" && <>
      <div className="ground-tab-heading"><div><h3>{t("Other activities")}</h3><p>{t("Add an activity to describe other training such as push-ups or drills.")}</p></div><button className="button button-outline" type="button" onClick={() => addActivityRow("otherActivities", { id: newGroundRowId("activity"), name: "", details: "" })}><Plus size={14} />{t("Add activity")}</button></div>
      {form.otherActivities.length > 0 && <div className="ground-repeater-labels ground-custom-labels"><span>{t("Activity name")}</span><span>{t("Result / details")}</span><span /></div>}
      <div className="ground-repeater-list">{form.otherActivities.map((activity) => <div className="ground-repeater-row ground-custom-row" key={activity.id}>
        <input aria-label={t("Activity name")} value={activity.name} onChange={(event) => updateActivityRow("otherActivities", activity.id, "name", event.target.value)} placeholder={t("Activity name")} />
        <input aria-label={t("Result / details")} value={activity.details} onChange={(event) => updateActivityRow("otherActivities", activity.id, "details", event.target.value)} placeholder="e.g. 30 reps" />
        <button className="ground-remove-button" type="button" onClick={() => removeActivityRow("otherActivities", activity.id)} aria-label={t("Remove activity")}><X size={15} /></button>
      </div>)}</div>
    </>}
  </section>;
}
