import { useCallback, useEffect, useState } from "react";
import { Archive, CalendarDays, Check, Clock3, Pencil, Plus } from "lucide-react";
import { useAuth } from "../../../app/providers/AuthContext.jsx";
import { useUI } from "../../../app/providers/UIContext.jsx";
import { getBatchesForUser } from "../../batches/index.js";
import { translate } from "../../../shared/i18n/index.js";
import { StatusPill } from "../../../shared/components/ui/index.js";
import {
  createExamination, decideExamApproval, deleteExamination, listExamApprovalQueue,
  listExaminations, replaceExamQuestions, setExamStatus, updateExamination,
} from "../services/examinationService.js";
import { ExaminationModal } from "../components/ExaminationModal.jsx";
import { StudentReadOnlyPage } from "../components/StudentReadOnlyPage.jsx";

const PAGE_SIZE = 20;

export default function ExaminationsPage() {
  const { user } = useAuth();
  const { locale, search, setSearch, setToast } = useUI();
  const t = useCallback((value) => translate(locale, value), [locale]);
  const [records, setRecords] = useState([]);
  const [approvals, setApprovals] = useState([]);
  const [batches, setBatches] = useState([]);
  const [recordModal, setRecordModal] = useState(null);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [exams, assignedBatches, pendingApprovals] = await Promise.all([
        listExaminations({
          page,
          pageSize: PAGE_SIZE,
          search,
          sort: "scheduledAt:desc",
          ...(statusFilter ? { status: statusFilter } : {}),
        }),
        getBatchesForUser(user),
        user.role === "admin" || user.role === "teacher"
          ? listExamApprovalQueue()
          : Promise.resolve([]),
      ]);
      setRecords(exams.data);
      setTotal(exams.total);
      setBatches(assignedBatches);
      setApprovals(pendingApprovals);
    } catch (caughtError) {
      setError(caughtError.message || t("Could not load examinations."));
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter, t, user]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => { setPage(1); }, [search, statusFilter]);

  async function saveRecord(values, status) {
    const existing = recordModal?.record;
    const saved = existing?.id
      ? await updateExamination(existing.id, values)
      : await createExamination(values);
    if (!existing?.id) setRecordModal({ record: saved });

    const nextQuestions = values.questions.map((question) => ({
      text: question.text,
      options: question.options,
      correctIndex: question.correctIndex,
    }));
    const oldQuestions = (existing?.questions || []).map((question) => ({
      text: question.text,
      options: question.options,
      correctIndex: question.correctIndex,
    }));
    if (!existing?.id || JSON.stringify(nextQuestions) !== JSON.stringify(oldQuestions)) {
      if (nextQuestions.length > 0 || oldQuestions.length > 0) {
        await replaceExamQuestions(saved.id, nextQuestions);
      }
    }
    await setExamStatus(saved.id, status);
    setRecordModal(null);
    await refresh();
    setToast(t(status === "Scheduled" ? "Examination scheduled." : "Draft saved."));
  }

  async function closeExam(exam) {
    try {
      await setExamStatus(exam.id, "Closed");
      await refresh();
      setToast(t("Examination closed."));
    } catch (caughtError) {
      setToast(caughtError.message || t("Could not close the examination."));
    }
  }

  async function archiveExam(exam) {
    if (!window.confirm(`${t("Archive")} "${exam.title}"?`)) return;
    try {
      await deleteExamination(exam.id);
      await refresh();
      setToast(t("Examination archived."));
    } catch (caughtError) {
      setToast(caughtError.message || t("Could not archive the examination."));
    }
  }

  async function reviewApproval(exam, status) {
    try {
      await decideExamApproval(exam.id, status);
      await refresh();
      setToast(t(status === "Approved"
        ? "Exam approved and scheduled for students."
        : "Exam rejected."));
    } catch (caughtError) {
      setToast(caughtError.message || t("Could not update exam approval."));
    }
  }

  if (user.role === "student") {
    if (error) return <div className="content-area"><div className="form-error" role="alert">{t(error)}</div></div>;
    if (loading) return <div className="content-area" role="status">{t("Loading...")}</div>;
    return <StudentReadOnlyPage
      page="Examinations"
      user={user}
      records={records}
      locale={locale}
      onRefresh={refresh}
    />;
  }

  if (error && !records.length) {
    return <div className="content-area"><div className="form-error" role="alert">
      {t(error)} <button className="button button-outline" onClick={refresh}>{t("Retry")}</button>
    </div></div>;
  }

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  return <>
    {approvals.length > 0 && <section className="panel records-panel">
      <div className="page-intro">
        <div><h2>{t("Exam approval requests")}</h2>
          <p>{t("Review Prime papers before they become visible to students.")}</p></div>
      </div>
      <div className="table-scroll"><table className="data-table">
        <thead><tr>
          <th>{t("Examination")}</th><th>{t("Subject")}</th><th>{t("Batches")}</th>
          <th>{t("Schedule (IST)")}</th><th>{t("Paper")}</th><th>{t("Decision")}</th>
        </tr></thead>
        <tbody>
          {approvals.map((exam) => (
            <tr key={exam.id}>
              <td>{exam.title}</td>
              <td>{exam.subject}</td>
              <td>{exam.batches.map((batch) => batch.name).join(", ")}</td>
              <td>{new Intl.DateTimeFormat("en-IN", {
                timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short",
              }).format(new Date(exam.scheduledAt))}</td>
              <td><details>
                <summary>{t("Review")} · {exam.questions.length} {t("questions")}</summary>
                <ol>{exam.questions.map((question) => (
                  <li key={question.id}>
                    <b>{question.text}</b>
                    <ul>{question.options.map((option, index) => (
                      <li key={`${question.id}-${index}`}>
                        {option}{index === question.correctIndex ? ` · ${t("Correct answer")}` : ""}
                      </li>
                    ))}</ul>
                  </li>
                ))}</ol>
              </details></td>
              <td className="table-actions">
                <button className="button button-dark" onClick={() => reviewApproval(exam, "Approved")}>
                  {t("Approve")}
                </button>
                <button className="button button-outline" onClick={() => reviewApproval(exam, "Rejected")}>
                  {t("Reject")}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table></div>
    </section>}
    <div className="data-page">
      <div className="page-intro">
        <div><h1>{t("Examinations")}</h1><p>{t(user.role === "admin"
          ? "Review and manage examinations."
          : "Review and manage assigned examinations.")}</p></div>
        {user.role === "admin" && <button className="button button-dark" onClick={() => setRecordModal({ record: null })}>
          <Plus size={16} />{t("New examination")}
        </button>}
      </div>
      <section className="panel records-panel">
        <div className="records-toolbar">
          <div className="records-count"><b>{total} {t(total === 1 ? "examination" : "examinations")}</b></div>
          <div className="records-filters">
            <label>
              <span className="sr-only">{t("Filter by status")}</span>
              <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
                <option value="">{t("All statuses")}</option>
                {["Draft", "Scheduled", "Closed"].map((status) =>
                  <option value={status} key={status}>{t(status)}</option>)}
              </select>
            </label>
            <input aria-label={t("Search examinations")} value={search}
              onChange={(event) => setSearch(event.target.value)} placeholder={t("Search examinations")} />
          </div>
        </div>
        {loading && <div role="status">{t("Loading...")}</div>}
        {error && <div className="form-error" role="alert">{t(error)}</div>}
        <div className="table-scroll"><table className="data-table">
          <thead><tr>
            <th>{t("Examination")}</th><th>{t("Subject")}</th><th>{t("Schedule (IST)")}</th>
            <th>{t("Duration")}</th><th>{t("Batches")}</th><th>{t("Questions")}</th>
            <th>{t("Status")}</th><th>{t("Actions")}</th>
          </tr></thead>
          <tbody>
            {records.map((exam) => (
              <tr key={exam.id}>
                <td>{exam.title}</td>
                <td>{exam.subject}</td>
                <td><CalendarDays size={14} />{" "}
                  {new Intl.DateTimeFormat("en-IN", {
                    timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short",
                  }).format(new Date(exam.scheduledAt))}
                </td>
                <td><Clock3 size={14} /> {exam.durationMinutes} {t("min")}</td>
                <td>{exam.batches.map((batch) => batch.name).join(", ") || "—"}</td>
                <td>{exam.questionCount}</td>
                <td><StatusPill locale={locale}>{exam.status}</StatusPill></td>
                <td className="table-actions">
                  <button className="icon-button" title={t("Edit")} aria-label={t("Edit")}
                    onClick={() => setRecordModal({ record: exam })}><Pencil size={15} /></button>
                  {exam.status === "Scheduled" && <button className="icon-button"
                    title={t("Close exam")} aria-label={t("Close exam")} onClick={() => closeExam(exam)}>
                    <Check size={15} />
                  </button>}
                  {user.role === "admin" && <button className="icon-button"
                    title={t("Archive")} aria-label={t("Archive")} onClick={() => archiveExam(exam)}>
                    <Archive size={15} />
                  </button>}
                </td>
              </tr>
            ))}
            {!records.length && !loading && <tr><td className="empty-row" colSpan="8">
              {t("No examinations found.")}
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
    </div>
    {recordModal && <ExaminationModal
      key={recordModal.record?.id || "new"}
      record={recordModal.record}
      batches={batches}
      onClose={() => setRecordModal(null)}
      onSave={saveRecord}
      locale={locale}
    />}
  </>;
}
