import { useEffect, useState } from "react";
import { ArrowRight, Award, Bell, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, ClipboardCheck, Download, FileText, Filter, GraduationCap, Info, KeyRound, MoreHorizontal, Plus, Printer, Search, Settings2, Users } from "lucide-react";

import { columnDefinitions, headings } from "../../../shared/constants/index.js";
import { translate } from "../../../shared/i18n/index.js";
import { formatFeeAmount, displayPaymentDate } from "../../../shared/utils/index.js";

import { Avatar, StatusPill } from "../../../shared/components/ui/index.js";
import { NoteDownloadLink } from "../../notes/index.js";

export function DataPage({
  page, records, total = records.length, summaryRecords = records, summary,
  filter, setFilter, currentPage = 1, setCurrentPage, pageSize = 5, serverSide = false,
  search, setSearch, onAdd, onEdit, onDelete, onAction, onExport, onView, onViewAcademic, onViewAttendance, onCourse, onReceipt, locale,
  user, students = [], batches = [], trainers = [], canWrite = true,
  showArchived, onToggleArchived, onRestore, onResetPassword, onViewStudent,
  onPrint, printingAdmissionId, onDownloadProgress, downloadingProgressId,
  isArchivable = false, reportMonth, onReportMonthChange, maxReportMonth,
  canAdd = canWrite,
}) {
  const t = (value) => translate(locale, value);
  const [localFilter, setLocalFilter] = useState("All records");
  const [localPage, setLocalPage] = useState(1);
  const activeFilter = serverSide ? filter : localFilter;
  const updateFilter = serverSide ? setFilter : setLocalFilter;
  const activePage = serverSide ? currentPage : localPage;
  const updatePage = serverSide ? setCurrentPage : setLocalPage;
  useEffect(() => {
    setLocalFilter("All records");
    setLocalPage(1);
  }, [page]);
  useEffect(() => {
    setLocalPage(1);
  }, [search, localFilter]);
  const columns = columnDefinitions[page] || [];
  const filterOptions = {
    Courses: ["All records", "Active", "Inactive"],
    Students: ["All records", "Active", "Inactive"],
    Admissions: ["All records", "New", "Reviewing", "Approved", "Not Approved"],
    "Batches & Classes": ["All records", "In progress", "Completed"],
    Timetable: ["All records", "Scheduled", "Cancelled"],
    "Class Attendance": ["All records", "Present", "Absent", "Late"],
    "Ground Management": ["All records", "Available", "In use"],
    "Fees & Payments": ["All records", "Paid", "Overdue"],
    "Teachers & Trainers": ["All records", "On duty", "On leave"],
    Notes: ["All records", "Published", "Draft"],
    Examinations: ["All records", "Upcoming", "Completed"],
    "Results & Rankings": ["All records", "Excellent", "Good"],
  }[page] || ["All records"];
  const filtered = serverSide ? records : records.filter((row) => {
    const matchSearch = Object.entries(row).some(([key, value]) => key !== "logo" && key !== "attachment" && String(value).toLowerCase().includes(search.toLowerCase()))
      || row.attachment?.name?.toLowerCase().includes(search.toLowerCase());
    return matchSearch && (activeFilter === "All records" || String(row.status || "").toLowerCase() === activeFilter.toLowerCase());
  });
  const filteredCount = serverSide ? total : filtered.length;
  const totalPages = Math.max(1, Math.ceil(filteredCount / pageSize));
  const safeCurrentPage = Math.min(activePage, totalPages);
  const pagedRows = serverSide ? filtered : filtered.slice((safeCurrentPage - 1) * pageSize, safeCurrentPage * pageSize);
  const rangeStart = filteredCount ? (safeCurrentPage - 1) * pageSize + 1 : 0;
  const rangeEnd = Math.min(safeCurrentPage * pageSize, filteredCount);
  const countsSource = summaryRecords || records;
  function displayValue(row, key) {
    if (key === "batches" && page === "Teachers & Trainers") {
      const allocations = batches
        .filter((batch) => batch.trainerId === row.id)
        .map((batch) => `${batch.courseName || batch.course || "—"} — ${batch.name}`);
      return allocations.length ? allocations.join(", ") : "—";
    }
    if (key === "progress" && page === "Students") {
      if (!onDownloadProgress) return "—";
      const isDownloading = downloadingProgressId === row.id;
      return <button
        type="button"
        className="button button-outline info-action-button"
        title={t("Download student progress")}
        aria-label={`${t("Download student progress")} ${row.name}`}
        aria-busy={isDownloading}
        disabled={isDownloading || !reportMonth}
        onClick={() => onDownloadProgress(row, reportMonth)}
      >
        <Download size={14} />
        {t(isDownloading ? "Preparing PDF..." : "Download PDF")}
      </button>;
    }
    if (key === "name" && ["Fees & Payments", "Results & Rankings"].includes(page)) {
      const student = students.find((item) => row.studentId
        ? item.id === row.studentId
        : item.name?.trim().toLowerCase() === String(row.name || "").trim().toLowerCase());
      return t(student?.name || (row.studentId || row.name ? "Deleted student" : "—"));
    }
    if (key === "batch" && row.batch && !batches.some((batch) => batch.name === row.batch)) {
      return t("Deleted batch");
    }
    if (key === "trainer" && row.trainer
      && !trainers.some((trainer) => trainer.name === row.trainer)) {
      return t("Deleted trainer");
    }
    return translate(locale, row[key] ?? "—");
  }
  const actionLabel = page === "Courses" ? "Add course" : page === "Notice Board" ? "Add notice" : page === "Timetable" ? "Add schedule" : page === "Class Attendance" ? "Mark attendance" : page === "Fees & Payments" ? "Record payment" : page === "Examinations" ? "Create exam" : page === "Results & Rankings" ? "Export results" : page === "Notes" ? "Add note" : page === "Ground Management" ? "Add facility" : page === "Batches & Classes" ? "Create batch" : page === "Teachers & Trainers" ? "Add trainer" : page === "Admissions" ? "New application" : "Add student";
  const showHeaderAction = page === "Results & Rankings" || (canAdd && page !== "Students");
  const showPrintColumn = canWrite && page === "Admissions" && Boolean(onPrint);
  return (
    <div className="data-page">
      <div className="page-intro"><div><h1>{t(headings[page]?.[0] || page)}</h1></div>{showHeaderAction && <button className="button button-dark" onClick={() => page === "Results & Rankings" ? onExport() : onAdd()}>{page !== "Results & Rankings" && <Plus size={16} />}{t(actionLabel)}</button>}</div>
      {page === "Class Attendance" && <div className="attendance-banner"><div className="attendance-banner-icon"><ClipboardCheck size={19} /></div><div><b>{t("Today’s attendance · 03 December")}</b><span>{t("73 of 79 cadets present across 3 batches")}</span></div><button className="button button-outline" onClick={() => onAction("attendance")}>{t("Take attendance")}</button></div>}
      {page === "Notice Board" ? <section className="notice-board-admin">
        <div className="notice-board-summary">
          <div><span className="notice-summary-icon notice-summary-published"><Bell size={16} /></span><span><b>{summary?.published ?? countsSource.filter((record) => record.status?.toLowerCase() === "published").length}</b><small>{t("Published")}</small></span></div>
          <div><span className="notice-summary-icon notice-summary-draft"><FileText size={16} /></span><span><b>{summary?.draft ?? countsSource.filter((record) => record.status?.toLowerCase() === "draft").length}</b><small>{t("Draft")}</small></span></div>
          <div><span className="notice-summary-icon notice-summary-audience"><Users size={16} /></span><span><b>{summary?.total ?? countsSource.length}</b><small>{t("Total notices")}</small></span></div>
        </div>
        <div className="notice-board-toolbar">
          <div className="records-count"><b>{filteredCount} {t(filteredCount === 1 ? "notice" : "notices")}</b><span> · {t("Updated just now")}</span></div>
          <div className="toolbar-actions"><label className="table-search"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("Search notices...")} /></label><label className="filter-control"><Filter size={15} /><select value={activeFilter} onChange={(event) => updateFilter(event.target.value)}>{["All records", "Published", "Draft"].map((item) => <option key={item} value={item}>{t(item)}</option>)}</select><ChevronDown size={13} /></label></div>
        </div>
        <div className="notice-card-grid">
          {pagedRows.map((notice) => <article className="notice-card" key={notice.id}>
            <div className="notice-card-accent" />
            <div className="notice-card-header"><StatusPill locale={locale}>{notice.status}</StatusPill>{user?.role === "admin" && <div className="notice-card-actions"><button title={t("Edit record")} onClick={() => onEdit(notice)}><Settings2 size={15} /></button><button title={t("Delete record")} onClick={() => onDelete(notice)}><MoreHorizontal size={16} /></button></div>}</div>
            <div className="notice-card-body"><span className="notice-card-kicker">{t(notice.audience || "All students")}</span><h2>{translate(locale, notice.name)}</h2><p>{translate(locale, notice.description)}</p></div>
            <div className="notice-card-footer"><span><CalendarDays size={14} />{displayPaymentDate(notice.date)}</span><span>{notice.id}</span></div>
          </article>)}
          {filteredCount === 0 && <div className="notice-empty-state"><Bell size={22} /><b>{t("No notices found")}</b><span>{t("Try adjusting your search or filters.")}</span></div>}
        </div>
        <div className="table-pagination"><span>{t("Showing")} <b>{rangeStart}–{rangeEnd}</b> {t("of")} <b>{filteredCount}</b> {t("records")}</span><div><button disabled={safeCurrentPage === 1} onClick={() => updatePage(1)} aria-label={t("First page")}><ChevronsLeft size={15} /></button><button disabled={safeCurrentPage === 1} onClick={() => updatePage((page) => Math.max(1, page - 1))} aria-label={t("Previous page")}><ChevronLeft size={15} /></button><button disabled={safeCurrentPage === totalPages} onClick={() => updatePage((page) => Math.min(totalPages, page + 1))} aria-label={t("Next page")}><ChevronRight size={15} /></button><button disabled={safeCurrentPage === totalPages} onClick={() => updatePage(totalPages)} aria-label={t("Last page")}><ChevronsRight size={15} /></button></div></div>
      </section> : <section className="panel records-panel">
        <div className="records-toolbar"><div className="records-count"><b>{filteredCount} {t(filteredCount === 1 ? "record" : "records")}</b><span> · {t("Updated just now")}</span></div><div className={`toolbar-actions ${onReportMonthChange ? "students-toolbar-actions" : ""}`}>{onReportMonthChange && <label className="filter-control progress-report-month"><CalendarDays size={15} aria-hidden="true" /><input type="month" value={reportMonth || ""} max={maxReportMonth} required aria-label={t("Progress report month")} title={t("Progress report month")} onChange={(event) => onReportMonthChange(event.target.value)} /></label>}{onToggleArchived && <label><input type="checkbox" checked={Boolean(showArchived)} onChange={(event) => onToggleArchived(event.target.checked)} /> {t("Show archived")}</label>}<label className="table-search"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("Search records...")} /></label><label className="filter-control"><Filter size={15} /><select value={activeFilter} onChange={(event) => updateFilter(event.target.value)}>{filterOptions.map((item) => <option key={item} value={item}>{t(item)}</option>)}</select><ChevronDown size={13} /></label></div></div>
        <div className="table-scroll"><table className="data-table"><thead><tr>{columns.map(([, title]) => <th key={title}>{t(title)}</th>)}{showPrintColumn && <th className="print-heading">{t("Print")}</th>}{canWrite && <th className="actions-heading">{t("Actions")}</th>}</tr></thead><tbody>
          {pagedRows.map((row, index) => <tr key={row.id || index}>{columns.map(([key], cellIndex) => <td key={key}>{key === "name" ? <div className="person-cell">{(row.initials || row.color) && (page === "Students" ? <button type="button" className="avatar-profile-button" onClick={() => onView(row)} title={t("View student overview")}><Avatar {...row} /></button> : <Avatar {...row} />)}{page === "Fees & Payments" ? <div><b>{displayValue(row, key)}</b><small>{row.id}</small></div> : <b>{displayValue(row, key)}</b>}</div> : key === "basicInfo" && page === "Students" ? <button type="button" className="button button-outline info-action-button" onClick={() => onView(row)} aria-label={`${t("Basic info")} ${row.name}`}><Info size={14} /> {t("Info")}</button> : key === "academicInfo" && page === "Students" ? <button type="button" className="button button-outline info-action-button" onClick={() => (onViewAcademic || onView)(row)} aria-label={`${t("Academic info")} ${row.name}`}><GraduationCap size={14} /> {t("Academic")}</button> : key === "attendance" && page === "Students" ? <button type="button" className="button button-outline info-action-button" onClick={() => (onViewAttendance || onView)(row)} aria-label={`${t("Attendance")} ${row.name}`}><CalendarDays size={14} /> {t("Calendar")}</button> : key === "studentId" && page === "Admissions" ? row.studentId ? <button type="button" className="course-link" onClick={() => onViewStudent(row.studentId)}>{t("View student")}</button> : <span>—</span> : key === "code" && page === "Admissions" ? <span className="id-text">{row.code}</span> : key === "attachment" ? page === "Notes" && row.attachment?.id ? <NoteDownloadLink attachment={row.attachment} user={user} locale={locale} /> : row.attachment?.data ? <a className="question-download-link" href={row.attachment.data} download={row.attachment.name}><Download size={13} />{t("Download")}</a> : <span>—</span> : key === "receiptNumber" ? row.receiptNumber ? <button className="question-download-link" onClick={() => onReceipt(row)}><Download size={13} />{row.receiptNumber}</button> : <span>—</span> : key === "date" && page === "Fees & Payments" ? <span>{displayPaymentDate(row.date)}</span> : key === "parentPhone" ? <span>{row[key] || "—"}</span> : key === "prn" ? <span className="prn-text">{row[key] || "—"}</span> : key === "id" ? <span className="id-text">{row[key]}</span> : key === "status" || key === "difficulty" || key === "feeStatus" ? <StatusPill locale={locale}>{row[key]}</StatusPill> : key === "course" && page === "Batches & Classes" ? <button type="button" className="course-link" onClick={() => onCourse({ id: row.courseId, name: row.courseName || row.course })}>{translate(locale, row.courseName || row.course)}</button> : key === "feeAmount" ? <span>{row[key] != null ? formatFeeAmount(row[key]) : "—"}</span> : key === "score" ? <span className="score-text">{row[key]}</span> : <span className={cellIndex === 0 ? "" : "muted-cell"}>{displayValue(row, key)}</span>}</td>)}{showPrintColumn && <td className="print-action-cell"><button type="button" className="button button-outline" title={t("Print")} aria-label={t("Print")} disabled={printingAdmissionId === row.id} onClick={() => onPrint(row)}><Printer size={15} /> {t("Print")}</button></td>}{canWrite && <td><div className="row-actions">
            {page === "Admissions" && row.status === "Approved" ? row.studentId ? <button type="button" className="button button-outline" onClick={() => onViewStudent(row.studentId)}>{t("View student")}</button> : <span>{t("Student already created")}</span> : row.archivedAt && onRestore ? <button type="button" className="button button-outline" onClick={() => onRestore(row)}>{t("Restore")}</button> : <>{onResetPassword && <button type="button" title={t("Reset password")} aria-label={t("Reset password")} onClick={() => onResetPassword(row)}><KeyRound size={15} /></button>}<button type="button" title={t("Edit record")} onClick={() => onEdit(row)}><Settings2 size={15} /></button>{onDelete && (isArchivable ? <button type="button" className="button button-outline" onClick={() => onDelete(row)}>{t("Archive")}</button> : <button type="button" title={t("Delete record")} onClick={() => onDelete(row)}><MoreHorizontal size={17} /></button>)}</>}
          </div></td>}</tr>)}
          {filteredCount === 0 && <tr><td className="empty-row" colSpan={columns.length + Number(showPrintColumn) + Number(canWrite)}>{t("No records found. Try adjusting your search or filters.")}</td></tr>}
        </tbody></table></div>
        <div className="table-pagination"><span>{t("Showing")} <b>{rangeStart}–{rangeEnd}</b> {t("of")} <b>{filteredCount}</b> {t("records")}</span><div><button disabled={safeCurrentPage === 1} onClick={() => updatePage(1)} aria-label={t("First page")}><ChevronsLeft size={15} /></button><button disabled={safeCurrentPage === 1} onClick={() => updatePage((page) => Math.max(1, page - 1))} aria-label={t("Previous page")}><ChevronLeft size={15} /></button>{Array.from({ length: totalPages }, (_, index) => index + 1).map((pageNumber) => <button key={pageNumber} className={safeCurrentPage === pageNumber ? "page-number" : ""} onClick={() => updatePage(pageNumber)} aria-label={`${t("Page")} ${pageNumber}`}>{pageNumber}</button>)}<button disabled={safeCurrentPage === totalPages} onClick={() => updatePage((page) => Math.min(totalPages, page + 1))} aria-label={t("Next page")}><ChevronRight size={15} /></button><button disabled={safeCurrentPage === totalPages} onClick={() => updatePage(totalPages)} aria-label={t("Last page")}><ChevronsRight size={15} /></button></div></div>
      </section>}
      {page === "Results & Rankings" && <div className="ranking-note"><Award size={17} /><span><b>{t("Top performance this month")}</b> — {t("Alpha Morning")} leads with an average score of 86.4%.</span><button onClick={onExport}>{t("Download merit list")} <ArrowRight size={14} /></button></div>}
    </div>
  );
}
