import { useCallback, useEffect, useRef, useState } from "react";
import { Award, Check, ChevronLeft, ChevronRight, Clock3, X } from "lucide-react";
import { translate } from "../../../shared/i18n/index.js";
import {
  getExamAttempt, saveExamAnswers, startExamAttempt, submitExamAttempt,
} from "../services/examinationService.js";

function formatRemaining(milliseconds) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`
    : `${minutes}:${String(remainder).padStart(2, "0")}`;
}

export function StudentExamRunner({ exam, onClose, locale }) {
  const t = useCallback((value) => translate(locale, value), [locale]);
  const [attempt, setAttempt] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [answers, setAnswers] = useState({});
  const [questionIndex, setQuestionIndex] = useState(0);
  const [tabSwitches, setTabSwitches] = useState(0);
  const [remaining, setRemaining] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const answersRef = useRef({});
  const violationCountRef = useRef(0);
  const serverOffsetRef = useRef(0);
  const submittingRef = useRef(false);

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const started = await startExamAttempt(exam.id);
        const current = await getExamAttempt(started.attemptId);
        if (!active) return;
        const currentQuestions = current.questions || started.questions || [];
        const currentAnswers = Object.fromEntries(
          (current.answers || []).map((answer) => [answer.questionId, answer.selectedIndex]),
        );
        serverOffsetRef.current = Date.parse(current.serverTime || started.serverTime) - Date.now();
        answersRef.current = currentAnswers;
        setAnswers(currentAnswers);
        setAttempt({ ...started, ...current });
        setQuestions(currentQuestions);
      } catch (caughtError) {
        if (active) setError(caughtError.message || t("Could not start this examination."));
      }
    }
    initialize();
    return () => { active = false; };
  }, [exam.id, t]);

  const submit = useCallback(async (count = violationCountRef.current) => {
    if (!attempt?.attemptId || submittingRef.current || attempt.status !== "InProgress") return;
    submittingRef.current = true;
    setBusy(true);
    setError("");
    try {
      await submitExamAttempt(attempt.attemptId, {
        answers: Object.entries(answersRef.current).map(([questionId, selectedIndex]) => ({
          questionId,
          selectedIndex,
        })),
        violationCount: count,
      });
      const current = await getExamAttempt(attempt.attemptId);
      setAttempt((previous) => ({ ...previous, ...current }));
      setQuestions(current.questions || questions);
      answersRef.current = Object.fromEntries(
        (current.answers || []).map((answer) => [answer.questionId, answer.selectedIndex]),
      );
      setAnswers(answersRef.current);
    } catch (caughtError) {
      setError(caughtError.message || t("Could not submit this examination."));
      submittingRef.current = false;
    } finally {
      setBusy(false);
    }
  }, [attempt, questions, t]);

  useEffect(() => {
    if (!attempt?.attemptId || attempt.status !== "InProgress") return undefined;
    const timer = window.setInterval(() => {
      const timeLeft = Date.parse(attempt.deadlineAt)
        - (Date.now() + serverOffsetRef.current);
      setRemaining(timeLeft);
      if (timeLeft <= 0) submit();
    }, 1000);
    return () => window.clearInterval(timer);
  }, [attempt, submit]);

  useEffect(() => {
    if (!attempt?.attemptId || attempt.status !== "InProgress"
      || Object.keys(answers).length === 0) return undefined;
    const timeout = window.setTimeout(() => {
      saveExamAnswers(attempt.attemptId, Object.entries(answers).map(([questionId, selectedIndex]) => ({
        questionId,
        selectedIndex,
      }))).catch((caughtError) => {
        setError(caughtError.message || t("Could not save your answers."));
      });
    }, 500);
    return () => window.clearTimeout(timeout);
  }, [answers, attempt, t]);

  useEffect(() => {
    const preventCopy = (event) => event.preventDefault();
    const preventKeys = (event) => {
      if ((event.ctrlKey || event.metaKey)
        && ["c", "x", "a", "p", "s", "u"].includes(event.key.toLowerCase())) {
        event.preventDefault();
      }
    };
    const handleVisibility = () => {
      if (!document.hidden || submittingRef.current || attempt?.status !== "InProgress") return;
      violationCountRef.current += 1;
      setTabSwitches(violationCountRef.current);
      if (violationCountRef.current >= 2) submit(violationCountRef.current);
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
  }, [attempt, submit]);

  function chooseAnswer(questionId, selectedIndex) {
    const updated = { ...answersRef.current, [questionId]: selectedIndex };
    answersRef.current = updated;
    setAnswers(updated);
    setError("");
  }

  const submitted = attempt && attempt.status !== "InProgress";
  const question = questions[questionIndex];

  return <div className="modal-backdrop exam-runner" onMouseDown={(event) => {
    if (event.target === event.currentTarget && !busy) onClose();
  }}>
    <div className="exam-modal">
      <div className="exam-modal-head">
        <div><span className="modal-kicker">{t("EXAMINATION")}</span><h2>{t(exam.title || exam.name)}</h2></div>
        {attempt?.status === "InProgress" && <span className="exam-tab-warning">
          <Clock3 size={14} /> {formatRemaining(remaining)}
        </span>}
        <button className="icon-button" onClick={onClose} aria-label={t("Close examination")} disabled={busy}>
          <X size={19} />
        </button>
      </div>
      {questions.length > 0 && <div className="exam-progress">
        <span style={{ width: `${submitted ? 100 : ((questionIndex + 1) / questions.length) * 100}%` }} />
      </div>}
      {!attempt && !error && <div className="exam-result" role="status">{t("Loading examination...")}</div>}
      {error && !attempt && <div className="form-error" role="alert">{t(error)}</div>}
      {attempt && submitted && <div className="exam-result">
        <Award size={30} />
        <span>{t(attempt.status === "AutoSubmitted" ? "AUTO-SUBMITTED" : "SUBMITTED")}</span>
        {attempt.result
          ? <h3>{t("Score")}: {attempt.result.score} / {attempt.result.total}
            {" · "}{attempt.result.percentage}% · {t(attempt.result.label)}</h3>
          : <p>{t("Your score will appear when results are published.")}</p>}
        <button className="button button-dark" onClick={onClose}>{t("Close")}</button>
      </div>}
      {attempt?.status === "InProgress" && question && <>
        <div className="exam-question-top">
          <span>{t("QUESTION")} {questionIndex + 1} {t("OF")} {questions.length}</span>
          {tabSwitches > 0 && <span>{t("Tab switches")}: {tabSwitches}</span>}
        </div>
        <h3>{t(question.text)}</h3>
        <div className="exam-options">
          {question.options.map((option, index) => (
            <button type="button" key={`${question.id}-${index}`}
              className={answers[question.id] === index ? "chosen" : ""}
              onClick={() => chooseAnswer(question.id, index)} disabled={busy}>
              <span>{String.fromCharCode(65 + index)}</span>{t(option)}
              {answers[question.id] === index && <Check size={16} />}
            </button>
          ))}
        </div>
        <div className="exam-modal-footer">
          <button type="button" className="button button-outline" disabled={questionIndex === 0 || busy}
            onClick={() => setQuestionIndex((current) => current - 1)}>
            <ChevronLeft size={15} />{t("Previous")}
          </button>
          <span>{t("Question")} {questionIndex + 1} {t("of")} {questions.length}</span>
          {questionIndex < questions.length - 1
            ? <button type="button" className="button button-dark" onClick={() => setQuestionIndex((current) => current + 1)}>
              {t("Next question")} <ChevronRight size={15} />
            </button>
            : <button type="button" className="button button-dark" onClick={() => submit()} disabled={busy}>
              {busy ? t("Submitting...") : t("Submit examination")}
            </button>}
        </div>
      </>}
      {error && attempt && !submitted && <div className="form-error" role="alert">{t(error)}</div>}
    </div>
  </div>;
}
