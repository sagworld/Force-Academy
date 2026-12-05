import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../../app/providers/AuthContext.jsx";
import { useUI } from "../../../app/providers/UIContext.jsx";
import { roleWritePages } from "../../../shared/constants/index.js";
import { translate } from "../../../shared/i18n/index.js";
import { downloadFeeReceipt } from "../../../shared/utils/fees.js";
import { useAcademyProfile } from "../../academy-profile/index.js";
import { useBatch } from "../../batches/index.js";
import { useStudent } from "../../students/index.js";
import { useTrainer } from "../../trainers/index.js";
import { DataPage } from "../../records/index.js";
import { RecordModal } from "../../records/index.js";
import {
  deletePayment, getPaymentReceiptData, savePaymentRecord, setFeeQrCode,
  setStudentFee, useFeeSettings, usePayment,
} from "../index.js";
import { AdminFeeManagement, StudentFeesPayments } from "../index.js";

export default function FeesPage() {
  const { user } = useAuth();
  const { locale, search, setSearch, setToast } = useUI();
  const navigate = useNavigate();
  const t = (value) => translate(locale, value);
  const { data: profiles } = useAcademyProfile(user);
  const { data: batches } = useBatch(user);
  const { data: trainers } = useTrainer(user);
  const { data: students } = useStudent(user);
  const { data: payments, loading, error } = usePayment(user);
  const { studentFees, feeQrCode } = useFeeSettings(user);
  const [recordModal, setRecordModal] = useState(null);
  const writable = roleWritePages[user.role]?.includes("Fees & Payments");
  const profileName = profiles[0]?.name?.trim() || "Veer Defence Academy";

  async function downloadReceipt(payment) {
    const { student, pending } = getPaymentReceiptData(payment);
    try {
      await downloadFeeReceipt(payment, student, profileName, pending);
    } catch (caughtError) {
      console.error("Could not generate fee receipt PDF.", caughtError);
      setToast(t("The receipt PDF could not be generated."));
    }
  }

  async function saveRecord(record) {
    if (!writable) return;
    try {
      const { payment, student, pendingFees } = await savePaymentRecord(record, recordModal.record?.id);
      setRecordModal(null);
      setToast(t(recordModal.record ? "Record updated successfully." : "New record added successfully."));
      if (payment.status?.toLowerCase() === "paid") {
        try {
          await downloadFeeReceipt(payment, student, profileName, pendingFees);
        } catch (caughtError) {
          console.error("Could not generate fee receipt PDF.", caughtError);
          setToast(t("Payment saved, but the receipt PDF could not be generated."));
        }
      }
    } catch (caughtError) {
      console.error("Could not save the payment record.", caughtError);
      setToast(t("Could not save this record. Please try again."));
    }
  }

  async function deleteRecord(payment) {
    if (!window.confirm(`${t("Delete")} "${payment.name}"? ${t("This action cannot be undone.")}`)) return;
    try {
      await deletePayment(payment.id);
      setToast(t("Record deleted."));
    } catch (caughtError) {
      console.error("Could not delete the payment record.", caughtError);
      setToast(t("Could not delete this record. Please try again."));
    }
  }

  async function handleSaveFee(studentId, amount) {
    try {
      await setStudentFee(studentId, amount);
      setToast(t("Student fee saved."));
    } catch (caughtError) {
      console.error("Could not save the student fee.", caughtError);
      setToast(t("Could not save this record. Please try again."));
    }
  }

  async function handleSaveQr(qrCode) {
    try {
      await setFeeQrCode(qrCode);
      setToast(t(qrCode ? "Payment QR uploaded." : "Payment QR removed."));
    } catch (caughtError) {
      console.error("Could not save the payment QR.", caughtError);
      setToast(t("Could not save this record. Please try again."));
    }
  }

  function exportReport() {
    window.print();
    setToast(t("Print dialog opened — choose Save as PDF to export your report."));
  }

  if (user.role === "student") {
    return <StudentFeesPayments
      user={user}
      students={students}
      payments={payments}
      studentFees={studentFees}
      feeQrCode={feeQrCode}
      onReceipt={downloadReceipt}
      locale={locale}
    />;
  }

  if (error) return <div className="form-error" role="alert">{t("Could not load records. Please try again.")}</div>;
  if (loading) return <div aria-live="polite">{t("Loading...")}</div>;

  return <>
    <div className="fees-page">
      <AdminFeeManagement
        students={students}
        payments={payments}
        studentFees={studentFees}
        feeQrCode={feeQrCode}
        onSaveFee={handleSaveFee}
        onSaveQr={handleSaveQr}
        locale={locale}
      />
      <DataPage
        page="Fees & Payments"
        records={payments}
        search={search}
        setSearch={setSearch}
        onAdd={() => setRecordModal({ record: null })}
        onEdit={(record) => setRecordModal({ record })}
        onDelete={deleteRecord}
        onAction={() => setRecordModal({ record: null })}
        onExport={exportReport}
        onView={(student) => navigate(`/students/${student.id}`)}
        onReceipt={downloadReceipt}
        locale={locale}
      />
    </div>
    {recordModal && writable && <RecordModal
      page="Fees & Payments"
      record={recordModal.record}
      students={students}
      batches={batches}
      trainers={trainers}
      prnRecords={{ students, admissions: [] }}
      suggestedPrn=""
      onClose={() => setRecordModal(null)}
      onSave={saveRecord}
      locale={locale}
    />}
  </>;
}
