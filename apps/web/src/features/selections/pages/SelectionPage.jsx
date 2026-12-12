import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../../../app/providers/AuthContext.jsx";
import { useUI } from "../../../app/providers/UIContext.jsx";
import { studentService } from "../../students/services/studentService.js";
import { translate } from "../../../shared/i18n/index.js";
import SelectionCard from "../components/SelectionCard.jsx";
import { createSelection, deleteSelection, listSelections } from "../services/selectionService.js";

export default function SelectionPage() {
  const { user } = useAuth();
  const { locale, setToast } = useUI();
  const t = (value) => translate(locale, value);
  const [selections, setSelections] = useState([]);
  const [students, setStudents] = useState([]);
  const [studentId, setStudentId] = useState("");
  const [post, setPost] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [removingId, setRemovingId] = useState("");
  const [error, setError] = useState(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [selectionRows, studentRows] = await Promise.all([
        listSelections(),
        studentService.list({
          page: 1,
          pageSize: 100,
          filters: { status: "Active" },
          user,
        }),
      ]);
      setSelections(selectionRows);
      setStudents(studentRows.data);
    } catch (caughtError) {
      setError(caughtError);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function addSelection(event) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await createSelection({ studentId, post });
      setStudentId("");
      setPost("");
      await refresh();
      setToast(t("Selection added."));
    } catch (caughtError) {
      setError(caughtError);
    } finally {
      setSaving(false);
    }
  }

  async function removeSelection(selection) {
    if (!window.confirm(`${t("Remove")} ${selection.studentName} — ${selection.post}?`)) return;
    setRemovingId(selection.id);
    setError(null);
    try {
      await deleteSelection(selection.id);
      await refresh();
      setToast(t("Selection removed."));
    } catch (caughtError) {
      setError(caughtError);
    } finally {
      setRemovingId("");
    }
  }

  if (loading) return <div className="route-loading" role="status">{t("Loading...")}</div>;
  if (error && selections.length === 0 && students.length === 0) {
    return <div className="data-page">
      <div className="form-error" role="alert">
        {error.message}
        <button type="button" className="button button-outline" onClick={refresh}>{t("Retry")}</button>
      </div>
    </div>;
  }

  return <div className="data-page selection-page">
    <div className="page-intro">
      <div>
        <h1>{t("Selection")}</h1>
        <p>{t("Add selected students and their posts to the academy overview.")}</p>
      </div>
    </div>

    <section className="panel selection-form-panel">
      <div className="panel-heading">
        <div><h2>{t("Add selected student")}</h2><p>{t("Choose a student and enter the post they were selected for.")}</p></div>
      </div>
      <form className="selection-add-form" onSubmit={addSelection}>
        <label className="field-label">{t("Student")}
          <select value={studentId} onChange={(event) => setStudentId(event.target.value)} required>
            <option value="">{t("Select a student")}</option>
            {students.map((student) => <option key={student.id} value={student.id}>
              {student.name} · {student.prn}
            </option>)}
          </select>
        </label>
        <label className="field-label">{t("Post / position")}
          <input
            value={post}
            onChange={(event) => setPost(event.target.value)}
            maxLength={120}
            required
          />
        </label>
        <button type="submit" className="button button-dark" disabled={saving || students.length === 0}>
          {t(saving ? "Adding..." : "Add selection")}
        </button>
      </form>
      {students.length === 0 && <p className="selection-help">{t("Add an active student before creating a selection.")}</p>}
      {error && <div className="form-error" role="alert">{error.message}</div>}
    </section>

    <section className="selection-list-section">
      <div className="panel-heading">
        <div><h2>{t("Selected students")}</h2><p>{selections.length} {t("selection records")}</p></div>
      </div>
      {selections.length > 0
        ? <div className="selection-card-grid">
          {selections.map((selection) => <SelectionCard
            key={selection.id}
            selection={selection}
            onRemove={removeSelection}
            removing={removingId === selection.id}
            removeLabel={`${t("Remove selection for")} ${selection.studentName} — ${selection.post}`}
          />)}
        </div>
        : <p className="selection-empty">{t("No selected students yet.")}</p>}
    </section>
  </div>;
}
