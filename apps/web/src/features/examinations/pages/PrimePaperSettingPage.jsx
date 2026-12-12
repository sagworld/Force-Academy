import { useCallback, useEffect, useState } from "react";
import { Check, RefreshCw, Send } from "lucide-react";
import { useUI } from "../../../app/providers/UIContext.jsx";
import { translate } from "../../../shared/i18n/index.js";
import { StatusPill } from "../../../shared/components/ui/index.js";
import { ExaminationModal } from "../components/ExaminationModal.jsx";
import {
  createPrimeExamination,
  listPrimeAcademies,
  listPrimeAcademyBatches,
  listPrimeExaminations,
  resendPrimeExamination,
  syncPrimeExamination,
} from "../services/primeExaminationService.js";

export default function PrimePaperSettingPage() {
  const { locale, setToast } = useUI();
  const t = useCallback((value) => translate(locale, value), [locale]);
  const [academies, setAcademies] = useState([]);
  const [papers, setPapers] = useState([]);
  const [batches, setBatches] = useState([]);
  const [academyId, setAcademyId] = useState("");
  const [showPaperModal, setShowPaperModal] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [nextAcademies, nextPapers] = await Promise.all([
        listPrimeAcademies(),
        listPrimeExaminations(),
      ]);
      setAcademies(nextAcademies);
      setPapers(nextPapers);
      setAcademyId((current) => nextAcademies.some((academy) => academy.id === current)
        ? current
        : nextAcademies[0]?.id || "");
    } catch (caughtError) {
      setError(caughtError.message || t("Could not load paper setting."));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => { refresh(); }, [refresh]);

  useEffect(() => {
    let active = true;
    if (!academyId) {
      setBatches([]);
      return () => { active = false; };
    }
    listPrimeAcademyBatches(academyId)
      .then((result) => { if (active) setBatches(result); })
      .catch((caughtError) => {
        if (active) {
          setBatches([]);
          setError(caughtError.message || t("Could not load academy batches."));
        }
      });
    return () => { active = false; };
  }, [academyId, t]);

  async function sendPaper(values) {
    try {
      await createPrimeExamination({ academyId, ...values });
      setShowPaperModal(false);
      await refresh();
      setToast(t("Paper sent to the academy for approval."));
    } catch (caughtError) {
      setError(caughtError.message || t("Could not send paper for approval."));
      throw caughtError;
    }
  }

  async function updatePaper(paper, action) {
    setBusyId(paper.id);
    setError("");
    try {
      if (action === "retry") await resendPrimeExamination(paper.id);
      else await syncPrimeExamination(paper.id);
      await refresh();
      setToast(t(action === "retry" ? "Paper resent." : "Approval status updated."));
    } catch (caughtError) {
      setError(caughtError.message || t("Could not update paper status."));
    } finally {
      setBusyId("");
    }
  }

  return <div className="data-page">
    <div className="page-intro">
      <div>
        <h1>{t("Paper Setting")}</h1>
        <p>{t("Prepare examination papers and send them to an academy for approval.")}</p>
      </div>
    </div>
    {error && <div className="form-error" role="alert">{t(error)}</div>}
    <section className="panel records-panel">
      <div className="records-toolbar">
        <label className="field-label">
          {t("Target academy")}
          <select value={academyId} onChange={(event) => setAcademyId(event.target.value)}>
            <option value="">{t("Choose an academy")}</option>
            {academies.map((academy) =>
              <option key={academy.id} value={academy.id}>{academy.name}</option>)}
          </select>
        </label>
        <button className="button button-dark" disabled={!academyId || batches.length === 0}
          onClick={() => setShowPaperModal(true)}>
          <Send size={15} />{t("Create paper")}
        </button>
      </div>
      {loading && <div role="status">{t("Loading...")}</div>}
      {!loading && academies.length === 0 && <p>{t("Add an academy connector to begin.")}</p>}
      {!loading && academies.length > 0 && batches.length === 0 && academyId
        && <p>{t("No batches were returned by this academy.")}</p>}
      <div className="table-scroll"><table className="data-table">
        <thead><tr>
          <th>{t("Examination")}</th><th>{t("Academy")}</th>
          <th>{t("Status")}</th><th>{t("Updated")}</th><th>{t("Actions")}</th>
        </tr></thead>
        <tbody>
          {papers.map((paper) => (
            <tr key={paper.id}>
              <td>{paper.title}</td><td>{paper.academyName}</td>
              <td><StatusPill locale={locale}>{paper.status}</StatusPill></td>
              <td>{new Date(paper.updatedAt).toLocaleString()}</td>
              <td className="table-actions">
                {paper.status === "SendFailed"
                  ? <button className="icon-button" title={t("Retry send")}
                    aria-label={t("Retry send")} disabled={busyId === paper.id}
                    onClick={() => updatePaper(paper, "retry")}><Send size={15} /></button>
                  : paper.status !== "Rejected" && <button className="icon-button"
                    title={t("Refresh approval status")} aria-label={t("Refresh approval status")}
                    disabled={busyId === paper.id} onClick={() => updatePaper(paper, "sync")}>
                    {paper.status === "Approved" ? <Check size={15} /> : <RefreshCw size={15} />}
                  </button>}
              </td>
            </tr>
          ))}
          {!papers.length && !loading && <tr><td className="empty-row" colSpan="5">
            {t("No papers have been sent yet.")}
          </td></tr>}
        </tbody>
      </table></div>
    </section>
    {showPaperModal && <ExaminationModal
      connectorMode
      record={null}
      batches={batches}
      onClose={() => setShowPaperModal(false)}
      onSave={sendPaper}
      locale={locale}
    />}
  </div>;
}
