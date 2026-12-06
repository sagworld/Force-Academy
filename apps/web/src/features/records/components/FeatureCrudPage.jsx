import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { roleWritePages } from "../../../shared/constants/index.js";
import { translate } from "../../../shared/i18n/index.js";
import { useAuth } from "../../../app/providers/AuthContext.jsx";
import { useUI } from "../../../app/providers/UIContext.jsx";
import useCollection from "../../../shared/hooks/useCollection.js";
import usePageNavigation from "../../../shared/hooks/usePageNavigation.js";
import { useStudent, CourseStudentsModal, resetStudentPassword } from "../../students/index.js";
import { approveAdmission } from "../../admissions/index.js";
import { useBatch } from "../../batches/index.js";
import { useTrainer, resetTrainerPassword } from "../../trainers/index.js";
import { useCourse } from "../../courses/index.js";
import { deleteNoteAttachment, saveNoteAttachment } from "../../notes/index.js";
import { ExaminationModal } from "../../examinations/index.js";
import { getFeeSummary } from "../../fees/index.js";
import { DataPage } from "./DataPage.jsx";
import { RecordModal } from "./RecordModal.jsx";
import { CredentialsModal } from "./CredentialsModal.jsx";

const LOOKUP_QUERY = { page: 1, pageSize: 100 };
const API_BACKED_PAGES = new Set([
  "Courses", "Students", "Teachers & Trainers", "Batches & Classes",
  "Notice Board", "Ground Management", "Timetable", "Admissions",
]);
const ARCHIVABLE_PAGES = new Set(["Courses", "Students", "Teachers & Trainers", "Batches & Classes"]);

