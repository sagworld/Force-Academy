import { useMemo, useState } from "react";
import { Check, FileText, X } from "lucide-react";
import { translate } from "../../../shared/i18n/index.js";
import { localDateKey, parseFeeAmount, formatFeeAmount } from "../../../shared/utils/index.js";

const API_BACKED_PAGES = new Set([
  "Courses", "Students", "Teachers & Trainers", "Batches & Classes",
  "Notice Board", "Ground Management", "Timetable",
]);

export function RecordModal({
  page, record, students = [], batches = [], trainers = [], courses = [],
  canForce = false, onClose, onSave, locale,
}) {
  const t = (value) => translate(locale, value);
  const initialCourse = page === "Admissions"
    ? record?.course || courses[0]?.name || ""
    : record
      ? record.courseId || ""
      : courses[0]?.id || "";
  const initialBatch = page === "Admissions" ? record?.batch || "" : record?.batchId || "";
  const initialAudience = record?.audienceType
    || (record?.audience && !["All students", "All batches"].includes(record.audience) ? "batch" : "all");
  const [selectedCourse, setSelectedCourse] = useState(initialCourse);
  const [selectedBatch, setSelectedBatch] = useState(initialBatch);
  const [selectedAudience, setSelectedAudience] = useState(initialAudience);
  const [attachment, setAttachment] = useState(record?.attachment || null);
  const [noteFile, setNoteFile] = useState(null);
  const [formError, setFormError] = useState("");
  const [forceRetry, setForceRetry] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const isAdmission = page === "Admissions";
  const availableBatches = batches.filter((batch) => isAdmission
    ? (batch.courseName || batch.course) === selectedCourse
    : batch.courseId === selectedCourse);
  const selectedBatchRecord = availableBatches.find((batch) => isAdmission
    ? batch.name === selectedBatch
    : batch.id === selectedBatch);
  const selectedCourseFee = selectedBatchRecord?.feeAmount ?? record?.courseFee ?? "";

  const fields = useMemo(() => {
    const defaults = {
      Courses: [["name", "Course name"], ["feeAmount", "Default fee"], ["status", "Status"]],
      "Notice Board": [["title", "Notice title"], ["description", "Notice message"], ["audienceType", "Audience"], ["batchId", "Batch"], ["publishedOn", "Notice date"], ["status", "Status"]],
      Students: [["name", "Full name"], ["email", "Email"], ["phone", "Phone number"], ["parentPhone", "Parents number"], ["courseId", "Course"], ["batchId", "Batch"], ["joinedOn", "Joined on"], ...(record ? [["prn", "PRN Number"]] : []), ["status", "Status"]],
      Admissions: [["name", "Applicant name"], ["course", "Course"], ["batch", "Batch"], ["courseFee", "Course fee"], ["date", "Application date"], ["phone", "Phone number"], ["age", "Age"], ["weight", "Weight"], ["dob", "Date of birth"], ["height", "Height"], ["bloodGroup", "Blood group"], ["parentPhone", "Parents number"], ["address", "Address"], ["status", "Status"]],
      "Batches & Classes": [["name", "Batch name"], ["courseId", "Course"], ["feeAmount", "Course fee"], ["trainerId", "Lead trainer"], ["scheduleText", "Schedule"], ["status", "Status"]],
      Timetable: [["batchId", "Batch"], ["dayOfWeek", "Day"], ["startTime", "Start time"], ["endTime", "End time"], ["activityType", "Session type"], ["title", "Activity name"], ["location", "Location"], ["trainerId", "Trainer"], ["status", "Status"]],
      "Class Attendance": [["name", "Student name"], ["batch", "Batch"], ["date", "Date"], ["time", "Check-in time"], ["status", "Attendance status"]],
      "Ground Management": [["name", "Facility name"], ["type", "Activity type"], ["schedule", "Schedule"], ["capacity", "Capacity"], ["status", "Availability"]],
      "Fees & Payments": [["name", "Student name"], ["description", "Payment description"], ["amount", "Amount"], ["date", "Payment date"], ["status", "Payment status"]],
      "Teachers & Trainers": [["name", "Trainer name"], ...(!record ? [["loginId", "Login ID"]] : []), ["email", "Email"], ["phone", "Phone number"], ["roleTitle", "Role"], ["specialization", "Specialization"], ["status", "Availability"]],
      Notes: [["name", "Notes title"], ["subject", "Subject"], ["status", "Status"]],
      Examinations: [["name", "Examination name"], ["subject", "Subject"], ["date", "Date and time"], ["duration", "Duration"], ["students", "Candidates"], ["status", "Status"]],
      "Results & Rankings": [["name", "Student name"], ["score", "Score"], ["percentile", "Percentile"], ["batch", "Batch"], ["status", "Performance"]],
    };
    return defaults[page] || [];
  }, [page, record]);

  async function submit(event, force = false) {
    event.preventDefault();
    if (page === "Notes" && !attachment?.id) {
      setFormError(t("Please upload a notes file before saving."));
      return;
    }

    const values = Object.fromEntries(new FormData(event.currentTarget).entries());
    const updated = { ...record, ...values };
    if (page === "Students") {
      updated.joinedOn = values.joinedOn || localDateKey(new Date());
      updated.courseId = values.courseId || null;
      updated.batchId = values.batchId || null;
    }
    if (isAdmission) {
      const courseFee = Number(selectedBatchRecord?.feeAmount);
      updated.course = selectedCourse;
      updated.batch = selectedBatch;
      updated.courseFee = Number.isFinite(courseFee) && courseFee > 0 ? courseFee : null;
    }
    if (page === "Batches & Classes") {
      const courseFee = Number(values.feeAmount);
      if (!Number.isFinite(courseFee) || courseFee <= 0) {
        setFormError(t("Enter a course fee greater than zero."));
        return;
      }
      updated.feeAmount = courseFee;
      updated.trainerId = values.trainerId || null;
    }
    if (page === "Notice Board") {
      if (values.audienceType === "batch") updated.batchId = values.batchId || null;
      else delete updated.batchId;
      updated.publishedOn = values.publishedOn || null;
    }
    if (page === "Timetable") {
      if (values.startTime >= values.endTime) {
        setFormError(t("End time must be later than start time."));
        return;
      }
      updated.trainerId = values.trainerId || null;
    }
    if (page === "Fees & Payments") {
      const amount = parseFeeAmount(values.amount);
      if (amount <= 0) {
        setFormError(t("Enter an amount greater than zero."));
        return;
      }
      const student = students.find((item) => item.name === values.name);
      updated.studentId = student?.id || record?.studentId;
      updated.amount = formatFeeAmount(amount);
      updated.date = values.date || localDateKey(new Date());
    }
    if (page === "Notes") updated.attachment = attachment;
    if (page === "Notes" && noteFile) updated.noteFile = noteFile;
    if (page === "Teachers & Trainers") updated.color = record?.color || "sage";
    if (!record && !API_BACKED_PAGES.has(page)) {
      const name = values.name || "";
      updated.id = `${page.slice(0, 3).toUpperCase()}-${Date.now().toString().slice(-4)}`;
      updated.initials = name.split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase();
      updated.color = ["sage", "rose", "blue", "amber", "violet", "teal"][Math.floor(Math.random() * 6)];
    }

    setIsSaving(true);
    setFormError("");
    setForceRetry(false);
    try {
      await onSave(updated, { force });
    } catch (error) {
      setFormError(error?.message || t("Could not save this record. Please try again."));
      setForceRetry(page === "Timetable" && canForce && error?.status === 409);
    } finally {
      setIsSaving(false);
    }
  }

  function readQuestionAttachment(event) {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    const extension = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
    const allowedExtensions = [".pdf", ".txt", ".md", ".doc", ".docx"];
    const allowedTypes = [
      "application/pdf",
      "text/plain",
      "text/markdown",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ];
    const maxFileSize = page === "Notes" ? 1024 * 1024 * 1024 : 1024 * 1024;
    if (!allowedExtensions.includes(extension) || (file.type && !allowedTypes.includes(file.type)) || file.size === 0 || file.size > maxFileSize) {
      setFormError(t(page === "Notes" ? "Notes file must be PDF, TXT, Markdown, DOC, or DOCX and no larger than 1 GB." : "Question file must be PDF, TXT, Markdown, DOC, or DOCX and under 1 MB."));
      event.currentTarget.value = "";
      return;
    }
    const safeName = file.name.replace(/[\\/:*?"<>|]+/g, "_").slice(0, 120);
    if (page === "Notes") {
      setNoteFile(file);
      setAttachment({
        id: record?.attachment?.id || globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`,
        name: safeName,
        type: file.type || "application/octet-stream",
        size: file.size,
      });
      setFormError("");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        setFormError(t("Could not read the question file."));
        return;
      }
      setAttachment({ name: safeName, type: file.type || "application/octet-stream", size: file.size, data: reader.result });
      setFormError("");
    };
    reader.onerror = () => setFormError(t("Could not read the question file."));
    reader.readAsDataURL(file);
  }

  const entity = page === "Notice Board" ? "notice" : page === "Courses" ? "course" : page === "Students" ? "student" : page === "Teachers & Trainers" ? "trainer" : page === "Fees & Payments" ? "payment" : page === "Batches & Classes" ? "batch" : page === "Ground Management" ? "facility" : page === "Notes" ? "note" : page === "Academy Profile" ? "academy profile" : page === "Admissions" ? "application" : page === "Examinations" ? "examination" : "record";
  const statuses = {
    Courses: ["Active", "Inactive"],
    "Notice Board": ["Published", "Draft"],
    Students: ["Active", "Inactive"],
    Admissions: ["New", "Reviewing", "Approved", "Not Approved"],
    "Batches & Classes": ["In progress", "Completed"],
    Timetable: ["Scheduled", "Cancelled"],
    "Class Attendance": ["Present", "Absent", "Late"],
    "Ground Management": ["Available", "In use"],
    "Fees & Payments": ["Paid", "Overdue"],
    "Teachers & Trainers": ["On duty", "On leave"],
    Notes: ["Published", "Draft"],
    Examinations: ["Upcoming", "Completed"],
    "Results & Rankings": ["Excellent", "Good"],
  }[page] || ["Active"];
  const defaultStatus = {
    Courses: "Active",
    "Notice Board": "Published",
    Students: "Active",
    Admissions: "New",
    "Batches & Classes": "In progress",
    Timetable: "Scheduled",
    "Class Attendance": "Present",
    "Ground Management": "Available",
    "Fees & Payments": "Paid",
    "Teachers & Trainers": "On duty",
    Notes: "Published",
    Examinations: "Upcoming",
    "Results & Rankings": "Good",
  }[page] || "Active";

  function renderInput(key, label) {
    if (key === "status") {
      return <select name={key} defaultValue={record?.status || defaultStatus}>
        {statuses.map((status) => <option key={status} value={status}>{t(status)}</option>)}
      </select>;
    }
    if (key === "prn") return <input name={key} value={record?.prn || ""} readOnly />;
    if (page === "Courses" && key === "feeAmount") {
      return <input name={key} type="number" min="0" step="0.01" defaultValue={record?.feeAmount ?? ""} placeholder={t("Optional default fee in rupees")} />;
    }
    if (page === "Students" && key === "courseId") {
      return <select name={key} value={selectedCourse} onChange={(event) => {
        setSelectedCourse(event.target.value);
        setSelectedBatch("");
      }}>
        <option value="">{t("Select course")}</option>
        {record?.courseId && !courses.some((course) => course.id === record.courseId) && <option value={record.courseId}>{record.courseName || t("Deleted course")}</option>}
        {courses.map((course) => <option key={course.id} value={course.id}>{course.name}</option>)}
      </select>;
    }
    if (page === "Students" && key === "batchId") {
      return <select name={key} value={selectedBatch} onChange={(event) => setSelectedBatch(event.target.value)}>
        <option value="">{t("No batch")}</option>
        {record?.batchId && !availableBatches.some((batch) => batch.id === record.batchId) && <option value={record.batchId}>{record.batchName || t("Deleted batch")}</option>}
        {availableBatches.map((batch) => <option key={batch.id} value={batch.id}>{batch.name}</option>)}
      </select>;
    }
    if (page === "Students" && key === "joinedOn") {
      return <input name={key} type="date" defaultValue={record?.joinedOn || localDateKey(new Date())} required />;
    }
    if (page === "Batches & Classes" && key === "courseId") {
      return <select name={key} value={selectedCourse} onChange={(event) => setSelectedCourse(event.target.value)} required>
        <option value="">{t("Select course")}</option>
        {record?.courseId && !courses.some((course) => course.id === record.courseId) && <option value={record.courseId}>{record.courseName || t("Deleted course")}</option>}
        {courses.map((course) => <option key={course.id} value={course.id}>{course.name}</option>)}
      </select>;
    }
    if (page === "Batches & Classes" && key === "trainerId") {
      return <select name={key} defaultValue={record?.trainerId || ""}>
        <option value="">{t("No trainer assigned")}</option>
        {trainers.map((trainer) => <option key={trainer.id} value={trainer.id}>{trainer.name}</option>)}
      </select>;
    }
    if (page === "Batches & Classes" && key === "feeAmount") {
      return <input name={key} type="number" min="0.01" step="0.01" defaultValue={record?.feeAmount ?? ""} placeholder={t("Enter course fee in rupees")} required />;
    }
    if (page === "Notice Board" && key === "audienceType") {
      return <select name={key} value={selectedAudience} onChange={(event) => {
        setSelectedAudience(event.target.value);
        setSelectedBatch("");
      }}>
        <option value="all">{t("All")}</option>
        <option value="batch">{t("Specific batch")}</option>
      </select>;
    }
    if (page === "Notice Board" && key === "batchId") {
      if (selectedAudience !== "batch") return null;
      return <select name={key} defaultValue={record?.batchId || ""} required>
        <option value="">{t("Select batch")}</option>
        {record?.batchId && !batches.some((batch) => batch.id === record.batchId) && <option value={record.batchId}>{record.batchName || t("Deleted batch")}</option>}
        {batches.map((batch) => <option key={batch.id} value={batch.id}>{batch.name}</option>)}
      </select>;
    }
    if (page === "Notice Board" && key === "publishedOn") {
      return <input name={key} type="date" defaultValue={record?.publishedOn || localDateKey(new Date())} />;
    }
    if (page === "Notice Board" && key === "description") {
      return <textarea name={key} defaultValue={record?.description || ""} placeholder={t("Write a clear message for students")} required />;
    }
    if (page === "Admissions" && key === "course") {
      return <select name={key} value={selectedCourse} onChange={(event) => {
        setSelectedCourse(event.target.value);
        setSelectedBatch("");
      }} required>
        <option value="">{t("Select course")}</option>
        {record?.course && !courses.some((course) => course.name === record.course) && <option value={record.course}>{record.course}</option>}
        {courses.map((course) => <option key={course.id} value={course.name}>{course.name}</option>)}
      </select>;
    }
    if (page === "Admissions" && key === "batch") {
      return <select name={key} value={selectedBatch} onChange={(event) => setSelectedBatch(event.target.value)} required>
        <option value="">{t("Select batch")}</option>
        {record?.batch && !batches.some((batch) => batch.name === record.batch) && <option value={record.batch}>{record.batch}</option>}
        {availableBatches.map((batch) => <option key={batch.id} value={batch.name}>{batch.name}</option>)}
      </select>;
    }
    if (page === "Admissions" && key === "courseFee") {
      return <input name={key} value={selectedCourseFee ? formatFeeAmount(selectedCourseFee) : ""} placeholder={t("Set course fee in the selected batch")} readOnly />;
    }
    if (page === "Admissions" && key === "date") {
      return <input name={key} type="date" defaultValue={record?.date && /^\d{4}-\d{2}-\d{2}$/.test(record.date) ? record.date : ""} required />;
    }
    if (page === "Admissions" && key === "dob") return <input name={key} type="date" defaultValue={record?.[key] || ""} required />;
    if (page === "Admissions" && ["age", "weight", "height"].includes(key)) {
      return <input name={key} type="number" min={key === "age" ? "1" : "0"} step={key === "age" ? "1" : "0.1"} defaultValue={record?.[key] || ""} placeholder={`${t("Enter")} ${t(label).toLowerCase()}`} required />;
    }
    if (page === "Admissions" && key === "bloodGroup") {
      return <select name={key} defaultValue={record?.bloodGroup || ""} required><option value="">{t("Select blood group")}</option>{["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"].map((group) => <option key={group} value={group}>{group}</option>)}</select>;
    }
    if (page === "Admissions" && key === "address") {
      return <textarea name={key} defaultValue={record?.[key] || ""} placeholder={t("Enter address")} required />;
    }
    if (page === "Teachers & Trainers" && key === "loginId") {
      return <input name={key} maxLength="64" defaultValue="" placeholder={t("Enter a unique login ID")} required />;
    }
    if (page === "Timetable" && key === "batchId") {
      return <select name={key} defaultValue={record?.batchId || batches[0]?.id || ""} required>
        <option value="">{t("Select batch")}</option>
        {batches.map((batch) => <option key={batch.id} value={batch.id}>{batch.name}</option>)}
      </select>;
    }
    if (page === "Timetable" && key === "trainerId") {
      return <select name={key} defaultValue={record?.trainerId || ""}>
        <option value="">{t("No trainer assigned")}</option>
        {trainers.map((trainer) => <option key={trainer.id} value={trainer.id}>{trainer.name}</option>)}
      </select>;
    }
    if (page === "Timetable" && key === "dayOfWeek") {
      return <select name={key} defaultValue={record?.dayOfWeek || "Monday"}>{["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((day) => <option key={day} value={day}>{t(day)}</option>)}</select>;
    }
    if (page === "Timetable" && key === "activityType") {
      return <select name={key} defaultValue={record?.activityType || "Physical training"}>{["Physical training", "Ground practice", "Theory class", "Exam"].map((type) => <option key={type} value={type}>{t(type)}</option>)}</select>;
    }
    if (page === "Timetable" && ["startTime", "endTime"].includes(key)) {
      return <input name={key} type="time" defaultValue={record?.[key] || ""} required />;
    }
    if (page === "Ground Management" && key === "schedule") {
      return <input name={key} defaultValue={record?.[key] || ""} required />;
    }
    if (page === "Fees & Payments" && key === "name") {
      return <select name={key} defaultValue={record?.name || ""} required><option value="">{t("Select a student")}</option>{students.map((student) => <option key={student.id} value={student.name}>{student.name}</option>)}</select>;
    }
    if (page === "Fees & Payments" && key === "amount") {
      return <input name={key} type="number" min="0.01" step="0.01" defaultValue={record ? parseFeeAmount(record.amount) : ""} placeholder={`${t("Enter")} ${t(label).toLowerCase()}`} required />;
    }
    if (page === "Fees & Payments" && key === "date") {
      return <input name={key} type="date" defaultValue={record?.date && /^\d{4}-\d{2}-\d{2}$/.test(record.date) ? record.date : localDateKey(new Date())} required />;
    }
    if (["Admissions", "Students"].includes(page) && ["phone", "parentPhone"].includes(key)) {
      const required = key === "phone" || (page === "Admissions" && key === "parentPhone");
      return <input name={key} type="tel" maxLength="40" defaultValue={record?.[key] || ""} placeholder={t("Enter phone number")} required={required} />;
    }
    if (page === "Students" && key === "email") {
      return <input name={key} type="email" maxLength="254" defaultValue={record?.[key] || ""} placeholder={t("Optional email")} />;
    }
    if (page === "Timetable" && key === "title") {
      return <input name={key} maxLength="160" defaultValue={record?.title || record?.name || ""} placeholder={`${t("Enter")} ${t(label).toLowerCase()}`} required />;
    }
    if (page === "Batches & Classes" && key === "scheduleText") {
      return <input name={key} maxLength="240" defaultValue={record?.scheduleText || record?.schedule || ""} placeholder={`${t("Enter")} ${t(label).toLowerCase()}`} required />;
    }
    if (page === "Notice Board" && key === "title") {
      return <input name={key} maxLength="160" defaultValue={record?.title || record?.name || ""} placeholder={`${t("Enter")} ${t(label).toLowerCase()}`} required />;
    }
    return <input
      name={key}
      type={page === "Students" && key === "email" ? "email" : "text"}
      maxLength={page === "Courses" ? key === "name" ? 120 : undefined : undefined}
      defaultValue={record?.[key] || ""}
      placeholder={`${t("Enter")} ${t(label).toLowerCase()}`}
      required={["name", "specialization", "roleTitle", "type", "capacity"].includes(key)}
    />;
  }

  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <form
      className={`record-modal ${page === "Notice Board" ? "notice-record-modal" : ""}`}
      onSubmit={(event) => submit(event, event.nativeEvent.submitter?.value === "force")}
      onChange={() => { setFormError(""); setForceRetry(false); }}
    >
      <div className="modal-heading"><div><span className="modal-kicker">{t(page === "Notice Board" ? (record ? "EDIT NOTICE" : "NEW NOTICE") : (record ? "UPDATE RECORD" : "NEW RECORD"))}</span><h2>{t(page === "Notice Board" ? (record ? "Edit notice" : "Add notice") : `${record ? "Edit" : "Add"} ${entity}`)}</h2></div><button type="button" className="icon-button" onClick={onClose} aria-label={t("Close dialog")}><X size={19} /></button></div>
      <div className="modal-fields">{fields.map(([key, label]) => {
        if (page === "Notice Board" && key === "batchId" && selectedAudience !== "batch") return null;
        return <label className="field-label" key={key}>{t(label)}{renderInput(key, label)}</label>;
      })}</div>
      {page === "Notes" && <div className="question-attachment-editor">
        <label className="field-label">{t("Upload notes file")}<input type="file" accept=".pdf,.txt,.md,.doc,.docx,application/pdf,text/plain,text/markdown,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={readQuestionAttachment} /></label>
        <p>{t("Maximum upload size: 1 GB. Actual uploads may be limited by available browser storage.")}</p><p>{t("Store notes on this device only. Available browser storage may limit uploads, and notes will not sync to other devices.")}</p>
        {attachment && <div className="question-attachment-preview"><FileText size={16} /><span title={attachment.name}>{attachment.name}</span><button type="button" className="button button-outline" onClick={() => { setAttachment(null); setNoteFile(null); setFormError(""); }}>{t("Remove file")}</button></div>}
      </div>}
      {formError && <div className="form-error" role="alert">{formError}</div>}
      <div className="modal-footer">
        <button type="button" className="button button-outline" onClick={onClose}>{t("Cancel")}</button>
        {forceRetry && <button type="submit" className="button button-outline" value="force" disabled={isSaving}>{t("Save anyway")}</button>}
        <button type="submit" className="button button-dark" disabled={isSaving}><Check size={15} />{t(isSaving ? "Saving..." : page === "Notice Board" ? "Save notice" : page === "Admissions" ? (record ? "Save application" : "Add application") : record ? "Save changes" : "Add record")}</button>
      </div>
    </form>
  </div>;
}
