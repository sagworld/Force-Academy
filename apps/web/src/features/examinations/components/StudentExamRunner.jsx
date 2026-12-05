import { useEffect, useState } from "react";
import { Award, Check, ChevronLeft, ChevronRight, X } from "lucide-react";


import { translate } from "../../../shared/i18n/index.js";





export function StudentExamRunner({ exam, onClose, locale }) {
  const t = (value) => translate(locale, value);
  const questions = exam.questions || [];
  const [questionIndex, setQuestionIndex] = useState(0);
  const [answers, setAnswers] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [tabSwitches, setTabSwitches] = useState(0);

  useEffect(() => {
    const preventCopy = (event) => event.preventDefault();
    const preventKeys = (event) => {
      if ((event.ctrlKey || event.metaKey) && ["c", "x", "a", "p", "s", "u"].includes(event.key.toLowerCase())) event.preventDefault();
    };
    const handleVisibility = () => {
      if (document.hidden && !submitted) setTabSwitches((count) => count + 1);
    };
    document.addEventListener("contextmenu", preventCopy);
    document.addEventListener("copy", preventCopy);
    document.addEventListener("cut", preventCopy);
    document.addEventListener("keydown", preventKeys);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      document.removeEventListener("contextmenu", preventCopy);
      document.removeEventListener("copy", preventCopy);
      document.removeEventListener("cut", preventCopy);
      document.removeEventListener("keydown", preventKeys);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [submitted]);

  useEffect(() => {
    if (tabSwitches >= 2) setSubmitted(true);
  }, [tabSwitches]);

  if (!questions.length) return <div className="modal-backdrop"><div className="exam-modal"><div className="exam-modal-head"><h2>{t("No questions available")}</h2><button className="icon-button" onClick={onClose}><X size={19} /></button></div></div></div>;

  const question = questions[questionIndex];
  const correctCount = questions.filter((item, index) => answers[index] === item.answer).length;

  return <div className="modal-backdrop exam-runner" onMouseDown={(event) => event.target === event.currentTarget && !submitted && setSubmitted(true)}>
    <div className="exam-modal">
      <div className="exam-modal-head"><div><span className="modal-kicker">{t("SECURE EXAMINATION")}</span><h2>{t(exam.name)}</h2></div><span className="exam-tab-warning">{tabSwitches > 0 ? `${t("Tab switches")}: ${tabSwitches}` : t("Stay in this tab")}</span><button className="icon-button" onClick={() => submitted ? onClose() : setSubmitted(true)} aria-label={t("Close exam")}><X size={19} /></button></div>
      <div className="exam-progress"><span style={{ width: `${submitted ? 100 : ((questionIndex + 1) / questions.length) * 100}%` }} /></div>
      {submitted
        ? <div className="exam-result"><Award size={30} /><span>{tabSwitches >= 2 ? t("AUTO-SUBMITTED") : t("TEST SUBMITTED")}</span><h3>{correctCount} / {questions.length} {t("correct")}</h3><button className="button button-dark" onClick={onClose}>{t("Close results")}</button></div>
        : <>
          <div className="exam-question-top"><span>{t("QUESTION")} {questionIndex + 1} {t("OF")} {questions.length}</span></div>
          <h3>{t(question.text)}</h3>
          <div className="exam-options">{question.options.map((option, index) => <button type="button" key={option} className={answers[questionIndex] === option ? "chosen" : ""} onClick={() => setAnswers((current) => ({ ...current, [questionIndex]: option }))}><span>{String.fromCharCode(65 + index)}</span>{t(option)}{answers[questionIndex] === option && <Check size={16} />}</button>)}</div>
          <div className="exam-modal-footer"><button type="button" className="button button-outline" disabled={questionIndex === 0} onClick={() => setQuestionIndex((current) => current - 1)}><ChevronLeft size={15} />{t("Previous")}</button><span>{t("Question")} {questionIndex + 1} {t("of")} {questions.length}</span><button type="button" className="button button-dark" onClick={() => questionIndex === questions.length - 1 ? setSubmitted(true) : setQuestionIndex((current) => current + 1)}>{t(questionIndex === questions.length - 1 ? "Submit test" : "Next question")} {questionIndex !== questions.length - 1 && <ChevronRight size={15} />}</button></div>
        </>}
    </div>
  </div>;
}
