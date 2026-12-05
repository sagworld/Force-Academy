import { useAuth } from "../../../app/providers/AuthContext.jsx";
import { useUI } from "../../../app/providers/UIContext.jsx";
import { useBatch } from "../../batches/index.js";
import { useStudent } from "../../students/index.js";
import { saveGroundLog, saveGroundTargets, useGroundLogs } from "../index.js";
import { GroundManagement } from "../index.js";

export default function GroundManagementPage() {
  const { user } = useAuth();
  const { locale, search, setSearch, setToast } = useUI();
  const { data: students } = useStudent(user);
  const { data: batches } = useBatch(user);
  const { entries, targets } = useGroundLogs(user);

  async function saveEntry(entry) {
    try {
      await saveGroundLog(entry);
      setToast("Daily training log saved.");
    } catch (error) {
      console.error("Could not save the daily training log.", error);
      setToast("Could not save the daily training log. Please try again.");
    }
  }

  async function saveTargets(nextTargets) {
    try {
      await saveGroundTargets(nextTargets);
      setToast("Performance standards saved.");
    } catch (error) {
      console.error("Could not save performance standards.", error);
      setToast("Could not save performance standards. Please try again.");
    }
  }

  return <GroundManagement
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
  />;
}
