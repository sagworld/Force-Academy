import { useEffect, useState } from "react";
import { Check, X } from "lucide-react";
import { navigation, rolePages, roleWritePages, resourceForPage } from "../shared/constants/app.js";
import { translate } from "../shared/i18n/index.js";
import { attendanceDateKey } from "../shared/utils/date.js";
import { prnForRecord } from "../shared/utils/prnUtils.js";
import { parseFeeAmount, paymentBelongsToStudent, makeReceiptNumber, downloadFeeReceipt } from "../shared/utils/fees.js";
import { initialData } from "../shared/storage/mockData.js";
import { readData, writeData } from "../shared/storage/localStore.js";
import { saveNoteFile, deleteNoteFile } from "../shared/storage/noteFiles.js";
import { useAuth } from "./providers/AuthContext.jsx";
import { useUI } from "./providers/UIContext.jsx";
import AppLayout from "../shared/components/layout/AppLayout.jsx";
import Header from "../shared/components/layout/Header.jsx";
import Sidebar from "../shared/components/layout/Sidebar.jsx";
import { DataPage, RecordModal } from "../features/records/index.js";
import { Dashboard, TeacherDashboard, StudentDashboard } from "../features/dashboard/index.js";
import { StudentOverviewModal, CourseStudentsModal } from "../features/students/index.js";
import { saveAdmissionRecord } from "../features/admissions/index.js";
import { Login, PasswordChangeModal } from "../features/auth/index.js";
import { GroundManagement } from "../features/ground-management/index.js";
import { ClassAttendance } from "../features/attendance/index.js";
import { StudentReadOnlyPage, ExaminationModal } from "../features/examinations/index.js";
import { StudentFeesPayments, AdminFeeManagement } from "../features/fees/index.js";































































