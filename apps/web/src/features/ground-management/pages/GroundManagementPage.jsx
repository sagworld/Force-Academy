import { useState } from "react";
import { useAuth } from "../../../app/providers/AuthContext.jsx";
import { useUI } from "../../../app/providers/UIContext.jsx";
import { useBatch } from "../../batches/index.js";
import { useStudent } from "../../students/index.js";
import { saveGroundLog, saveGroundTargets, useGroundLogs } from "../index.js";
import { GroundManagement } from "../index.js";
import { FeatureCrudPage } from "../../records/index.js";
import { groundService } from "../services/groundService.js";
import { translate } from "../../../shared/i18n/index.js";

export default function GroundManagementPage() {
  const { user } = useAuth();
  const { locale, search, setSearch, setToast } = useUI();
  const [activeTab, setActiveTab] = useState("training");
  const studentsState = useStudent(user, { page: 1, pageSize: 100 });
  const batchesState = useBatch(user, { page: 1, pageSize: 100 });
  const groundState = useGroundLogs(user);
  const { data: students } = studentsState;
  const { data: batches } = batchesState;
  const { entries, targets } = groundState;
  const t = (value) => translate(locale, value);
  const tabs = <div className="ground-activity-tabs" role="tablist" aria-label={t("Ground management sections")}>
    {[["training", "Daily training"], ["facilities", "Facilities"]].map(([tab, label]) => <button
      key={tab}
      type="button"
      role="tab"
      aria-selected={activeTab === tab}
      className={activeTab === tab ? "active" : ""}
      onClick={() => setActiveTab(tab)}
    >{t(label)}</button>)}
  </div>;

  const error = studentsState.error || batchesState.error || groundState.error;
  const loading = studentsState.loading || batchesState.loading || groundState.loading;
  if (activeTab === "facilities") return <>{tabs}<FeatureCrudPage page="Ground Management" service={groundService} /></>;
  if (error) return <div className="content-area"><div className="form-error" role="alert">{t("Could not load ground management data. Please try again.")}<button type="button" className="button button-outline" onClick={() => Promise.all([studentsState.refresh(), batchesState.refresh(), groundState.refresh()])}>{t("Retry")}</button></div></div>;
  if (loading) return <div className="content-area" role="status">{t("Loading...")}</div>;

  async function saveEntry(entry) {
    try {
      await saveGroundLog(entry);
      await groundState.refresh();
      setToast("Daily training log saved.");
    } catch (error) {
      console.error("Could not save the daily training log.", error);
      setToast("Could not save the daily training log. Please try again.");
    }
  }

  async function saveTargets(nextTargets) {
    try {
      await saveGroundTargets(nextTargets);
      await groundState.refresh();
      setToast("Performance standards saved.");
    } catch (error) {
      console.error("Could not save performance standards.", error);
      setToast("Could not save performance standards. Please try again.");
    }
  }

  return <>{tabs}<GroundManagement
    user={user}
    students={students}
    batches={batches}
    entries={entries}
    targets={targets}
    search={search}
    setSearch={setSearch}
    onSaveEntry={saveEntry}
    onSaveTargets={saveTargets}
    locale={locale}
  /></>;
}
