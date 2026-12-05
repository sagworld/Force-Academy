import { useEffect, useState } from "react";
import { Check, Upload, X } from "lucide-react";


import { translate } from "../../../shared/i18n/index.js";





export function ExaminationModal({ record, batches = [], onClose, onSave, locale }) {
  const t = (value) => translate(locale, value);
  const [questionCount, setQuestionCount] = useState(record?.questionCount || 5);
  const [notesName, setNotesName] = useState(record?.notes?.name || "");
  const [notesText, setNotesText] = useState(record?.notes?.text || "");
  const [isGenerating, setIsGenerating] = useState(false);
  const [questions, setQuestions] = useState(() => {
    if (record?.questions?.length) return record.questions;
    return Array.from({ length: 5 }, () => ({ text: "", options: ["", "", "", ""], answer: "" }));
  });
  const [error, setError] = useState("");

  useEffect(() => {
    setQuestions((current) => {
      if (questionCount <= current.length) return current.slice(0, questionCount);
      return [...current, ...Array.from({ length: questionCount - current.length }, () => ({ text: "", options: ["", "", "", ""], answer: "" }))];
    });
  }, [questionCount]);

  function updateQuestion(index, patch) {
    setQuestions((current) => current.map((question, questionIndex) =>
      questionIndex === index ? { ...question, ...patch } : question));
  }

  function updateOption(questionIndex, optionIndex, value) {
    setQuestions((current) => current.map((question, index) => {
      if (index !== questionIndex) return question;
      const options = question.options.map((option, currentIndex) => currentIndex === optionIndex ? value : option);
      const oldSelected = question.answer;
      return { ...question, options, answer: oldSelected === question.options[optionIndex] ? value : oldSelected };
    }));
  }

  async function readNotesFile(event) {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    setError("");
    setNotesName(file.name);
    setIsGenerating(true);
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
        pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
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
    } catch (readError) {
      setNotesName("");
      setNotesText("");
      setError(t("Could not read the notes file. Upload a PDF, DOCX, TXT, or MD file."));
    } finally {
      setIsGenerating(false);
    }
  }


  function submit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget).entries());
    const cleanedQuestions = questions.map((question) => ({
      text: question.text.trim(),
      options: question.options.map((option) => option.trim()),
      answer: question.answer,
    }));
    if (!cleanedQuestions.every((question) => question.text && question.options.every(Boolean) && question.answer)) {
      setError(t("Complete every question, all four options, and the correct answer."));
      return;
    }
    if (!cleanedQuestions.every((question) => question.options.includes(question.answer))) {
      setError(t("Each correct answer must match one of the four options."));
      return;
    }
    onSave({
      ...record,
      name: values.name,
      subject: values.subject,
      date: values.date,
      duration: values.duration,
      students: `${values.students} enrolled`,
      batch: values.batch,
      status: values.status,
      questionCount: cleanedQuestions.length,
      questions: cleanedQuestions,
      notes: notesName ? { name: notesName, text: notesText } : record?.notes,
    });
  }

  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <form className="record-modal examination-builder-modal" onSubmit={submit}>
      <div className="modal-heading"><div><span className="modal-kicker">{t(record ? "EDIT EXAMINATION" : "NEW EXAMINATION")}</span><h2>{t(record ? "Edit examination" : "Create examination")}</h2></div><button type="button" className="icon-button" onClick={onClose} aria-label={t("Close dialog")}><X size={19} /></button></div>
      <div className="modal-fields examination-details">
        <label className="field-label">{t("Examination name")}<input name="name" defaultValue={record?.name || ""} placeholder={t("Enter examination name")} required /></label>
        <label className="field-label">{t("Subject")}<input name="subject" defaultValue={record?.subject || ""} placeholder={t("Enter subject")} required /></label>
        <label className="field-label">{t("Date and time")}<input name="date" type="datetime-local" defaultValue={record?.dateTime || ""} required /></label>
        <label className="field-label">{t("Duration")}<select name="duration" defaultValue={record?.duration || "30 min"}>{["15 min", "30 min", "45 min", "60 min", "90 min"].map((duration) => <option key={duration} value={duration}>{t(duration)}</option>)}</select></label>
        <label className="field-label">{t("Batch")}<select name="batch" defaultValue={record?.batch || batches[0]?.name || ""}>{batches.map((batch) => <option key={batch.id} value={batch.name}>{t(batch.name)}</option>)}</select></label>
        <label className="field-label">{t("Candidates")}<input name="students" type="number" min="1" defaultValue={record?.students?.match(/\d+/)?.[0] || ""} placeholder={t("Number of candidates")} required /></label>
        <label className="field-label">{t("Status")}<select name="status" defaultValue={record?.status || "Upcoming"}>{["Upcoming", "Completed"].map((status) => <option key={status} value={status}>{t(status)}</option>)}</select></label>
        <label className="field-label">{t("Number of questions")}<input type="number" min="1" max="100" value={questionCount} onChange={(event) => setQuestionCount(Math.max(1, Math.min(100, Number(event.target.value) || 1)))} /></label>
      </div>
      <div className="examination-notes-generator">
        <div className="examination-notes-copy"><b>{t("Attach examination notes")}</b><span>{t("Upload PDF, DOCX, TXT, or MD for reference.")}</span></div>
        <label className="examination-notes-upload"><Upload size={16} /><span>{isGenerating ? t("Reading notes...") : notesName || t("Choose notes file")}</span><input type="file" accept=".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown" onChange={readNotesFile} /></label>
      </div>
      <div className="examination-question-builder">
        <div className="examination-builder-heading"><div><b>{t("Question set")}</b><span>{questionCount} {t("questions")}</span></div></div>
        {questions.map((question, index) => <section className="examination-question-editor" key={index}>
          <div className="examination-question-title"><b>{t("Question")} {index + 1}</b><span>{t("Select the correct option")}</span></div>
          <label className="field-label">{t("Question")}<input value={question.text} onChange={(event) => updateQuestion(index, { text: event.target.value, answer: question.answer })} placeholder={t("Enter question")} required /></label>
          <div className="examination-options-editor">
            {question.options.map((option, optionIndex) => <label className="examination-option" key={optionIndex}>
              <input type="radio" name={`answer-${index}`} checked={question.answer === option && option !== ""} onChange={() => updateQuestion(index, { answer: option })} disabled={!option.trim()} />
              <span>{String.fromCharCode(65 + optionIndex)}</span>
              <input value={option} onChange={(event) => updateOption(index, optionIndex, event.target.value)} placeholder={`${t("Option")} ${String.fromCharCode(65 + optionIndex)}`} required />
            </label>)}
          </div>
        </section>)}
      </div>
      {error && <div className="form-error examination-form-error" role="alert">{error}</div>}
      <div className="modal-footer"><button type="button" className="button button-outline" onClick={onClose}>{t("Cancel")}</button><button type="submit" className="button button-dark"><Check size={15} />{t(record ? "Save examination" : "Create examination")}</button></div>
    </form>
  </div>;
}