export default function FeatureCrudPage({ page, service }) {
  const { user } = useAuth();
  const { locale, search, setSearch, setToast } = useUI();
  const navigate = useNavigate();
  const navigateToPage = usePageNavigation();
  const t = (value) => translate(locale, value);
  const [filter, setFilter] = useState("All records");
  const [currentPage, setCurrentPage] = useState(1);
  const [showArchived, setShowArchived] = useState(false);
  const [recordModal, setRecordModal] = useState(null);
  const [approvalConflict, setApprovalConflict] = useState(null);
  const [courseOverview, setCourseOverview] = useState(null);
  const [credentials, setCredentials] = useState(null);
  const [navigateAfterCredentials, setNavigateAfterCredentials] = useState(false);
  const [feeSummaries, setFeeSummaries] = useState({});
  const [feeSummaryLoading, setFeeSummaryLoading] = useState(false);
  const [feeSummaryError, setFeeSummaryError] = useState(null);
  const [feeSummaryRetry, setFeeSummaryRetry] = useState(0);
  const pageSize = 5;
  const apiBacked = API_BACKED_PAGES.has(page);
  const archiveable = ARCHIVABLE_PAGES.has(page);
  const query = {
    search,
    filter,
    page: currentPage,
    pageSize,
    ...(apiBacked ? { sort: "createdAt:desc" } : {}),
    ...(archiveable && showArchived && user.role === "admin" ? { includeArchived: true } : {}),
  };
  const recordsState = useCollection(service, user, query);
  const studentsState = useStudent(user, LOOKUP_QUERY);
  const batchesState = useBatch(user, LOOKUP_QUERY);
  const trainersState = useTrainer(user, LOOKUP_QUERY);
  const coursesState = useCourse(user, LOOKUP_QUERY);
  const { data: records, total, unfilteredData, summary } = recordsState;
  const { data: students } = studentsState;
  const { data: batches } = batchesState;
  const { data: trainers } = trainersState;
  const { data: courses } = coursesState;
  const feeSummaryStudentIds = page === "Students" && user.role === "admin"
    ? records.map((record) => record.id).join(",")
    : "";
  const dependencies = [studentsState, batchesState, trainersState, coursesState];
  const loading = recordsState.loading || dependencies.some((state) => state.loading) || feeSummaryLoading;
  const error = recordsState.error || dependencies.find((state) => state.error)?.error || feeSummaryError;
  const writable = apiBacked
    ? user.role === "admin"
    : roleWritePages[user.role]?.includes(page);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, filter, showArchived]);

  useEffect(() => {
    if (!feeSummaryStudentIds) {
      setFeeSummaries({});
      setFeeSummaryError(null);
      setFeeSummaryLoading(false);
      return undefined;
    }

    let active = true;
    const studentIds = feeSummaryStudentIds.split(",");
    setFeeSummaryLoading(true);
    setFeeSummaryError(null);
    Promise.all(studentIds.map(async (studentId) => [
      studentId,
      await getFeeSummary(studentId),
    ])).then((entries) => {
      if (active) setFeeSummaries(Object.fromEntries(entries));
    }).catch((caughtError) => {
      if (active) setFeeSummaryError(caughtError);
    }).finally(() => {
      if (active) setFeeSummaryLoading(false);
    });

    return () => { active = false; };
  }, [feeSummaryStudentIds, feeSummaryRetry]);

  async function saveRecord(record, options = {}) {
    if (!writable) {
      setToast(t("You do not have permission to change this record."));
      return;
    }

    try {
      let savedRecord = record;
      if (page === "Notes") {
        const { noteFile, ...noteRecord } = record;
        if (noteFile) await saveNoteAttachment(record.attachment.id, noteFile);
        savedRecord = noteRecord;
      }

      const saved = recordModal.record
        ? await service.update(recordModal.record.id, savedRecord, options)
        : await service.create(savedRecord, options);
      setRecordModal(null);
      await recordsState.refresh();
      if (saved?.credentials) setCredentials(saved.credentials);
      setToast(t(recordModal.record ? "Record updated successfully." : "New record added successfully."));
    } catch (caughtError) {
      if (apiBacked) throw caughtError;
      setToast(t("Could not save this record. Please try again."));
    }
  }

  async function approveRecord(record, force = false) {
    try {
      const result = await approveAdmission(record.id, { force });
      setApprovalConflict(null);
      await recordsState.refresh();
      if (result?.credentials) {
        setCredentials(result.credentials);
        setNavigateAfterCredentials(true);
      } else {
        setToast(t("Student already created"));
      }
    } catch (caughtError) {
      if (!force && caughtError?.status === 409
        && caughtError?.details?.possibleDuplicateStudentId) {
        setApprovalConflict({ record, error: caughtError });
        return;
      }
      setToast(caughtError?.message || t("Could not approve this application. Please try again."));
    }
  }

  async function deleteRecord(record) {
    if (!writable) {
      setToast(t("You do not have permission to change this record."));
      return;
    }
    const archived = archiveable;
    const action = archived ? t("Archive") : t("Delete");
    const confirmation = archived
      ? `${action} "${record.name}"? ${t("You can restore this record later.")}`
      : `${action} "${record.name}"? ${t("This action cannot be undone.")}`;
    if (!window.confirm(confirmation)) return;
    if (page === "Notes" && record.attachment?.id) {
      try {
        await deleteNoteAttachment(record.attachment.id);
      } catch {
        setToast(t("Could not delete the notes file on this device."));
        return;
      }
    }
    try {
      await service.remove(record.id);
      await recordsState.refresh();
      setToast(t(archived ? "Record archived." : "Record deleted."));
    } catch (caughtError) {
      setToast(caughtError?.message || t("Could not delete this record. Please try again."));
    }
  }

  async function restoreRecord(record) {
    try {
      await service.restore(record.id);
      await recordsState.refresh();
      setToast(t("Record restored."));
    } catch (caughtError) {
      setToast(caughtError?.message || t("Could not restore this record. Please try again."));
    }
  }

  async function resetPassword(record) {
    try {
      const response = page === "Students"
        ? await resetStudentPassword(record.id)
        : await resetTrainerPassword(record.id);
      const data = response?.data ?? response;
      setCredentials({
        loginId: data.loginId || record.loginId || record.prn || "",
        temporaryPassword: data.temporaryPassword,
      });
    } catch (caughtError) {
      setToast(caughtError?.message || t("Could not reset this password. Please try again."));
    }
  }

  function closeCredentials() {
    setCredentials(null);
    if (navigateAfterCredentials) {
      setNavigateAfterCredentials(false);
      navigateToPage("Students");
    }
  }

  function exportReport() {
    window.print();
    setToast(t("Print dialog opened — choose Save as PDF to export your report."));
  }

  if (error) return <div className="content-area">
    <div className="form-error" role="alert">
      {t("Could not load records. Please try again.")}
      <button
        type="button"
        className="button button-outline"
        onClick={() => {
          if (feeSummaryError) setFeeSummaryRetry((attempt) => attempt + 1);
          return Promise.all([recordsState.refresh(), ...dependencies.map((state) => state.refresh())]);
        }}
      >
        {t("Retry")}
      </button>
    </div>
  </div>;
  if (loading) return <div className="content-area" role="status">{t("Loading...")}</div>;

  return <>
    <DataPage
      page={page}
      canWrite={writable}
      records={page === "Students" && user.role === "admin"
        ? records.map((record) => ({
          ...record,
          feeStatus: feeSummaries[record.id]?.feeStatus || "—",
        }))
        : records}
      total={total}
      summaryRecords={unfilteredData}
      summary={summary}
      user={user}
      students={students}
      batches={batches}
      trainers={trainers}
      filter={filter}
      setFilter={setFilter}
      currentPage={currentPage}
      setCurrentPage={setCurrentPage}
      pageSize={pageSize}
      serverSide
      search={search}
      setSearch={setSearch}
      showArchived={archiveable && user.role === "admin" ? showArchived : undefined}
      onToggleArchived={archiveable && user.role === "admin" ? setShowArchived : undefined}
      onAdd={() => setRecordModal({ record: null })}
      onEdit={(record) => setRecordModal({ record })}
      onDelete={deleteRecord}
      onApprove={page === "Admissions" ? (record) => approveRecord(record) : undefined}
      onRestore={restoreRecord}
      onResetPassword={["Students", "Teachers & Trainers"].includes(page) ? resetPassword : undefined}
      onAction={() => setRecordModal({ record: null })}
      onExport={exportReport}
      onView={(student) => navigate(`/students/${student.id}`)}
      onViewStudent={(studentId) => navigate(`/students/${studentId}`)}
      onCourse={(course) => setCourseOverview(course)}
      onReceipt={() => {}}
      locale={locale}
    />
    {recordModal && writable && (page === "Examinations"
      ? <ExaminationModal
        record={recordModal.record}
        batches={batches}
        onClose={() => setRecordModal(null)}
        onSave={saveRecord}
        locale={locale}
      />
      : <RecordModal
        page={page}
        record={recordModal.record}
        students={students}
        batches={batches}
        trainers={trainers}
        courses={courses}
        canForce={user.role === "admin"}
        onClose={() => setRecordModal(null)}
        onSave={saveRecord}
        locale={locale}
      />)}
    {courseOverview && <CourseStudentsModal
      course={courseOverview}
      students={students}
      onClose={() => setCourseOverview(null)}
      locale={locale}
    />}
    {credentials && <CredentialsModal credentials={credentials} onClose={closeCredentials} locale={locale} />}
    {approvalConflict && <div
      className="modal-backdrop"
      onMouseDown={(event) => event.target === event.currentTarget && setApprovalConflict(null)}
    >
      <section className="record-modal" role="dialog" aria-modal="true" aria-labelledby="admission-duplicate-heading">
        <div className="modal-heading">
          <div><span className="modal-kicker">{t("POSSIBLE DUPLICATE")}</span><h2 id="admission-duplicate-heading">{t("Possible duplicate student")}</h2></div>
        </div>
        <p>{t(approvalConflict.error.message)} ({approvalConflict.error.details.possibleDuplicateStudentId})</p>
        <div className="modal-footer">
          <button type="button" className="button button-outline" onClick={() => setApprovalConflict(null)}>{t("Cancel")}</button>
          <button type="button" className="button button-dark" onClick={() => approveRecord(approvalConflict.record, true)}>{t("Create anyway")}</button>
        </div>
      </section>
    </div>}
  </>;
}
