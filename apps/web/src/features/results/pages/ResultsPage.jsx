import { useCallback, useEffect, useState } from "react";
import { ChevronDown, ChevronRight, RefreshCw, RotateCcw } from "lucide-react";
import { useAuth } from "../../../app/providers/AuthContext.jsx";
import { useUI } from "../../../app/providers/UIContext.jsx";
import { translate } from "../../../shared/i18n/index.js";
import { StatusPill } from "../../../shared/components/ui/index.js";
import { getBatchesForUser } from "../../batches/index.js";
import { StudentReadOnlyPage } from "../../examinations/components/StudentReadOnlyPage.jsx";
import { listExaminations } from "../../examinations/services/examinationService.js";
import {
  getExamAttempts, resetExamAttempt,
} from "../../examinations/services/examinationService.js";
import { listResults, publishResults, unpublishResults } from "../services/resultService.js";

const PAGE_SIZE = 20;

export default function ResultsPage() {
  const { user } = useAuth();
  const { locale, setToast } = useUI();
  const t = useCallback((value) => translate(locale, value), [locale]);
  const [results, setResults] = useState([]);
  const [total, setTotal] = useState(0);
  const [exams, setExams] = useState([]);
  const [batches, setBatches] = useState([]);
  const [examFilter, setExamFilter] = useState("");
  const [batchFilter, setBatchFilter] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [openExam, setOpenExam] = useState("");
  const [attempts, setAttempts] = useState({});
  const [attemptErrors, setAttemptErrors] = useState({});
  const [loadingAttempts, setLoadingAttempts] = useState({});

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [resultPage, examPage, batchList] = await Promise.all([
        listResults({
          page,
          pageSize: PAGE_SIZE,
          sort: "rank:asc",
          ...(examFilter ? { examId: examFilter } : {}),
          ...(batchFilter ? { batchId: batchFilter } : {}),
        }),
        listExaminations({ page: 1, pageSize: 100, sort: "scheduledAt:desc" }),
        getBatchesForUser(user),
      ]);
      setResults(resultPage.data);
      setTotal(resultPage.total);
      setExams(examPage.data);
      setBatches(batchList);
    } catch (caughtError) {
      setError(caughtError.message || t("Could not load results."));
    } finally {
      setLoading(false);
    }
  }, [batchFilter, examFilter, page, t, user]);

  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => { setPage(1); }, [examFilter, batchFilter]);

  async function togglePublication(exam) {
    try {
      const fullyPublished = exam.resultCount > 0
        && exam.publishedResultCount === exam.resultCount;
      if (fullyPublished) await unpublishResults(exam.id);
      else await publishResults(exam.id);
      await refresh();
      setToast(t(fullyPublished ? "Results unpublished." : "Results published."));
    } catch (caughtError) {
      setToast(caughtError.message || t("Could not update result publication."));
    }
  }

  async function toggleAttempts(examId) {
    if (openExam === examId) {
      setOpenExam("");
      return;
    }
    setOpenExam(examId);
    if (attempts[examId]) return;
    setLoadingAttempts((current) => ({ ...current, [examId]: true }));
    setAttemptErrors((current) => ({ ...current, [examId]: "" }));
    try {
      const rows = await getExamAttempts(examId, { page: 1, pageSize: 100 });
      setAttempts((current) => ({ ...current, [examId]: rows }));
    } catch (caughtError) {
      setAttemptErrors((current) => ({
        ...current, [examId]: caughtError.message || t("Could not load attempts."),
      }));
    } finally {
      setLoadingAttempts((current) => ({ ...current, [examId]: false }));
    }
  }

  async function resetAttempt(attempt) {
    if (!window.confirm(`${t("Reset attempt for")} ${attempt.studentName}?`)) return;
    try {
      await resetExamAttempt(attempt.attemptId);
      setAttempts((current) => ({
        ...current,
        [openExam]: (current[openExam] || []).map((row) =>
          row.attemptId === attempt.attemptId
            ? { ...row, attemptId: null, attemptStatus: null, score: null, total: null }
            : row),
      }));
      await refresh();
      setToast(t("Attempt reset. The student can retake the exam."));
    } catch (caughtError) {
      setToast(caughtError.message || t("Could not reset the attempt."));
    }
  }

  if (user.role === "student") {
    if (error) return <div className="content-area"><div className="form-error" role="alert">{t(error)}</div></div>;
    if (loading) return <div className="content-area" role="status">{t("Loading...")}</div>;
    return <StudentReadOnlyPage
      page="Results & Rankings"
      user={user}
      records={results}
      locale={locale}
    />;
  }

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  return <div className="data-page">
    <div className="page-intro">
      <div><h1>{t("Results & rankings")}</h1><p>{t("Review performance and manage result publication.")}</p></div>
      <button className="button button-outline" onClick={refresh} disabled={loading}>
        <RefreshCw size={15} />{t("Refresh")}
      </button>
    </div>
    {error && <div className="form-error" role="alert">{t(error)}</div>}
    <section className="panel records-panel">
      <div className="records-toolbar">
        <div className="records-count"><b>{total} {t(total === 1 ? "result" : "results")}</b></div>
        <div className="records-filters">
          <label>
            <span className="sr-only">{t("Filter by examination")}</span>
            <select value={examFilter} onChange={(event) => setExamFilter(event.target.value)}>
              <option value="">{t("All examinations")}</option>
              {exams.map((exam) => <option key={exam.id} value={exam.id}>{exam.title}</option>)}
            </select>
          </label>
          <label>
            <span className="sr-only">{t("Filter by batch")}</span>
            <select value={batchFilter} onChange={(event) => setBatchFilter(event.target.value)}>
              <option value="">{t("All batches")}</option>
              {batches.map((batch) => <option key={batch.id} value={batch.id}>{batch.name}</option>)}
            </select>
          </label>
        </div>
      </div>
      {loading && <div role="status">{t("Loading...")}</div>}
      <div className="table-scroll"><table className="data-table">
        <thead><tr>
          <th>{t("Examination")}</th><th>{t("Batch")}</th><th>{t("Student")}</th>
          <th>{t("Score")}</th><th>{t("Rank")}</th><th>{t("Percentile")}</th><th>{t("Performance")}</th>
        </tr></thead>
        <tbody>
          {results.map((result) => (
            <tr key={result.id}>
              <td>{result.examTitle}</td><td>{result.batchName || "—"}</td>
              <td>{result.studentName} <small>{result.prn}</small></td>
              <td>{result.score} / {result.total} ({result.percentage}%)</td>
              <td>{result.rank}</td><td>{result.percentile}%</td>
              <td><StatusPill locale={locale}>{result.label}</StatusPill></td>
            </tr>
          ))}
          {!results.length && !loading && <tr><td className="empty-row" colSpan="7">
            {t("No results match these filters.")}
          </td></tr>}
        </tbody>
      </table></div>
      <div className="records-pagination">
        <button className="button button-outline" disabled={page <= 1}
          onClick={() => setPage((current) => current - 1)}>{t("Previous")}</button>
        <span>{t("Page")} {page} {t("of")} {pageCount}</span>
        <button className="button button-outline" disabled={page >= pageCount}
          onClick={() => setPage((current) => current + 1)}>{t("Next")}</button>
      </div>
    </section>
    <section className="panel records-panel">
      <div className="panel-heading"><div><h2>{t("Exam publication and attempts")}</h2></div></div>
      {exams.map((exam) => {
        const published = exam.resultCount > 0 && exam.publishedResultCount === exam.resultCount;
        const expanded = openExam === exam.id;
        return <div className="exam-attempts-section" key={exam.id}>
          <div className="records-toolbar">
            <button type="button" className="text-button" onClick={() => toggleAttempts(exam.id)}>
              {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
              {exam.title} · {exam.resultCount} {t("results")}
            </button>
            <div className="table-actions">
              <StatusPill locale={locale}>{published ? "Published" : "Unpublished"}</StatusPill>
              <button className="button button-outline" disabled={exam.resultCount === 0}
                onClick={() => togglePublication(exam)}>
                {t(published ? "Unpublish" : "Publish")}
              </button>
            </div>
          </div>
          {expanded && <div className="table-scroll">
            {loadingAttempts[exam.id] && <div role="status">{t("Loading attempts...")}</div>}
            {attemptErrors[exam.id] && <div className="form-error" role="alert">{t(attemptErrors[exam.id])}</div>}
            {!loadingAttempts[exam.id] && !attemptErrors[exam.id] && <table className="data-table">
              <thead><tr>
                <th>{t("Student")}</th><th>{t("Batch")}</th><th>{t("Attempt status")}</th>
                <th>{t("Score")}</th><th>{t("Tab switches")}</th>
                {user.role === "admin" && <th>{t("Actions")}</th>}
              </tr></thead>
              <tbody>
                {(attempts[exam.id] || []).map((attempt) => (
                  <tr key={attempt.studentId}>
                    <td>{attempt.studentName} <small>{attempt.prn}</small></td>
                    <td>{attempt.batchName}</td>
                    <td>{attempt.attemptStatus || t("Not started")}</td>
                    <td>{attempt.score === null ? "—" : `${attempt.score} / ${attempt.total}`}</td>
                    <td>{attempt.violationCount ?? 0}</td>
                    {user.role === "admin" && <td>
                      {attempt.attemptId && <button className="button button-outline"
                        onClick={() => resetAttempt(attempt)}>
                        <RotateCcw size={14} />{t("Reset attempt")}
                      </button>}
                    </td>}
                  </tr>
                ))}
                {!attempts[exam.id]?.length && <tr><td colSpan={user.role === "admin" ? 6 : 5}>
                  {t("No students are assigned to this exam.")}
                </td></tr>}
              </tbody>
            </table>}
          </div>}
        </div>;
      })}
      {!exams.length && <p className="student-empty-state">{t("No examinations found.")}</p>}
    </section>
  </div>;
}
