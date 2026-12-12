import { useMemo, useState } from "react";
import { Check, X } from "lucide-react";
import { translate } from "../../../shared/i18n/index.js";
import { localDateKey, parseFeeAmount, formatFeeAmount } from "../../../shared/utils/index.js";
import { getFileContentUrl, uploadFile } from "../../../services/fileService.js";

const API_BACKED_PAGES = new Set([
  "Courses", "Students", "Teachers & Trainers", "Batches & Classes",
  "Notice Board", "Ground Management", "Timetable", "Admissions",
]);

export function RecordModal({
  page, record, students = [], batches = [], trainers = [], courses = [],
  canForce = false, onClose, onSave, locale, user,
}) {
  const t = (value) => translate(locale, value);
  const initialCourse = page === "Admissions"
    ? record?.courseId || courses[0]?.id || ""
    : record
      ? record.courseId || ""
      : courses[0]?.id || "";
  const initialBatch = record?.batchId || "";
  const initialAudience = record?.audienceType
    || (user?.role === "teacher" ? "batch"
      : record?.audience && !["All students", "All batches"].includes(record.audience) ? "batch" : "all");
  const [selectedCourse, setSelectedCourse] = useState(initialCourse);
  const [selectedBatch, setSelectedBatch] = useState(initialBatch);
  const [selectedAudience, setSelectedAudience] = useState(initialAudience);
  const [formError, setFormError] = useState("");
  const [forceRetry, setForceRetry] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [photoFileId, setPhotoFileId] = useState(record?.photoFileId ?? null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const isAdmission = page === "Admissions";
  const availableBatches = batches.filter((batch) => batch.courseId === selectedCourse);

  const fields = useMemo(() => {
    const defaults = {
      Courses: [["name", "Course name"], ["feeAmount", "Default fee"], ["status", "Status"]],
      "Notice Board": user?.role === "teacher"
        ? [["title", "Notice title"], ["description", "Notice message"], ["batchId", "Batch"], ["publishedOn", "Notice date"]]
        : [["title", "Notice title"], ["description", "Notice message"], ["audienceType", "Audience"], ["batchId", "Batch"], ["publishedOn", "Notice date"], ["status", "Status"]],
      Students: [["name", "Full name"], ["email", "Email"], ["phone", "Phone number"], ["parentPhone", "Parents number"], ["courseId", "Course"], ["batchId", "Batch"], ["joinedOn", "Joined on"], ...(record ? [["prn", "PRN Number"]] : []), ["status", "Status"]],
      Admissions: [["name", "Applicant name"], ["phone", "Phone number"], ["email", "Email"], ["parentPhone", "Parents number"], ["courseId", "Course"], ["batchId", "Batch"], ["courseFee", "Course fee"], ["appliedOn", "Application date"], ["status", "Status"]],
      "Batches & Classes": [["name", "Batch name"], ["courseId", "Course"], ...(record ? [["feeAmount", "Course fee"]] : []), ["trainerId", "Lead trainer"], ["scheduleText", "Schedule"], ["startTime", "Start time"], ["endTime", "End time"], ["status", "Status"]],
      Timetable: [["batchId", "Batch"], ["dayOfWeek", "Day"], ["startTime", "Start time"], ["endTime", "End time"], ["activityType", "Session type"], ["title", "Activity name"], ["location", "Location"], ["trainerId", "Trainer"], ["status", "Status"]],
      "Class Attendance": [["name", "Student name"], ["batch", "Batch"], ["date", "Date"], ["time", "Check-in time"], ["status", "Attendance status"]],
      "Ground Management": [["name", "Facility name"], ["type", "Activity type"], ["schedule", "Schedule"], ["capacity", "Capacity"], ["status", "Availability"]],
      "Fees & Payments": [["name", "Student name"], ["description", "Payment description"], ["amount", "Amount"], ["date", "Payment date"], ["status", "Payment status"]],
      "Teachers & Trainers": [["name", "Trainer name"], ...(!record ? [["loginId", "Login ID"]] : []), ["email", "Email"], ["phone", "Phone number"], ["roleTitle", "Role"], ["specialization", "Specialization"], ["batchIds", "Assigned course & batches"], ["status", "Availability"]],
      Examinations: [["name", "Examination name"], ["subject", "Subject"], ["date", "Date and time"], ["duration", "Duration"], ["students", "Candidates"], ["status", "Status"]],
      "Results & Rankings": [["name", "Student name"], ["score", "Score"], ["percentile", "Percentile"], ["batch", "Batch"], ["status", "Performance"]],
    };
    return defaults[page] || [];
  }, [page, record, user]);

  async function submit(event, force = false) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const values = Object.fromEntries(formData.entries());
    const updated = { ...record, ...values };
    if (page === "Notice Board" && user?.role === "teacher") {
      updated.audienceType = "batch";
      updated.status = "Published";
    }
    if (page === "Students") {
      updated.joinedOn = values.joinedOn || localDateKey(new Date());
      updated.courseId = values.courseId || null;
      updated.batchId = values.batchId || null;
      updated.photoFileId = photoFileId;
    }

    if (isAdmission) {
      if (values.status === "Approved" && !values.courseId) {
        setFormError(t("A course is required before approving an admission"));
        return;
      }
      const courseFee = values.courseFee === "" ? null : Number(values.courseFee);
      if (courseFee !== null && (!Number.isFinite(courseFee) || courseFee < 0)) {
        setFormError(t("Enter a valid course fee."));
        return;
      }
      updated.email = values.email || null;
      updated.parentPhone = values.parentPhone || null;
      updated.courseId = values.courseId || null;
      updated.batchId = values.batchId || null;
      updated.courseFee = courseFee;
      updated.appliedOn = values.appliedOn || localDateKey(new Date());
    }
    if (page === "Batches & Classes") {
      const hasStartTime = Boolean(values.startTime);
      const hasEndTime = Boolean(values.endTime);
      if ((!record && (!hasStartTime || !hasEndTime)) || hasStartTime !== hasEndTime) {
        setFormError(t("Enter both start and end times."));
        return;
      }
      if (hasStartTime && values.startTime >= values.endTime) {
        setFormError(t("End time must be later than start time."));
        return;
      }
      updated.startTime = values.startTime || null;
      updated.endTime = values.endTime || null;
      if (values.feeAmount !== undefined) {
        const courseFee = Number(values.feeAmount);
        if (!Number.isFinite(courseFee) || courseFee <= 0) {
          setFormError(t("Enter a course fee greater than zero."));
          return;
        }
        updated.feeAmount = courseFee;
      }
      updated.trainerId = values.trainerId || null;
    }
    if (page === "Notice Board") {
      if (user?.role === "teacher") {
        updated.audienceType = "batch";
        updated.batchId = values.batchId || null;
        updated.status = "Published";
      } else if (values.audienceType === "batch") updated.batchId = values.batchId || null;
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
    if (page === "Teachers & Trainers") {
      updated.color = record?.color || "sage";
      updated.batchIds = formData.getAll("batchIds");
    }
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

  async function uploadStudentPhoto(event) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    setUploadingPhoto(true);
    setFormError("");
    try {
      const uploaded = await uploadFile(file, "student_photo");
      setPhotoFileId(uploaded.id);
    } catch (error) {
      setFormError(error?.message || t("Could not upload the student photo."));
    } finally {
      setUploadingPhoto(false);
    }
  }

  const entity = page === "Notice Board" ? "notice" : page === "Courses" ? "course" : page === "Students" ? "student" : page === "Teachers & Trainers" ? "trainer" : page === "Fees & Payments" ? "payment" : page === "Batches & Classes" ? "batch" : page === "Ground Management" ? "facility" : page === "Notes" ? "note" : page === "Academy Profile" ? "academy profile" : page === "Admissions" ? "application" : page === "Examinations" ? "examination" : "record";
  const statuses = isAdmission
    ? record?.status === "Reviewing"
      ? ["Reviewing", "Not Approved", "Approved"]
      : record?.status === "Not Approved"
        ? ["Not Approved", "Reviewing", "Approved"]
        : ["New", "Reviewing", "Not Approved", "Approved"]
    : {
    Courses: ["Active", "Inactive"],
    "Notice Board": ["Published", "Draft"],
    Students: ["Active", "Inactive"],
    Admissions: ["New", "Reviewing", "Not Approved"],
    "Batches & Classes": ["In progress", "Completed"],
    Timetable: ["Scheduled", "Cancelled"],
    "Class Attendance": ["Present", "Absent", "Late"],
    "Ground Management": ["Available", "In use"],
    "Fees & Payments": ["Paid", "Overdue"],
    "Teachers & Trainers": ["On duty", "On leave"],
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
    if (["Students", "Admissions"].includes(page) && key === "courseId") {
      return <select name={key} value={selectedCourse} onChange={(event) => {
        setSelectedCourse(event.target.value);
        setSelectedBatch("");
      }}>
        <option value="">{t("Select course")}</option>
        {page === "Students" && record?.courseId && !courses.some((course) => course.id === record.courseId) && <option value={record.courseId}>{record.courseName || t("Deleted course")}</option>}
        {courses.map((course) => <option key={course.id} value={course.id}>{course.name}</option>)}
      </select>;
    }
    if (["Students", "Admissions"].includes(page) && key === "batchId") {
      return <select name={key} value={selectedBatch} onChange={(event) => setSelectedBatch(event.target.value)}>
        <option value="">{t("No batch")}</option>
        {page === "Students" && record?.batchId && !availableBatches.some((batch) => batch.id === record.batchId) && <option value={record.batchId}>{record.batchName || t("Deleted batch")}</option>}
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
    if (page === "Teachers & Trainers" && key === "batchIds") {
      return <fieldset key={key} className="trainer-batch-assignments">
        <legend>{t(label)}</legend>
        <p>{t("Select one or more batches for this trainer.")}</p>
        {batches.length > 0
          ? <div className="trainer-batch-assignment-list">{batches.map((batch) => {
            const assignedElsewhere = typeof batch.trainerId === "string"
              && batch.trainerId !== record?.id;
            const courseName = batch.courseName
              || courses.find((course) => course.id === batch.courseId)?.name
              || t("Course unavailable");
            const trainerName = batch.trainerName
              || trainers.find((trainer) => trainer.id === batch.trainerId)?.name
              || t("another trainer");
            return <label className="trainer-batch-assignment" key={batch.id}>
              <input
                type="checkbox"
                name="batchIds"
                value={batch.id}
                defaultChecked={batch.trainerId === record?.id}
                disabled={assignedElsewhere}
              />
              <span><b>{batch.name}</b><small>{courseName}</small>
                {assignedElsewhere && <small>{t("Assigned to")} {trainerName}</small>}
              </span>
            </label>;
          })}</div>
          : <p>{t("Create a course and batch before assigning one to a trainer.")}</p>}
      </fieldset>;
    }
    if (page === "Batches & Classes" && key === "feeAmount") {
      return <input name={key} type="number" min="0.01" step="0.01" defaultValue={record?.feeAmount ?? ""} placeholder={t("Enter course fee in rupees")} required />;
    }
    if (page === "Batches & Classes" && ["startTime", "endTime"].includes(key)) {
      return <input name={key} type="time" defaultValue={record?.[key] || ""} required={!record} />;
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
    if (page === "Admissions" && key === "courseFee") {
      return <input name={key} type="number" min="0" step="0.01" defaultValue={record?.courseFee ?? ""} placeholder={t("Optional course fee in rupees")} />;
    }
    if (page === "Admissions" && key === "appliedOn") {
      return <input name={key} type="date" defaultValue={record?.appliedOn || localDateKey(new Date())} required />;
    }
    if (page === "Admissions" && key === "email") {
      return <input name={key} type="email" maxLength="254" defaultValue={record?.email || ""} placeholder={t("Optional email")} />;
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
      const required = key === "phone";
      const admission = page === "Admissions";
      return <input name={key} type="tel" inputMode={admission ? "numeric" : undefined} pattern={admission ? "[0-9]{10}" : undefined} maxLength={admission ? 10 : 40} defaultValue={record?.[key] || ""} placeholder={t("Enter phone number")} required={required} />;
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
    if (page === "Admissions" && key === "name") {
      return <input
        name={key}
        type="text"
        maxLength={120}
        pattern={"[\\p{L}\\p{M}][\\p{L}\\p{M}\\s.'’\\-]*"}
        defaultValue={record?.[key] || ""}
        placeholder={`${t("Enter")} ${t(label).toLowerCase()}`}
        required
      />;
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
        if (page === "Teachers & Trainers" && key === "batchIds") return renderInput(key, label);
        return <label className="field-label" key={key}>{t(label)}{renderInput(key, label)}</label>;
      })}</div>
      {page === "Students" && <div className="question-attachment-editor">
        <label className="field-label">{t("Student photo")}
          <input type="file" accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" disabled={uploadingPhoto || isSaving} onChange={uploadStudentPhoto} />
        </label>
        <p>{t("PNG, JPEG, or WEBP; maximum 1 MB.")}</p>
        {uploadingPhoto && <p role="status">{t("Uploading photo...")}</p>}
        {photoFileId && <div className="question-attachment-preview">
          <img src={getFileContentUrl(photoFileId)} alt={t("Student photo preview")} style={{ width: 52, height: 52, borderRadius: "50%", objectFit: "cover" }} />
          <button type="button" className="button button-outline" disabled={isSaving || uploadingPhoto} onClick={() => setPhotoFileId(null)}>{t("Remove photo")}</button>
        </div>}
      </div>}
      {formError && <div className="form-error" role="alert">{formError}</div>}
      <div className="modal-footer">
        <button type="button" className="button button-outline" onClick={onClose}>{t("Cancel")}</button>
        {forceRetry && <button type="submit" className="button button-outline" value="force" disabled={isSaving}>{t("Save anyway")}</button>}
        <button type="submit" className="button button-dark" disabled={isSaving || uploadingPhoto}><Check size={15} />{t(isSaving ? "Saving..." : page === "Notice Board" ? "Save notice" : page === "Admissions" ? (record ? "Save application" : "Add application") : record ? "Save changes" : "Add record")}</button>
      </div>
    </form>
  </div>;
}
