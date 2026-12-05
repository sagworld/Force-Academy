import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { roleWritePages } from "../../../shared/constants/index.js";
import { translate } from "../../../shared/i18n/index.js";
import { prnForRecord } from "../../../shared/utils/index.js";
import { deleteNoteFile, saveNoteFile } from "../../../shared/storage/index.js";
import { useAuth } from "../../../app/providers/AuthContext.jsx";
import { useUI } from "../../../app/providers/UIContext.jsx";
import useCollection from "../../../shared/hooks/useCollection.js";
import usePageNavigation from "../../../shared/hooks/usePageNavigation.js";
import { useStudent, CourseStudentsModal } from "../../students/index.js";
import { useAdmission, saveAdmissionRecord } from "../../admissions/index.js";
import { useBatch } from "../../batches/index.js";
import { useTrainer } from "../../trainers/index.js";
import { ExaminationModal } from "../../examinations/index.js";
import { DataPage } from "./DataPage.jsx";
import { RecordModal } from "./RecordModal.jsx";

export default function FeatureCrudPage({ page, service }) {
  const { user } = useAuth();
  const { locale, search, setSearch, setToast } = useUI();
  const navigate = useNavigate();
  const navigateToPage = usePageNavigation();
  const t = (value) => translate(locale, value);
  const { data: records, loading, error } = useCollection(service, user);
  const { data: students } = useStudent(user);
  const { data: admissions } = useAdmission(user);
  const { data: batches } = useBatch(user);
  const { data: trainers } = useTrainer(user);
  const [recordModal, setRecordModal] = useState(null);
  const [courseOverview, setCourseOverview] = useState(null);
  const writable = roleWritePages[user.role]?.includes(page);

  async function saveRecord(record) {
    if (!writable) {
      setToast(t("You do not have permission to change this record."));
      return;
    }

    try {
      if (page === "Admissions") {
        await saveAdmissionRecord(record, recordModal.record?.id);
        setRecordModal(null);
        if (record.status?.toLowerCase() === "approved") {
          setToast(t("Application approved and moved to Student directory."));
          navigateToPage("Students");
        } else {
          setToast(t(recordModal.record ? "Record updated successfully." : "New record added successfully."));
        }
        return;
      }

      let savedRecord = record;
      if (page === "Notes") {
        const { noteFile, ...noteRecord } = record;
        if (noteFile) await saveNoteFile(record.attachment.id, noteFile);
        savedRecord = noteRecord;
      }

      if (page === "Students" && !recordModal.record) {
        savedRecord = { ...savedRecord, prn: prnForRecord({ students, admissions }, savedRecord) };
      }

      if (recordModal.record) await service.update(recordModal.record.id, savedRecord);
      else await service.create(savedRecord);
      setRecordModal(null);
      setToast(t(recordModal.record ? "Record updated successfully." : "New record added successfully."));
    } catch (caughtError) {
      console.error(`Could not save ${page.toLowerCase()} record.`, caughtError);
      setToast(t("Could not save this record. Please try again."));
    }
  }

  async function deleteRecord(record) {
    if (!writable) {
      setToast(t("You do not have permission to change this record."));
      return;
    }
    if (!window.confirm(`${t("Delete")} "${record.name}"? ${t("This action cannot be undone.")}`)) return;
    if (page === "Notes" && record.attachment?.id) {
      try {
        await deleteNoteFile(record.attachment.id);
      } catch (caughtError) {
        console.error("Could not delete the notes file on this device.", caughtError);
        setToast(t("Could not delete the notes file on this device."));
        return;
      }
    }
    try {
      await service.remove(record.id);
      setToast(t("Record deleted."));
    } catch (caughtError) {
      console.error(`Could not delete ${page.toLowerCase()} record.`, caughtError);
      setToast(t("Could not delete this record. Please try again."));
    }
  }

  function exportReport() {
    window.print();
    setToast(t("Print dialog opened — choose Save as PDF to export your report."));
  }

  if (error) return <div className="content-area"><div className="form-error" role="alert">{t("Could not load records. Please try again.")}</div></div>;
  if (loading) return <div className="content-area" aria-live="polite">{t("Loading...")}</div>;

  return <>
    <DataPage
      page={page}
      records={records}
      search={search}
      setSearch={setSearch}
      onAdd={() => setRecordModal({ record: null })}
      onEdit={(record) => setRecordModal({ record })}
      onDelete={deleteRecord}
      onAction={() => setRecordModal({ record: null })}
      onExport={exportReport}
      onView={(student) => navigate(`/students/${student.id}`)}
      onCourse={setCourseOverview}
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
        prnRecords={{ students, admissions }}
        suggestedPrn={["Admissions", "Students"].includes(page) ? prnForRecord({ students, admissions }, {}) : ""}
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
  </>;
}