function App() {
  const [data, setData] = useState(readData);
  const { user, loginUser, logoutUser } = useAuth();
  const {
    locale, setLocale, search, setSearch, sidebarOpen, setSidebarOpen,
    collapsed, setCollapsed, mobileSearchOpen, setMobileSearchOpen,
    recordModal, setRecordModal, studentOverview, setStudentOverview,
    courseOverview, setCourseOverview, toast, setToast, passwordModal,
    setPasswordModal,
  } = useUI();
  const [activePage, setActivePage] = useState("Dashboard");
  const t = (value) => translate(locale, value);
  const resourceKey = resourceForPage[activePage];
  const teacherBatchNames = new Set((data.batches || []).filter((batch) => batch.trainer === user?.name).map((batch) => batch.name));
  const records = resourceKey
    ? (data[resourceKey] || []).filter((record) => user?.role !== "teacher"
      || (activePage === "Timetable" && teacherBatchNames.has(record.batch))
      || (activePage === "Results & Rankings" && teacherBatchNames.has(record.batch))
      || !["Timetable", "Results & Rankings"].includes(activePage))
    : [];
  const academyProfile = data.profile?.[0] || initialData.profile[0];
  const academyName = academyProfile.name?.trim() || "Veer Defence Academy";
  const academyLogo = academyProfile.logo || "";
  const academyEmail = academyProfile.email || "hello@veeracademy.in";

  useEffect(() => {
    try {
      writeData(data);
    } catch (error) {
      if (error?.name === "QuotaExceededError" || error?.name === "NS_ERROR_DOM_QUOTA_REACHED") {
        setToast(t("Not enough device storage to save this file. Remove older attachments or upload a smaller file, then save again."));
        return;
      }
      throw error;
    }
  }, [data]);
  useEffect(() => { document.title = `${academyName} · Management Portal`; }, [academyName]);
  useEffect(() => { if (!toast) return undefined; const timer = window.setTimeout(() => setToast(""), 3200); return () => window.clearTimeout(timer); }, [toast]);
  useEffect(() => {
    const closeMobileUi = (event) => {
      if (event.key === "Escape") {
        setSidebarOpen(false);
        setMobileSearchOpen(false);
      }
    };
    const closeOnDesktop = () => {
      if (window.innerWidth > 820) {
        setSidebarOpen(false);
        setMobileSearchOpen(false);
      }
    };
    window.addEventListener("keydown", closeMobileUi);
    window.addEventListener("resize", closeOnDesktop);
    return () => {
      window.removeEventListener("keydown", closeMobileUi);
      window.removeEventListener("resize", closeOnDesktop);
    };
  }, []);
  useEffect(() => {
    document.body.classList.toggle("mobile-ui-open", sidebarOpen || mobileSearchOpen);
    return () => document.body.classList.remove("mobile-ui-open");
  }, [sidebarOpen, mobileSearchOpen]);

  function changePassword(role, username, currentPassword, nextPassword) {
    if (role === "admin") {
      if ((data.accounts?.adminPassword || "Admin@123") !== currentPassword) return false;
      setData((current) => ({ ...current, accounts: { ...current.accounts, adminPassword: nextPassword } }));
      setToast(t("Password changed successfully."));
      return true;
    }
    if (role === "teacher") {
      const trainer = (data.trainers || []).find((item) => item.name?.trim().toLowerCase() === String(username).trim().toLowerCase());
      if (!trainer || currentPassword !== (trainer.password || trainer.name)) return false;
      setData((current) => ({ ...current, trainers: (current.trainers || []).map((item) => item.id === trainer.id ? { ...item, password: nextPassword } : item) }));
      setToast(t("Password changed successfully."));
      return true;
    }
    const student = (data.students || []).find((item) => String(item.prn || "").trim().toLowerCase() === String(username).trim().toLowerCase());
    if (!student || currentPassword !== (student.password || String(student.prn || ""))) return false;
    setData((current) => {
      return { ...current, students: (current.students || []).map((item) => item.id === student.id ? { ...item, password: nextPassword } : item) };
    });
    setToast(t("Password changed successfully."));
    return true;
  }

  function login(nextUser) {
    loginUser(nextUser);
    setActivePage("Dashboard");
    setToast(`${t("Welcome back,")} ${nextUser.name}.`);
  }
  function logout() {
    logoutUser();
    setActivePage("Dashboard");
  }
  async function saveRecord(record) {
    if (!roleWritePages[user.role]?.includes(activePage)) {
      setToast(t("You do not have permission to change this record."));
      return;
    }
    const key = resourceForPage[activePage];
    let savedRecord = record;
    let receiptToDownload = null;
    let receiptStudent = null;
    if (activePage === "Notes") {
      const { noteFile, ...noteRecord } = record;
      if (noteFile) await saveNoteFile(record.attachment.id, noteFile);
      savedRecord = noteRecord;
    }
    if (activePage === "Admissions") {
      await saveAdmissionRecord(savedRecord, recordModal.record?.id);
      setData(readData());
      setRecordModal(null);
      if (record.status?.toLowerCase() === "approved") {
        setToast(t("Application approved and moved to Student directory."));
        setActivePage("Students");
      } else {
        setToast(t(recordModal.record ? "Record updated successfully." : "New record added successfully."));
      }
      return;
    }
    if (activePage === "Fees & Payments" && savedRecord.status?.toLowerCase() === "paid") {
      receiptStudent = (data.students || []).find((student) =>
        savedRecord.studentId ? student.id === savedRecord.studentId : student.name === savedRecord.name,
      );
      const currentPayments = data.payments || [];
      const paidBefore = currentPayments
        .filter((payment) => payment.id !== savedRecord.id && payment.status?.toLowerCase() === "paid" && (!receiptStudent || paymentBelongsToStudent(payment, receiptStudent)))
        .reduce((sum, payment) => sum + parseFeeAmount(payment.amount), 0);
      const configuredTotal = receiptStudent ? data.studentFees?.[receiptStudent.id] : null;
      const total = configuredTotal === "" || configuredTotal === undefined || configuredTotal === null
        ? null
        : parseFeeAmount(configuredTotal);
      const pendingFees = total === null
        ? null
        : Math.max(0, total - paidBefore - parseFeeAmount(savedRecord.amount));
      savedRecord = {
        ...savedRecord,
        receiptNumber: savedRecord.receiptNumber || makeReceiptNumber(currentPayments, savedRecord.date),
        pendingFees,
      };
      receiptToDownload = savedRecord;
    }
    setData((current) => {
      const currentRecords = current[key] || [];
      const needsNewPrn = activePage === "Students" && !recordModal.record;
      const recordToSave = needsNewPrn
        ? { ...savedRecord, prn: prnForRecord(current, savedRecord) }
        : savedRecord;
      return {
        ...current,
        [key]: recordModal.record
          ? currentRecords.map((item) => item.id === recordToSave.id ? recordToSave : item)
          : [recordToSave, ...currentRecords],
      };
    });
    setRecordModal(null);
    if (activePage === "Admissions" && record.status?.toLowerCase() === "approved") {
      setToast(t("Application approved and moved to Student directory."));
      setActivePage("Students");
    } else {
      setToast(t(recordModal.record ? "Record updated successfully." : "New record added successfully."));
    }
    if (receiptToDownload) {
      try {
        await downloadFeeReceipt(receiptToDownload, receiptStudent, academyName, receiptToDownload.pendingFees);
      } catch (error) {
        console.error("Could not generate fee receipt PDF.", error);
        setToast(t("Payment saved, but the receipt PDF could not be generated."));
      }
    }
  }
  async function downloadReceipt(payment) {
    const student = (data.students || []).find((item) => paymentBelongsToStudent(payment, item));
    const fee = student ? data.studentFees?.[student.id] : null;
    const paid = (data.payments || [])
      .filter((item) => item.status?.toLowerCase() === "paid" && paymentBelongsToStudent(item, student || { id: "", name: payment.name }))
      .reduce((sum, item) => sum + parseFeeAmount(item.amount), 0);
    const pending = Object.prototype.hasOwnProperty.call(payment, "pendingFees")
      ? payment.pendingFees
      : fee === "" || fee === undefined || fee === null ? null : Math.max(0, parseFeeAmount(fee) - paid);
    try {
      await downloadFeeReceipt(payment, student, academyName, pending);
    } catch (error) {
      console.error("Could not generate fee receipt PDF.", error);
      setToast(t("The receipt PDF could not be generated."));
    }
  }
  function saveStudentFee(studentId, amount) {
    if (user.role !== "admin") return;
    setData((current) => ({
      ...current,
      studentFees: { ...(current.studentFees || {}), [studentId]: amount },
    }));
    setToast(t("Student fee saved."));
  }
  function saveFeeQr(feeQrCode) {
    if (user.role !== "admin") return;
    setData((current) => ({ ...current, feeQrCode }));
    setToast(t(feeQrCode ? "Payment QR uploaded." : "Payment QR removed."));
  }
  function saveGroundEntry(entry) {
    setData((current) => {
      const currentEntries = current.groundLogs || [];
      const sameDayEntry = (item) => item.studentId === entry.studentId && item.date === entry.date;
      return {
        ...current,
        groundLogs: [entry, ...currentEntries.filter((item) => !sameDayEntry(item))],
      };
    });
    setToast(t("Daily training log saved."));
  }
  function saveAttendance(date, markedRecords, scopedStudentIds) {
    if (!["admin", "teacher"].includes(user.role)) return;
    setData((current) => ({
      ...current,
      attendance: [
        ...(current.attendance || []).filter((record) =>
          attendanceDateKey(record.date) !== date
          || !scopedStudentIds.includes(record.studentId)
        ),
        ...markedRecords,
      ],
    }));
    setToast(t("Attendance saved."));
  }
  function saveGroundTargets(nextTargets) {
    if (!["admin", "teacher"].includes(user.role)) return;
    setData((current) => ({ ...current, groundTargets: nextTargets }));
    setToast(t("Performance standards saved."));
  }
  async function deleteRecord(record) {
    if (!roleWritePages[user.role]?.includes(activePage)) {
      setToast(t("You do not have permission to change this record."));
      return;
    }
    if (!window.confirm(`${t("Delete")} "${record.name}"? ${t("This action cannot be undone.")}`)) return;
    const key = resourceForPage[activePage];
    if (activePage === "Notes" && record.attachment?.id) {
      try {
        await deleteNoteFile(record.attachment.id);
      } catch {
        setToast(t("Could not delete the notes file on this device."));
        return;
      }
    }
    setData((current) => ({ ...current, [key]: current[key].filter((item) => item.id !== record.id) }));
    setToast(t("Record deleted."));
  }
  function navigate(page) {
    if (!rolePages[user.role]?.includes(page)) return;
    setActivePage(page);
    setSearch("");
    setSidebarOpen(false);
  }
  function exportReport() {
    window.print();
    setToast(t("Print dialog opened — choose Save as PDF to export your report."));
  }
  function actionForPage(action) {
    setRecordModal({ record: null });
  }

  if (!user) return <Login onLogin={login} onChangePassword={changePassword} locale={locale} setLocale={setLocale} academyName={academyName} academyLogo={academyLogo} />;

  return <AppLayout
    collapsed={collapsed}
    activePage={activePage}
    sidebar={<Sidebar activePage={activePage} navigation={navigation} rolePages={rolePages} user={user} collapsed={collapsed} setCollapsed={setCollapsed} sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} academyName={academyName} academyLogo={academyLogo} academyAddress={academyProfile.address} onNavigate={navigate} onLogout={logout} locale={locale} />}
    header={<Header activePage={activePage} academyName={academyName} academyLogo={academyLogo} user={user} locale={locale} setLocale={setLocale} search={search} setSearch={setSearch} mobileSearchOpen={mobileSearchOpen} setMobileSearchOpen={setMobileSearchOpen} setSidebarOpen={setSidebarOpen} setPasswordModal={setPasswordModal} onNavigate={navigate} />}
    content={<div className="content-area">{activePage === "Dashboard"
        ? user.role === "student"
          ? <StudentDashboard user={user} data={data} onNavigate={navigate} locale={locale} />
          : user.role === "teacher"
            ? <TeacherDashboard user={user} data={data} onNavigate={navigate} locale={locale} />
            : <Dashboard data={data} onNavigate={navigate} locale={locale} />
        : activePage === "Fees & Payments"
          ? user.role === "student"
            ? <StudentFeesPayments user={user} students={data.students || []} payments={data.payments || []} studentFees={data.studentFees || {}} feeQrCode={data.feeQrCode || ""} onReceipt={downloadReceipt} locale={locale} />
            : <div className="fees-page">
              <AdminFeeManagement students={data.students || []} payments={data.payments || []} studentFees={data.studentFees || {}} feeQrCode={data.feeQrCode || ""} onSaveFee={saveStudentFee} onSaveQr={saveFeeQr} locale={locale} />
              <DataPage page={activePage} records={records} search={search} setSearch={setSearch} onAdd={() => setRecordModal({ record: null })} onEdit={(record) => setRecordModal({ record })} onDelete={deleteRecord} onAction={actionForPage} onExport={exportReport} onView={setStudentOverview} onCourse={setCourseOverview} onReceipt={downloadReceipt} locale={locale} />
            </div>
        : user.role === "student" && ["Notice Board", "Timetable", "Notes", "Examinations", "Results & Rankings"].includes(activePage)
          ? <StudentReadOnlyPage page={activePage} user={user} students={data.students || []} records={records} locale={locale} />
        : user.role === "teacher" && activePage === "Notice Board"
          ? <StudentReadOnlyPage page={activePage} user={user} students={data.students || []} records={records} locale={locale} />
        : activePage === "Ground Management"
          ? <GroundManagement user={user} students={data.students || []} batches={data.batches || []} entries={data.groundLogs || []} targets={data.groundTargets} search={search} setSearch={setSearch} onSaveEntry={saveGroundEntry} onSaveTargets={saveGroundTargets} locale={locale} />
        : activePage === "Class Attendance"
          ? <ClassAttendance user={user} students={data.students || []} batches={data.batches || []} records={data.attendance || []} onSave={saveAttendance} locale={locale} />
        : <DataPage page={activePage} records={records} search={search} setSearch={setSearch} onAdd={() => setRecordModal({ record: null })} onEdit={(record) => setRecordModal({ record })} onDelete={deleteRecord} onAction={actionForPage} onExport={exportReport} onView={setStudentOverview} onCourse={setCourseOverview} onReceipt={downloadReceipt} locale={locale} />}
      </div>}
    footer={<footer className="app-footer"><span>© 2026 {academyName}</span><span><i /> {t("All systems operational")}</span><button onClick={() => setToast(`${t("Help & support")} · ${academyName} 1.0`)}>{t("Help & support")}</button></footer>}
    overlays={<>
    {recordModal && activePage !== "Class Attendance" && roleWritePages[user.role]?.includes(activePage) && (activePage === "Examinations"
      ? <ExaminationModal record={recordModal.record} batches={user.role === "teacher" ? (data.batches || []).filter((batch) => batch.trainer === user.name) : data.batches || []} onClose={() => setRecordModal(null)} onSave={saveRecord} locale={locale} />
      : <RecordModal page={activePage} record={recordModal.record} students={data.students || []} batches={user.role === "teacher" ? (data.batches || []).filter((batch) => batch.trainer === user.name) : data.batches || []} trainers={user.role === "teacher" ? (data.trainers || []).filter((trainer) => trainer.name === user.name) : data.trainers || []} prnRecords={{ students: data.students || [], admissions: data.admissions || [] }} suggestedPrn={["Admissions", "Students"].includes(activePage) ? prnForRecord(data, {}) : ""} onClose={() => setRecordModal(null)} onSave={saveRecord} locale={locale} />)}
    {studentOverview && <StudentOverviewModal student={studentOverview} data={data} onClose={() => setStudentOverview(null)} locale={locale} />}
    {courseOverview && <CourseStudentsModal course={courseOverview} students={data.students || []} onClose={() => setCourseOverview(null)} locale={locale} />}
    {passwordModal && <PasswordChangeModal user={user} onClose={() => setPasswordModal(false)} onChangePassword={changePassword} locale={locale} />}
    {toast && <div className="toast-message"><span className="toast-check"><Check size={14} /></span>{toast}<button onClick={() => setToast("")} aria-label={t("Dismiss notification")}><X size={14} /></button></div>}
    </>}
  />;
}

export default App;
