import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { roleWritePages } from "../../../shared/constants/index.js";
import { translate } from "../../../shared/i18n/index.js";
import { useAuth } from "../../../app/providers/AuthContext.jsx";
import { useUI } from "../../../app/providers/UIContext.jsx";
import useCollection from "../../../shared/hooks/useCollection.js";
import usePageNavigation from "../../../shared/hooks/usePageNavigation.js";
import {
  useStudent,
  StudentOverviewModal,
  StudentAttendanceModal,
  CourseStudentsModal,
  resetStudentPassword,
  downloadStudentProgressReport,
} from "../../students/index.js";
import { approveAdmission, getAdmissionById, unapproveAdmission } from "../../admissions/index.js";
import { useBatch } from "../../batches/index.js";
import { useTrainer, resetTrainerPassword } from "../../trainers/index.js";
import { useCourse } from "../../courses/index.js";
import { ExaminationModal } from "../../examinations/index.js";
import { DataPage } from "./DataPage.jsx";
import { RecordModal } from "./RecordModal.jsx";
import { CredentialsModal } from "./CredentialsModal.jsx";
import { istDateKey } from "../../../../../../shared/dates.js";

const LOOKUP_QUERY = { page: 1, pageSize: 100 };
const API_BACKED_PAGES = new Set([
  "Courses", "Students", "Teachers & Trainers", "Batches & Classes",
  "Notice Board", "Ground Management", "Timetable", "Admissions",
]);
const ARCHIVABLE_PAGES = new Set(["Courses", "Students", "Teachers & Trainers", "Batches & Classes"]);

