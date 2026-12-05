import { useMemo, useState } from "react";
import { Check, FileText, X } from "lucide-react";


import { translate } from "../../../shared/i18n/index.js";
import { localDateKey, prnForRecord, parseFeeAmount, formatFeeAmount } from "../../../shared/utils/index.js";




export function RecordModal({ page, record, students = [], batches = [], trainers = [], prnRecords, suggestedPrn, onClose, onSave, locale }) {
  const t = (value) => translate(locale, value);
  const courseOptions = [...new Set(batches.map((batch) => batch.course).filter(Boolean))];
  const [selectedCourse, setSelectedCourse] = useState(record?.course || courseOptions[0] || "");
  const [selectedBatch, setSelectedBatch] = useState(record?.batch || batches.find((batch) => batch.course === (record?.course || courseOptions[0]))?.name || "");
  const [logo, setLogo] = useState(record?.logo || "");
  const [attachment, setAttachment] = useState(record?.attachment || null);
  const [automaticPrn, setAutomaticPrn] = useState(record?.prn || suggestedPrn || "");
  const [noteFile, setNoteFile] = useState(null);
  const [formError, setFormError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const availableBatches = batches.filter((batch) => batch.course === selectedCourse);
  const selectedBatchRecord = availableBatches.find((batch) => batch.name === selectedBatch);
  const selectedCourseFee = selectedBatchRecord?.feeAmount ?? record?.courseFee ?? "";
  const fields = useMemo(() => {
    const defaults = {
      "Notice Board": [["name", "Notice title"], ["description", "Notice message"], ["date", "Notice date"], ["audience", "Audience"], ["status", "Status"]],
      Students: [["name", "Full name"], ["course", "Course"], ["batch", "Batch"], ["phone", "Phone number"], ["parentPhone", "Parents number"], ["prn", "PRN Number"], ["attendance", "Attendance"], ["status", "Status"]],
      Admissions: [["name", "Applicant name"], ["prn", "PRN Number"], ["course", "Course"], ["batch", "Batch"], ["courseFee", "Course fee"], ["date", "Application date"], ["phone", "Phone number"], ["age", "Age"], ["weight", "Weight"], ["dob", "Date of birth"], ["height", "Height"], ["bloodGroup", "Blood group"], ["parentPhone", "Parents number"], ["address", "Address"], ["status", "Status"]],
      "Batches & Classes": [["name", "Batch name"], ["course", "Course"], ["feeAmount", "Course fee"], ["trainer", "Lead trainer"], ["schedule", "Schedule"], ["students", "Capacity"], ["status", "Status"]],
      Timetable: [["batch", "Batch"], ["day", "Day"], ["startTime", "Start time"], ["endTime", "End time"], ["activityType", "Session type"], ["name", "Activity name"], ["location", "Location"], ["trainer", "Trainer"], ["status", "Status"]],
      "Class Attendance": [["name", "Student name"], ["batch", "Batch"], ["date", "Date"], ["time", "Check-in time"], ["status", "Attendance status"]],
      "Ground Management": [["name", "Facility name"], ["type", "Activity type"], ["schedule", "Schedule"], ["capacity", "Capacity"], ["status", "Availability"]],
      "Fees & Payments": [["name", "Student name"], ["description", "Payment description"], ["amount", "Amount"], ["date", "Payment date"], ["status", "Payment status"]],
      "Teachers & Trainers": [["name", "Trainer name"], ["role", "Role"], ["specialization", "Specialization"], ["batches", "Batch allocation"], ["status", "Availability"]],
      Notes: [["name", "Notes title"], ["subject", "Subject"], ["status", "Status"]],
      Examinations: [["name", "Examination name"], ["subject", "Subject"], ["date", "Date and time"], ["duration", "Duration"], ["students", "Candidates"], ["status", "Status"]],
      "Results & Rankings": [["name", "Student name"], ["score", "Score"], ["percentile", "Percentile"], ["batch", "Batch"], ["status", "Performance"]],
      "Academy Profile": [["name", "Academy name"], ["subtitle", "Academy motto"], ["address", "Address"], ["phone", "Contact number"], ["email", "Email"], ["status", "Verification"]],
    };
    return defaults[page] || [];
  }, [page]);
  async function submit(event) {
    event.preventDefault();
    if (page === "Notes" && !attachment?.id) {
      setFormError(t("Please upload a notes file before saving."));
      return;
    }
    const values = Object.fromEntries(new FormData(event.currentTarget).entries());
    if (["Admissions", "Students"].includes(page)) {
      values.prn = record?.prn || String(automaticPrn);
    }
    if (["Admissions", "Students"].includes(page)) {
      const mobileFields = ["phone", "parentPhone"];
      const invalidMobile = mobileFields.find((key) => values[key] && !/^\d{10}$/.test(String(values[key]).trim()));
      if (invalidMobile) {
        setFormError(t("Mobile number must contain exactly 10 digits."));
        return;
      }
    }
    const name = values.name || "";
    const updated = { ...record, ...values };
    if (page === "Admissions") {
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
    }
    if (page === "Timetable" && values.startTime >= values.endTime) {
      setFormError(t("End time must be later than start time."));
      return;
    }
    if (page === "Fees & Payments") {
      const amount = parseFeeAmount(values.amount);
      if (amount <= 0) {
        setFormError(t("Enter an amount greater than zero."));
        return;
      }
      const student = students.find((item) => item.name === name);
      updated.studentId = student?.id || record?.studentId;
      updated.amount = formatFeeAmount(amount);
      updated.date = values.date || localDateKey(new Date());
    }
    if (page === "Notes") updated.attachment = attachment;
    if (page === "Notes" && noteFile) updated.noteFile = noteFile;
    if (page === "Academy Profile") updated.logo = logo;
    if (!record) {
      updated.id = `${page.slice(0, 3).toUpperCase()}-${Date.now().toString().slice(-4)}`;
      updated.initials = name.split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase();
      updated.color = ["sage", "rose", "blue", "amber", "violet", "teal"][Math.floor(Math.random() * 6)];
    }
    if (page === "Notes") {
      setIsSaving(true);
      try {
        await onSave(updated);
      } catch {
        setFormError(t("Could not save notes file. Check available browser storage and try a smaller file."));
      } finally {
        setIsSaving(false);
      }
      return;
    }
    onSave(updated);
  }
  function updateAutomaticPrn(event, key) {
    const form = event.currentTarget.form;
    const nameInput = form.elements.namedItem("name");
    const phoneInput = form.elements.namedItem("phone");
    const name = key === "name" ? event.currentTarget.value : nameInput?.value || "";
    const phone = key === "phone" ? event.currentTarget.value : phoneInput?.value || "";
    setAutomaticPrn(prnForRecord(prnRecords, { name, phone }));
  }
  function readLogo(event) {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    const supportedTypes = ["image/png", "image/jpeg", "image/gif", "image/webp"];
    if (!supportedTypes.includes(file.type) || file.size > 1024 * 1024) {
      setFormError(t("Logo must be a PNG, JPEG, GIF, or WEBP image under 1 MB."));
      event.currentTarget.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        setFormError(t("Could not read the logo image."));
        return;
      }
      setLogo(reader.result);
      setFormError("");
    };
    reader.onerror = () => setFormError(t("Could not read the logo image."));
    reader.readAsDataURL(file);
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
  const entity = page === "Notice Board" ? "notice" : page === "Students" ? "student" : page === "Teachers & Trainers" ? "trainer" : page === "Fees & Payments" ? "payment" : page === "Batches & Classes" ? "batch" : page === "Ground Management" ? "facility" : page === "Notes" ? "note" : page === "Academy Profile" ? "academy profile" : page === "Admissions" ? "application" : page === "Examinations" ? "examination" : "record";
  const statuses = {
    "Notice Board": ["Published", "Draft"],
    Students: ["Active", "Fee due"],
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
    "Academy Profile": ["Verified"],
  }[page] || ["Active"];
  const defaultStatus = {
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
    "Academy Profile": "Verified",
  }[page] || "Active";
  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><form className={`record-modal ${page === "Notice Board" ? "notice-record-modal" : ""}`} onSubmit={submit}>
    <div className="modal-heading"><div><span className="modal-kicker">{t(page === "Notice Board" ? (record ? "EDIT NOTICE" : "NEW NOTICE") : (record ? "UPDATE RECORD" : "NEW RECORD"))}</span><h2>{t(page === "Notice Board" ? (record ? "Edit notice" : "Add notice") : `${record ? "Edit" : "Add"} ${entity}`)}</h2></div><button type="button" className="icon-button" onClick={onClose} aria-label={t("Close dialog")}><X size={19} /></button></div>
    <div className="modal-fields">{fields.map(([key, label]) => <label className="field-label" key={key}>{t(label)}
      {key === "status" ? <select name={key} defaultValue={record?.status || defaultStatus}>{statuses.map((status) => <option key={status} value={status}>{t(status)}</option>)}</select>
        : (page === "Admissions" || page === "Students") && key === "prn" ? <input name={key} value={record?.prn || automaticPrn} placeholder={t("Assigned automatically when saved.")} readOnly />
          : page === "Notice Board" && key === "audience" ? <select name={key} defaultValue={record?.audience || "All students"}>{["All students", "All batches", ...batches.map((batch) => batch.name)].map((audience) => <option key={audience} value={audience}>{t(audience)}</option>)}</select>
          : page === "Admissions" && key === "course" ? <select name={key} value={selectedCourse} onChange={(event) => { setSelectedCourse(event.target.value); setSelectedBatch(""); }} required><option value="">{t("Select course")}</option>{courseOptions.map((course) => <option key={course} value={course}>{t(course)}</option>)}</select>
            : page === "Admissions" && key === "batch" ? <select name={key} value={selectedBatch} onChange={(event) => setSelectedBatch(event.target.value)} required><option value="">{t("Select batch")}</option>{availableBatches.map((batch) => <option key={batch.id} value={batch.name}>{t(batch.name)}</option>)}</select>
              : page === "Admissions" && key === "courseFee" ? <input name={key} value={selectedCourseFee ? formatFeeAmount(selectedCourseFee) : ""} placeholder={t("Set course fee in the selected batch")} readOnly />
                : page === "Admissions" && key === "date" ? <input name={key} type="date" defaultValue={record?.date && /^\d{4}-\d{2}-\d{2}$/.test(record.date) ? record.date : ""} required />
                  : ["Admissions", "Students"].includes(page) && key === "course" ? <select name={key} defaultValue={record?.course || "Army Police · 2026"} required>{["Army Police · 2025", "Army Police · 2026"].map((course) => <option key={course} value={course}>{course}</option>)}</select>
                    : page === "Batches & Classes" && key === "feeAmount" ? <input name={key} type="number" min="0.01" step="0.01" defaultValue={record?.feeAmount || ""} placeholder={`${t("Enter")} ${t(label).toLowerCase()}`} required />
                      : page === "Batches & Classes" && key === "trainer" ? <select name={key} defaultValue={record?.trainer || ""} required><option value="">{t("Select trainer")}</option>{trainers.map((trainer) => <option key={trainer.id} value={trainer.name}>{trainer.name}</option>)}</select>
                        : page === "Notice Board" && key === "description" ? <textarea name={key} defaultValue={record?.[key] || ""} placeholder={t("Write a clear message for students")} required />
                          : page === "Notice Board" && key === "date" ? <input name={key} type="date" defaultValue={record?.date && /^\d{4}-\d{2}-\d{2}$/.test(record.date) ? record.date : localDateKey(new Date())} required />
                          : page === "Admissions" && key === "dob" ? <input name={key} type="date" defaultValue={record?.[key] || ""} required />
                          : page === "Admissions" && ["age", "weight", "height"].includes(key) ? <input name={key} type="number" min={key === "age" ? "1" : "0"} step={key === "age" ? "1" : "0.1"} defaultValue={record?.[key] || ""} placeholder={`${t("Enter")} ${t(label).toLowerCase()}`} required />
                            : page === "Admissions" && key === "bloodGroup" ? <select name={key} defaultValue={record?.bloodGroup || ""} required><option value="">{t("Select blood group")}</option>{["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"].map((group) => <option key={group} value={group}>{group}</option>)}</select>
                              : page === "Admissions" && key === "address" ? <textarea name={key} defaultValue={record?.[key] || ""} placeholder={t("Enter address")} required />
                                : page === "Fees & Payments" && key === "name" ? <select name="name" defaultValue={record?.name || ""} required><option value="">{t("Select a student")}</option>{students.map((student) => <option key={student.id} value={student.name}>{student.name}</option>)}</select>
                                  : page === "Fees & Payments" && key === "amount" ? <input name={key} type="number" min="0.01" step="0.01" defaultValue={record ? parseFeeAmount(record.amount) : ""} placeholder={`${t("Enter")} ${t(label).toLowerCase()}`} required />
                                    : page === "Fees & Payments" && key === "date" ? <input name={key} type="date" defaultValue={record?.date && /^\d{4}-\d{2}-\d{2}$/.test(record.date) ? record.date : localDateKey(new Date())} required />
                                      : page === "Timetable" && key === "batch" ? <select name={key} defaultValue={record?.batch || batches[0]?.name || ""} required>{batches.map((batch) => <option key={batch.id} value={batch.name}>{batch.name}</option>)}</select>
                                        : page === "Timetable" && key === "day" ? <select name={key} defaultValue={record?.day || "Monday"} required>{["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((day) => <option key={day} value={day}>{t(day)}</option>)}</select>
                                          : page === "Timetable" && key === "activityType" ? <select name={key} defaultValue={record?.activityType || "Physical training"} required>{["Physical training", "Ground practice", "Theory class", "Exam"].map((type) => <option key={type} value={type}>{t(type)}</option>)}</select>
                                            : page === "Timetable" && ["startTime", "endTime"].includes(key) ? <input name={key} type="time" defaultValue={record?.[key] || ""} required />
                                              : page === "Timetable" && key === "trainer" ? <select name={key} defaultValue={record?.trainer || ""}><option value="">{t("Select trainer")}</option>{trainers.map((trainer) => <option key={trainer.id} value={trainer.name}>{trainer.name}</option>)}</select>
                                                : page === "Students" && key === "attendance" ? <input name={key} value={record?.attendance || "0%"} readOnly />
                                      : <input name={key} type={["Admissions", "Students"].includes(page) && ["phone", "parentPhone"].includes(key) ? "tel" : "text"} inputMode={["Admissions", "Students"].includes(page) && ["phone", "parentPhone"].includes(key) ? "numeric" : undefined} pattern={["Admissions", "Students"].includes(page) && ["phone", "parentPhone"].includes(key) ? "[0-9]{10}" : undefined} maxLength={["Admissions", "Students"].includes(page) && ["phone", "parentPhone"].includes(key) ? 10 : undefined} defaultValue={record?.[key] || ""} placeholder={["Admissions", "Students"].includes(page) && ["phone", "parentPhone"].includes(key) ? "10 digit mobile number" : `${t("Enter")} ${t(label).toLowerCase()}`} onChange={!record && ["Admissions", "Students"].includes(page) && ["name", "phone"].includes(key) ? (event) => updateAutomaticPrn(event, key) : ["Admissions", "Students"].includes(page) && ["phone", "parentPhone"].includes(key) ? (event) => { event.currentTarget.value = event.currentTarget.value.replace(/\D/g, "").slice(0, 10); } : undefined} required={key === "name" || (["Admissions", "Students"].includes(page) && key === "phone") || (page === "Admissions" && key === "parentPhone") || (page === "Timetable" && key !== "trainer")} />}
    </label>)}</div>
    {page === "Academy Profile" && <div className="academy-logo-editor">
      <label className="field-label">{t("Upload logo")}<input type="file" accept="image/png,image/jpeg,image/gif,image/webp" onChange={readLogo} /></label>
      {logo && <div className="academy-logo-preview"><img src={logo} alt={`${t("Academy logo")} preview`} /><button type="button" className="button button-outline" onClick={() => { setLogo(""); setFormError(""); }}>{t("Remove logo")}</button></div>}
      {formError && <div className="form-error" role="alert">{formError}</div>}
    </div>}
    {page === "Notes" && <div className="question-attachment-editor">
      <label className="field-label">{t(page === "Notes" ? "Upload notes file" : "Attach PDF or notes")}<input type="file" accept=".pdf,.txt,.md,.doc,.docx,application/pdf,text/plain,text/markdown,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={readQuestionAttachment} /></label>
      {page === "Notes"
        ? <><p>{t("Maximum upload size: 1 GB. Actual uploads may be limited by available browser storage.")}</p><p>{t("Store notes on this device only. Available browser storage may limit uploads, and notes will not sync to other devices.")}</p></>
        : <p>{t("Upload a PDF or notes file for students to download. Maximum size: 1 MB.")}</p>}
      {attachment && <div className="question-attachment-preview"><FileText size={16} /><span title={attachment.name}>{attachment.name}</span><button type="button" className="button button-outline" onClick={() => { setAttachment(null); setNoteFile(null); setFormError(""); }}>{t("Remove file")}</button></div>}
      {formError && <div className="form-error" role="alert">{formError}</div>}
    </div>}
    <div className="modal-footer"><button type="button" className="button button-outline" onClick={onClose}>{t("Cancel")}</button><button type="submit" className="button button-dark" disabled={Boolean(formError) || isSaving}><Check size={15} />{t(isSaving ? "Saving..." : page === "Notice Board" ? "Save notice" : page === "Admissions" ? (record ? "Save application" : "Add application") : record ? "Save changes" : "Add record")}</button></div>
  </form></div>;
}
