import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../../app/providers/AuthContext.jsx";
import { useUI } from "../../../app/providers/UIContext.jsx";
import { translate } from "../../../shared/i18n/index.js";
import { formatFeeAmount } from "../../../shared/utils/fees.js";
import { downloadFeeReceipt } from "../../../shared/utils/fees.js";
import { useBatch } from "../../batches/index.js";
import { useStudent } from "../../students/index.js";
import {
  createPayment, getFeeOverview, getFeeSummary, getPaymentReceiptData,
  markPaymentPaid, setStudentFee, updatePayment, voidPayment, usePayment,
} from "../index.js";
import { AdminFeeManagement, StudentFeesPayments } from "../index.js";
import { useAcademyProfile, updateAcademyProfile } from "../../academy-profile/index.js";
import { uploadFile } from "../../../services/fileService.js";

export default function FeesPage() {
  const { user } = useAuth();
  const { locale, search, setSearch, setToast } = useUI();
  const navigate = useNavigate();
  const t = (value) => translate(locale, value);
  const [batchId, setBatchId] = useState("");
  const [feeStatus, setFeeStatus] = useState("All students");
  const [currentPage, setCurrentPage] = useState(1);
  const [overview, setOverview] = useState([]);
  const [overviewTotal, setOverviewTotal] = useState(0);
  const [overviewLoading, setOverviewLoading] = useState(user.role === "admin");
  const [overviewError, setOverviewError] = useState(null);
  const [reloadId, setReloadId] = useState(0);
  const [summary, setSummary] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(user.role === "student");
  const [summaryError, setSummaryError] = useState(null);
  const batchesState = useBatch(user, { page: 1, pageSize: 100 });
  const studentsState = useStudent(user, { page: 1, pageSize: 100 });
  const profileState = useAcademyProfile(user);
  const academyProfile = profileState.data[0] ?? null;
  const paymentsState = usePayment(user, {
    page: 1,
    pageSize: 100,
    sort: "createdAt:desc",
  });
  const overviewQuery = useMemo(() => ({
    search,
    batchId,
    feeStatus: feeStatus === "All students" ? "" : feeStatus,
    page: currentPage,
    pageSize: 10,
    sort: "name:asc",
  }), [search, batchId, feeStatus, currentPage]);
  const queryKey = JSON.stringify(overviewQuery);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, batchId, feeStatus]);

  useEffect(() => {
    if (user.role !== "admin") return undefined;
    let active = true;
    setOverviewLoading(true);
    setOverviewError(null);
    getFeeOverview(overviewQuery)
      .then((result) => {
        if (!active) return;
        setOverview(result.data);
        setOverviewTotal(result.total);
      })
      .catch((error) => {
        if (active) setOverviewError(error);
      })
      .finally(() => {
        if (active) setOverviewLoading(false);
      });
    return () => { active = false; };
  }, [user.role, queryKey, reloadId]);

  useEffect(() => {
    if (user.role !== "student" || !user.studentId) {
      setSummaryLoading(false);
      return undefined;
    }
    let active = true;
    setSummaryLoading(true);
    setSummaryError(null);
    getFeeSummary(user.studentId)
      .then((result) => {
        if (active) setSummary(result);
      })
      .catch((error) => {
        if (active) setSummaryError(error);
      })
      .finally(() => {
        if (active) setSummaryLoading(false);
      });
    return () => { active = false; };
  }, [user.role, user.studentId, reloadId]);

  function refreshData() {
    setReloadId((current) => current + 1);
    paymentsState.refresh();
  }

  async function handleSaveFee(studentId, amount) {
    const result = await setStudentFee(studentId, amount);
    setToast(t("Student fee saved."));
    setReloadId((current) => current + 1);
    return result;
  }

  async function handleFeeQrUpload(file) {
    if (!academyProfile) throw new Error(t("Academy profile is unavailable."));
    const uploaded = await uploadFile(file, "fee_qr");
    await updateAcademyProfile(academyProfile.id, {
      ...academyProfile,
      feeQrFileId: uploaded.id,
    });
    await profileState.refresh();
    setToast(t("Payment QR updated."));
  }

  async function handleFeeQrClear() {
    if (!academyProfile) throw new Error(t("Academy profile is unavailable."));
    await updateAcademyProfile(academyProfile.id, {
      ...academyProfile,
      feeQrFileId: null,
    });
    await profileState.refresh();
    setToast(t("Payment QR removed."));
  }

  async function handleSavePayment(values, idempotencyKey, existingRecord) {
    const payment = existingRecord
      ? await updatePayment(existingRecord.id, values)
      : await createPayment(values, idempotencyKey);
    setToast(existingRecord ? t("Payment updated.") : t("Payment saved."));
    if (!existingRecord && payment.status === "Paid" && payment.overpaidAmount > 0) {
      setToast(`${t("Overpayment reminder")}: ${formatFeeAmount(payment.overpaidAmount)}.`);
    }
    refreshData();
    return payment;
  }

  async function handleMarkPaid(id, values) {
    try {
      await markPaymentPaid(id, values);
      setToast(t("Payment marked paid."));
      refreshData();
    } catch (error) {
      setToast(error?.message || t("Could not mark payment as paid."));
      throw error;
    }
  }

  async function handleVoidPayment(id, reason) {
    await voidPayment(id, reason);
    setToast(t("Payment voided."));
    refreshData();
  }

  async function downloadReceipt(payment) {
    try {
      const receipt = await getPaymentReceiptData(payment);
      await downloadFeeReceipt(receipt);
    } catch (caughtError) {
      console.error("Could not generate fee receipt PDF.", caughtError);
      setToast(t("The receipt PDF could not be generated."));
    }
  }

  if (paymentsState.error || overviewError || summaryError || batchesState.error || studentsState.error || profileState.error) {
    return <div className="content-area"><div className="form-error" role="alert">{t("Could not load fee records. Please try again.")}</div></div>;
  }
  if (paymentsState.loading || overviewLoading || summaryLoading || batchesState.loading || studentsState.loading || profileState.loading) {
    return <div className="content-area" role="status">{t("Loading...")}</div>;
  }

  if (user.role === "student") {
    return <StudentFeesPayments
      summary={summary}
      payments={paymentsState.data}
      feeQrUrl={academyProfile?.feeQr || ""}
      onReceipt={downloadReceipt}
      locale={locale}
    />;
  }

  return <div className="fees-page">
    <AdminFeeManagement
      overview={overview}
      payments={paymentsState.data}
      batches={batchesState.data}
      students={studentsState.data}
      search={search}
      onSearch={setSearch}
      batchId={batchId}
      onBatchChange={setBatchId}
      feeStatus={feeStatus}
      onFeeStatusChange={setFeeStatus}
      page={currentPage}
      total={overviewTotal}
      onPageChange={setCurrentPage}
      onSaveFee={handleSaveFee}
      feeQrUrl={academyProfile?.feeQr || ""}
      onUploadFeeQr={handleFeeQrUpload}
      onClearFeeQr={handleFeeQrClear}
      onSavePayment={handleSavePayment}
      onMarkPaid={handleMarkPaid}
      onVoidPayment={handleVoidPayment}
      onReceipt={downloadReceipt}
      onViewStudent={(studentId) => navigate(`/students/${studentId}`)}
      locale={locale}
    />
  </div>;
}
