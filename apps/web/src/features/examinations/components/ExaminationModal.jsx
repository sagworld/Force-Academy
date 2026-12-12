import { useRef, useState } from "react";
import { Check, Plus, Trash2, Upload, X } from "lucide-react";
import { translate } from "../../../shared/i18n/index.js";
import { uploadFile } from "../../../services/fileService.js";

function blankQuestion() {
  return { text: "", options: ["", "", "", ""], correctIndex: -1 };
}

function istInputToIso(value) {
  if (!value) return null;
  const date = new Date(`${value}:00+05:30`);
  if (!Number.isFinite(date.getTime())) throw new Error("Enter a valid India Standard Time.");
  return date.toISOString();
}

export function ExaminationModal({
  record, batches = [], onClose, onSave, locale, connectorMode = false,
}) {
  const t = (value) => translate(locale, value);
  const formRef = useRef(null);
  const [questions, setQuestions] = useState(() => record?.questions?.length
    ? record.questions.map((question) => ({
      text: question.text,
      options: [...question.options],
      correctIndex: question.correctIndex,
    }))
    : Array.from({ length: 5 }, blankQuestion));
  const [notesName, setNotesName] = useState("");
  const [notesText, setNotesText] = useState("");
  const [isReadingNotes, setIsReadingNotes] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [attachmentFileId, setAttachmentFileId] = useState(record?.attachment?.id || "");
  const [attachmentName, setAttachmentName] = useState(record?.attachment?.name || "");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  function resizeQuestions(value) {
    const count = Math.max(0, Math.min(100, Number(value) || 0));
    setQuestions((current) => count <= current.length
      ? current.slice(0, count)
      : [...current, ...Array.from({ length: count - current.length }, blankQuestion)]);
  }

  function updateQuestion(index, patch) {
    setQuestions((current) => current.map((question, questionIndex) =>
      questionIndex === index ? { ...question, ...patch } : question));
  }

  function updateOption(questionIndex, optionIndex, value) {
    setQuestions((current) => current.map((question, index) => {
      if (index !== questionIndex) return question;
      return {
        ...question,
        options: question.options.map((option, currentIndex) =>
          currentIndex === optionIndex ? value : option),
      };
    }));
  }

  async function readNotesFile(event) {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    setError("");
    setNotesName(file.name);
    setIsReadingNotes(true);
    try {
      let text = "";
      const extension = file.name.split(".").pop()?.toLowerCase();
      if (["txt", "md"].includes(extension)) {
        text = await file.text();
      } else if (extension === "docx") {
        const mammoth = await import("mammoth/mammoth.browser");
        const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
        text = result.value;
      } else if (extension === "pdf") {
        const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
        pdfjs.GlobalWorkerOptions.workerSrc = new URL(
          "pdfjs-dist/legacy/build/pdf.worker.min.mjs",
          import.meta.url,
        ).toString();
        const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
        const pages = [];
        for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
          const page = await pdf.getPage(pageNumber);
          const content = await page.getTextContent();
          pages.push(content.items.map((item) => item.str).join(" "));
        }
        text = pages.join("\n");
      } else {
        throw new Error("Unsupported notes format.");
      }
      if (!text.trim()) throw new Error("No readable text found.");
      setNotesText(text);
    } catch {
      setNotesName("");
      setNotesText("");
      setError(t("Could not read the notes file. Upload a PDF, DOCX, TXT, or MD file."));
    } finally {
      setIsReadingNotes(false);
    }
  }

  async function handleAttachment(event) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setError("");
    setIsUploading(true);
    try {
      const uploaded = await uploadFile(file, "exam_attachment");
      setAttachmentFileId(uploaded.id);
      setAttachmentName(uploaded.name);
    } catch (uploadError) {
      setError(uploadError.message || t("Could not upload the examination attachment."));
    } finally {
      setIsUploading(false);
      input.value = "";
    }
  }

  async function submit(event, status) {
    event.preventDefault();
    if (isSaving || isUploading || isReadingNotes) return;
    setError("");
    const values = Object.fromEntries(new FormData(formRef.current).entries());
    if (!String(values.title || "").trim() || !String(values.subject || "").trim()
      || !values.scheduledAt || Number(values.durationMinutes) < 1
      || Number(values.durationMinutes) > 600) {
      setError(t("Enter a title, subject, valid schedule, and duration from 1 to 600 minutes."));
      return;
    }
    const hasQuestionContent = (question) =>
      question.text.trim() || question.options.some((option) => option.trim())
      || question.correctIndex >= 0;
    const filledQuestions = questions.filter(hasQuestionContent);
    const completeQuestions = filledQuestions.every((question) =>
      question.text.trim() && question.options.length >= 2
      && question.options.every((option) => option.trim())
      && question.correctIndex >= 0 && question.correctIndex < question.options.length);
    if (!completeQuestions) {
      setError(t("Complete every question, provide 2 to 6 options, and choose the correct option."));
      return;
    }
    if (status === "Scheduled" && filledQuestions.length === 0) {
      setError(t("Add at least one complete question before scheduling."));
      return;
    }
    const selectedBatchIds = Array.from(
      formRef.current.querySelectorAll('input[name="batchIds"]:checked'),
    ).map((input) => input.value);
    if (status === "Scheduled" && selectedBatchIds.length === 0) {
      setError(t("Select at least one batch before scheduling."));
      return;
    }
    let scheduledAt;
    let closesAt;
    try {
      scheduledAt = istInputToIso(values.scheduledAt);
      closesAt = istInputToIso(values.closesAt);
      if (closesAt && closesAt <= scheduledAt) {
        throw new Error(t("Closing time must be after the scheduled time."));
      }
    } catch (dateError) {
      setError(dateError.message);
      return;
    }
    setIsSaving(true);
    try {
      await onSave({
        ...record,
        title: values.title,
        subject: values.subject,
        description: values.description || null,
        scheduledAt,
        closesAt,
        durationMinutes: Number(values.durationMinutes),
        batchIds: selectedBatchIds,
        ...(!connectorMode ? { attachmentFileId: attachmentFileId || null } : {}),
        questions: filledQuestions.map((question) => ({
          text: question.text.trim(),
          options: question.options.map((option) => option.trim()),
          correctIndex: question.correctIndex,
        })),
      }, status);
    } catch (saveError) {
      setError(saveError.message || t("Could not save this examination."));
    } finally {
      setIsSaving(false);
    }
  }

  return <div
    className="modal-backdrop"
    onMouseDown={(event) => event.target === event.currentTarget && !isSaving && onClose()}
  >
    <form
      ref={formRef}
      className="record-modal examination-builder-modal"
      onSubmit={(event) => submit(event, "Draft")}
    >
      <div className="modal-heading">
        <div>
          <span className="modal-kicker">{t(record ? "EDIT EXAMINATION" : "NEW EXAMINATION")}</span>
          <h2>{t(record ? "Edit examination" : "Create examination")}</h2>
        </div>
        <button type="button" className="icon-button" onClick={onClose} aria-label={t("Close dialog")}>
          <X size={19} />
        </button>
      </div>
      <div className="modal-fields examination-details">
        <label className="field-label">{t("Examination name")}
          <input name="title" defaultValue={record?.title || record?.name || ""} maxLength="200" required />
        </label>
        <label className="field-label">{t("Subject")}
          <input name="subject" defaultValue={record?.subject || ""} maxLength="120" required />
        </label>
        <label className="field-label">{t("Schedule (IST)")}
          <input name="scheduledAt" type="datetime-local" defaultValue={record?.dateTime || ""} required />
        </label>
        <label className="field-label">{t("Close time (IST, optional)")}
          <input name="closesAt" type="datetime-local" defaultValue={record?.closesAtInput || ""} />
        </label>
        <label className="field-label">{t("Duration in minutes")}
          <input name="durationMinutes" type="number" min="1" max="600"
            defaultValue={record?.durationMinutes || 30} required />
        </label>
        <label className="field-label">{t("Number of questions")}
          <input type="number" min="0" max="100" value={questions.length}
            onChange={(event) => resizeQuestions(event.target.value)} />
        </label>
      </div>
      <label className="field-label">{t("Description")}
        <textarea name="description" rows="2" maxLength="4000" defaultValue={record?.description || ""} />
      </label>
      <fieldset className="examination-batch-picker">
        <legend>{t("Batches")}</legend>
        {batches.map((batch) => (
          <label key={batch.id}>
            <input type="checkbox" name="batchIds" value={batch.id}
              defaultChecked={(record?.batchIds || []).includes(batch.id)} />
            {t(batch.name)}
          </label>
        ))}
        {batches.length === 0 && <span>{t("No assigned batches are available.")}</span>}
      </fieldset>
      {!connectorMode && <div className="examination-notes-generator">
        <div className="examination-notes-copy">
          <b>{t("Attach exam file")}</b>
          <span>{t("PDF, TXT, MD, DOC, or DOCX · up to 5 MB")}</span>
          {attachmentName && <span>{attachmentName}</span>}
        </div>
        <label className="examination-notes-upload">
          <Upload size={16} /><span>{isUploading ? t("Uploading...") : t("Choose exam file")}</span>
          <input type="file" accept=".pdf,.txt,.md,.doc,.docx" onChange={handleAttachment} disabled={isUploading} />
        </label>
      </div>}
      <div className="examination-notes-generator">
        <div className="examination-notes-copy">
          <b>{t("Review notes and suggest questions")}</b>
          <span>{t("PDF, DOCX, TXT, or MD notes stay in this browser for reference.")}</span>
          {notesText && <span>{t("Reference loaded")}: {notesText.length} {t("characters")}</span>}
        </div>
        <label className="examination-notes-upload">
          <Upload size={16} /><span>{isReadingNotes ? t("Reading notes...") : notesName || t("Choose notes file")}</span>
          <input type="file"
            accept=".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown"
            onChange={readNotesFile} disabled={isReadingNotes} />
        </label>
      </div>
      <div className="examination-question-builder">
        <div className="examination-builder-heading">
          <div><b>{t("Question set")}</b><span>{questions.length} {t("questions")}</span></div>
          <button type="button" className="button button-outline" disabled={questions.length >= 100}
            onClick={() => resizeQuestions(questions.length + 1)}>
            <Plus size={14} />{t("Add question")}
          </button>
        </div>
        {questions.map((question, index) => (
          <section className="examination-question-editor" key={index}>
            <div className="examination-question-title">
              <b>{t("Question")} {index + 1}</b>
              <button type="button" className="icon-button" aria-label={t("Remove question")}
                onClick={() => setQuestions((current) => current.filter((_, itemIndex) => itemIndex !== index))}>
                <Trash2 size={15} />
              </button>
            </div>
            <label className="field-label">{t("Question")}
              <input value={question.text} maxLength="1000"
                onChange={(event) => updateQuestion(index, { text: event.target.value })} />
            </label>
            <div className="examination-options-editor">
              {question.options.map((option, optionIndex) => (
                <label className="examination-option" key={optionIndex}>
                  <input type="radio" name={`correct-${index}`}
                    checked={question.correctIndex === optionIndex}
                    onChange={() => updateQuestion(index, { correctIndex: optionIndex })} />
                  <span>{String.fromCharCode(65 + optionIndex)}</span>
                  <input value={option} maxLength="300"
                    onChange={(event) => updateOption(index, optionIndex, event.target.value)} />
                  <button type="button" className="icon-button" aria-label={t("Remove option")}
                    disabled={question.options.length <= 2}
                    onClick={() => {
                      const options = question.options.filter((_, itemIndex) => itemIndex !== optionIndex);
                      const correctIndex = question.correctIndex === optionIndex
                        ? -1
                        : question.correctIndex > optionIndex ? question.correctIndex - 1 : question.correctIndex;
                      updateQuestion(index, { options, correctIndex });
                    }}>
                    <X size={14} />
                  </button>
                </label>
              ))}
            </div>
            <button type="button" className="text-button" disabled={question.options.length >= 6}
              onClick={() => updateQuestion(index, { options: [...question.options, ""] })}>
              <Plus size={14} />{t("Add option")}
            </button>
          </section>
        ))}
      </div>
      {error && <div className="form-error examination-form-error" role="alert">{error}</div>}
      <div className="modal-footer">
        <button type="button" className="button button-outline" onClick={onClose} disabled={isSaving}>
          {t("Cancel")}
        </button>
        {!connectorMode && <button type="button" className="button button-outline" disabled={isSaving || isUploading || isReadingNotes}
          onClick={(event) => submit(event, "Draft")}>
          {t("Save draft")}
        </button>}
        <button type="button" className="button button-dark" disabled={isSaving || isUploading || isReadingNotes}
          onClick={(event) => submit(event, "Scheduled")}>
          <Check size={15} />{t(connectorMode ? "Send for approval" : "Schedule")}
        </button>
      </div>
    </form>
  </div>;
}
