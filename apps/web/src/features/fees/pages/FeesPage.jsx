import { useEffect, useState } from "react";
import { useAuth } from "../../../app/providers/AuthContext.jsx";
import { useUI } from "../../../app/providers/UIContext.jsx";
import { translate } from "../../../shared/i18n/index.js";
import { formatFeeAmount } from "../../../shared/utils/fees.js";
import { downloadFeeReceipt } from "../../../shared/utils/fees.js";
import { useStudent } from "../../students/index.js";
import { updateCourse, useCourse } from "../../courses/index.js";
import {
  createPayment, getFeeSummary, getPaymentReceiptData, getStudentFeePlan,
  markPaymentPaid, updatePayment, voidPayment, usePayment,
} from "../index.js";
import { AdminFeeManagement, StudentFeesPayments } from "../index.js";

export default function FeesPage() {
  const { user } = useAuth();
  const { locale, setToast } = useUI();
  const t = (value) => translate(locale, value);
  const [reloadId, setReloadId] = useState(0);
  const [summary, setSummary] = useState(null);
  const [studentPlan, setStudentPlan] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(user.role === "student");
  const [summaryError, setSummaryError] = useState(null);
  const studentsState = useStudent(user, { page: 1, pageSize: 100 });
  const coursesState = useCourse(user, { page: 1, pageSize: 100 });
  const paymentsState = usePayment(user, {
    page: 1,
    pageSize: 100,
    sort: "createdAt:desc",
  });
  useEffect(() => {
    if (user.role !== "student" || !user.studentId) {
      setSummaryLoading(false);
      return undefined;
    }
    let active = true;
    setSummaryLoading(true);
    setSummaryError(null);
    Promise.all([getFeeSummary(user.studentId), getStudentFeePlan(user.studentId)])
      .then(([result, plan]) => {
        if (active) setSummary(result);
        if (active) setStudentPlan(plan);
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

  async function handleSaveCourseFee(course, feeAmount) {
    await updateCourse(course.id, {
      name: course.name,
      status: course.status,
      feeAmount,
    });
    await coursesState.refresh();
    setToast(t("Course fee saved."));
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

  if (paymentsState.error || summaryError || studentsState.error || (user.role === "admin" && coursesState.error)) {
    return <div className="content-area"><div className="form-error" role="alert">{t("Could not load fee records. Please try again.")}</div></div>;
  }
  if (paymentsState.loading || summaryLoading || studentsState.loading || (user.role === "admin" && coursesState.loading)) {
    return <div className="content-area" role="status">{t("Loading...")}</div>;
  }

  if (user.role === "student") {
    return <StudentFeesPayments
      summary={summary}
      feePlan={studentPlan}
      payments={paymentsState.data}
      onReceipt={downloadReceipt}
      locale={locale}
    />;
  }

  return <div className="fees-page">
    <AdminFeeManagement
      payments={paymentsState.data}
      students={studentsState.data}
      courses={coursesState.data}
      onSaveCourseFee={handleSaveCourseFee}
      onRefresh={refreshData}
      onSavePayment={handleSavePayment}
      onMarkPaid={handleMarkPaid}
      onVoidPayment={handleVoidPayment}
      onReceipt={downloadReceipt}
      locale={locale}
    />
  </div>;
}