export default function FeatureCrudPage({ page, service, CreateFlow, academyProfile }) {
  const { user } = useAuth();
  const { locale, search, setSearch, setToast } = useUI();
  const navigate = useNavigate();
  const navigateToPage = usePageNavigation();
  const t = (value) => translate(locale, value);
  const [filter, setFilter] = useState("All records");
  const [currentPage, setCurrentPage] = useState(1);
  const [showArchived, setShowArchived] = useState(false);
  const currentReportMonth = istDateKey(new Date()).slice(0, 7);
  const [reportMonth, setReportMonth] = useState(currentReportMonth);
  const [recordModal, setRecordModal] = useState(null);
  const [createFlowOpen, setCreateFlowOpen] = useState(false);
  const [printApplication, setPrintApplication] = useState(null);
  const [printingAdmissionId, setPrintingAdmissionId] = useState(null);
  const [downloadingProgressId, setDownloadingProgressId] = useState(null);
  const [processingAdmissionId, setProcessingAdmissionId] = useState(null);
  const [approvalConflict, setApprovalConflict] = useState(null);
  const [courseOverview, setCourseOverview] = useState(null);
  const [studentOverview, setStudentOverview] = useState(null);
  const [attendanceStudent, setAttendanceStudent] = useState(null);
  const [credentials, setCredentials] = useState(null);
  const [navigateAfterCredentials, setNavigateAfterCredentials] = useState(false);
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
  const dependencies = [studentsState, batchesState, trainersState, coursesState];
  const loading = recordsState.loading || dependencies.some((state) => state.loading);
  const error = recordsState.error || dependencies.find((state) => state.error)?.error;
  const createOnlyNotice = page === "Notice Board" && user.role === "teacher";
  const writable = apiBacked
    ? user.role === "admin"
    : roleWritePages[user.role]?.includes(page);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, filter, showArchived]);

  async function saveRecord(record, options = {}) {
    if (!writable && !(createOnlyNotice && !recordModal.record)) {
      setToast(t("You do not have permission to change this record."));
      return;
    }

    try {
      if (page === "Admissions" && record.status === "Approved" && recordModal.record) {
        const updated = await service.update(recordModal.record.id, {
          ...record,
          status: "Reviewing",
        }, options);
        try {
          await approveRecord(updated, false, true);
          setRecordModal(null);
        } catch (approveError) {
          setRecordModal({ record: updated });
          await recordsState.refresh();
          throw approveError;
        }
        return;
      }
      const saved = recordModal.record
        ? await service.update(recordModal.record.id, record, options)
        : await service.create(record, options);
      setRecordModal(null);
      await Promise.all([
        recordsState.refresh(),
        ...(page === "Teachers & Trainers" ? [batchesState.refresh()] : []),
      ]);
      if (saved?.credentials) setCredentials(saved.credentials);
      setToast(t(recordModal.record ? "Record updated successfully." : "New record added successfully."));
    } catch (caughtError) {
      if (apiBacked) throw caughtError;
      setToast(t("Could not save this record. Please try again."));
    }
  }

  async function saveFromCreateFlow(record) {
    if (!writable) throw new Error(t("You do not have permission to change this record."));
    const saved = await service.create(record);
    await recordsState.refresh();
    setToast(t("New application added successfully."));
    return saved;
  }

  async function approveRecord(record, force = false, throwOnError = false) {
    setProcessingAdmissionId(record.id);
    try {
      const result = await approveAdmission(record.id, { force });
      setApprovalConflict(null);
      await Promise.all([recordsState.refresh(), studentsState.refresh()]);
      if (result?.credentials) {
        setToast(t("Application approved and moved to Student directory."));
        setCredentials(result.credentials);
        setNavigateAfterCredentials(true);
      } else {
        setToast(t("Student already created"));
      }
      return true;
    } catch (caughtError) {
      if (!force && caughtError?.status === 409
        && caughtError?.details?.possibleDuplicateStudentId) {
        await recordsState.refresh();
        setApprovalConflict({ record, error: caughtError });
        return false;
      }
      if (throwOnError) throw caughtError;
      setToast(caughtError?.message || t("Could not approve this application. Please try again."));
      return false;
    } finally {
      setProcessingAdmissionId(null);
    }
  }

  async function unapproveRecord(record) {
    setProcessingAdmissionId(record.id);
    try {
      await unapproveAdmission(record.id);
      setFilter("All records");
      setToast(t("Application returned to review; student account archived."));
    } catch (caughtError) {
      setToast(caughtError?.message || t("Could not unapprove this application. Please try again."));
    } finally {
      setProcessingAdmissionId(null);
    }
  }

  async function openAdmissionPrint(record) {
    setPrintingAdmissionId(record.id);
    try {
      const application = await getAdmissionById(record.id, { user });
      if (!application) throw new Error(t("Could not load this application for printing."));
      setPrintApplication(application);
    } catch (caughtError) {
      setToast(caughtError?.message || t("Could not load this application for printing."));
    } finally {
      setPrintingAdmissionId(null);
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

  async function downloadProgressReport(student, month) {
    if (!month) {
      setToast(t("Please select a month for the progress report."));
      return;
    }
    setDownloadingProgressId(student.id);
    try {
      await downloadStudentProgressReport(student, user, academyProfile, month);
      setToast(t("Student progress PDF downloaded."));
    } catch (caughtError) {
      console.error("Could not download student progress PDF.", caughtError);
      setToast(caughtError?.message || t("Could not download student progress PDF."));
    } finally {
      setDownloadingProgressId(null);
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
        onClick={() => Promise.all([recordsState.refresh(), ...dependencies.map((state) => state.refresh())])}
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
      canAdd={writable || createOnlyNotice}
      records={records}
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
      showArchived={archiveable && page !== "Teachers & Trainers" && user.role === "admin" ? showArchived : undefined}
      onToggleArchived={archiveable && !["Students", "Teachers & Trainers"].includes(page) && user.role === "admin" ? setShowArchived : undefined}
      isArchivable={archiveable}
      onAdd={() => CreateFlow
        ? setCreateFlowOpen(true)
        : setRecordModal({ record: null })}
      onEdit={(record) => setRecordModal({ record })}
      onDelete={deleteRecord}
      onApprove={page === "Admissions" ? (record) => approveRecord(record) : undefined}
      onUnapprove={page === "Admissions" ? unapproveRecord : undefined}
      processingAdmissionId={processingAdmissionId}
      onPrint={page === "Admissions" ? openAdmissionPrint : undefined}
      printingAdmissionId={printingAdmissionId}
      onRestore={restoreRecord}
      onResetPassword={["Students", "Teachers & Trainers"].includes(page) ? resetPassword : undefined}
      onAction={() => setRecordModal({ record: null })}
      onExport={exportReport}
      onView={(student) => setStudentOverview({ student, tab: "basic" })}
      onViewAcademic={(student) => setStudentOverview({ student, tab: "academic" })}
      onViewAttendance={(student) => setAttendanceStudent(student)}
      onDownloadProgress={page === "Students" ? downloadProgressReport : undefined}
      downloadingProgressId={downloadingProgressId}
      reportMonth={page === "Students" ? reportMonth : undefined}
      onReportMonthChange={page === "Students" ? setReportMonth : undefined}
      maxReportMonth={page === "Students" ? currentReportMonth : undefined}
      onViewStudent={(studentId) => navigate(`/students/${studentId}`)}
      onCourse={(course) => setCourseOverview(course)}
      onReceipt={() => {}}
      locale={locale}
    />
    {CreateFlow && writable && (createFlowOpen || printApplication) && <CreateFlow
      courses={courses}
      batches={batches}
      academyProfile={academyProfile}
      initialApplication={printApplication}
      onClose={() => {
        setCreateFlowOpen(false);
        setPrintApplication(null);
      }}
      onSave={saveFromCreateFlow}
      locale={locale}
    />}
    {recordModal && (writable || createOnlyNotice) && (page === "Examinations"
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
        user={user}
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
    {studentOverview && <StudentOverviewModal
      student={studentOverview.student}
      initialTab={studentOverview.tab}
      user={user}
      onClose={() => setStudentOverview(null)}
      locale={locale}
    />}
    {attendanceStudent && <StudentAttendanceModal
      student={attendanceStudent}
      onClose={() => setAttendanceStudent(null)}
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
