import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Download, MessageCircle, Printer, X } from "lucide-react";
import { localDateKey } from "../../../shared/utils/index.js";
import { getFileContentUrl, uploadFile } from "../../../services/fileService.js";
import { translate } from "../../../shared/i18n/index.js";
import "../admissions.css";

const getAdmissionTerms = (academyName) => [
  "विद्यार्थी व पालकांनी अकॅडमीचे नियम, सूचना आणि शिस्त पाळणे बंधनकारक आहे.",
  "अकॅडमी परिसरात तंबाखू, मद्य, अंमली पदार्थ किंवा इतर कोणतेही व्यसन करण्यास सक्त मनाई आहे. उल्लंघन आढळल्यास अकॅडमीच्या नियमानुसार प्रवेश रद्द करण्यासह योग्य कारवाई केली जाऊ शकते.",
  "प्रवेश घेतल्यानंतर प्रवेश रद्द करणे किंवा भरलेली फी परत मिळणे अकॅडमीच्या लागू नियमांनुसारच होईल.",
  "औषधोपचार सुरू असल्यास किंवा औषध घेण्याची गरज असल्यास व्यवस्थापकांना कळवणे आवश्यक आहे. आपत्कालीन परिस्थितीत तातडीची वैद्यकीय मदत घेण्यास विलंब केला जाणार नाही.",
  `${academyName} विद्यार्थ्यांना शारीरिक तंदुरुस्ती व खेळविषयक प्रशिक्षण आणि मार्गदर्शन देते.`,
  "प्रवेशापूर्वी फिट येणे, चक्कर येणे, झोपेत चालणे, पूर्वीची शस्त्रक्रिया किंवा इतर शारीरिक/वैद्यकीय समस्या असल्यास व्यवस्थापकांना सांगणे आवश्यक आहे.",
  "विद्यार्थ्याच्या नावावर पोलिस ठाण्यात गुन्हा नोंदलेला असल्यास प्रवेश/निवडीबाबत अकॅडमी लागू नियमांनुसार निर्णय घेऊ शकते.",
  "नियमांचे उल्लंघन किंवा गैरवर्तन झाल्यास अकॅडमी लागू नियमांनुसार व कायद्यानुसार योग्य कारवाई करू शकते.",
];

const genders = [
  ["Male", "पुरुष"],
  ["Female", "स्त्री"],
  ["Other", "इतर"],
];
const maritalStatuses = [
  ["Single", "अविवाहित"],
  ["Married", "विवाहित"],
  ["Widowed", "विधवा / विधुर"],
  ["Divorced", "घटस्फोटित"],
];
const casteCategories = [
  ["Open", "खुला"],
  ["SC", "अनुसूचित जाती"],
  ["ST", "अनुसूचित जमाती"],
  ["OBC", "इतर मागासवर्ग"],
  ["NT", "भटक्या जमाती"],
  ["SBC", "विशेष मागास प्रवर्ग"],
  ["Other", "इतर"],
];
const educationLevels = [
  "इयत्ता ८वी",
  "इयत्ता १०वी",
  "इयत्ता १२वी",
  "ITI",
  "डिप्लोमा",
  "पदवी",
  "पदव्युत्तर",
  "इतर",
];
const educationStreams = {
  "इयत्ता १२वी": ["विज्ञान (गणित)", "विज्ञान (जीवशास्त्र)", "वाणिज्य", "कला"],
  ITI: ["इलेक्ट्रिशियन", "फिटर", "वेल्डर", "COPA", "इतर"],
  "डिप्लोमा": ["स्थापत्य", "यांत्रिकी", "संगणक", "विद्युत", "इलेक्ट्रॉनिक्स", "इतर"],
  "पदवी": ["कला", "वाणिज्य", "विज्ञान", "अभियांत्रिकी", "वैद्यकीय", "इतर"],
  "पदव्युत्तर": ["कला", "वाणिज्य", "विज्ञान", "अभियांत्रिकी", "वैद्यकीय", "इतर"],
};

function UndertakingText({ details, academyName }) {
  const guardianName = details.fatherName || details.motherName || "________________";
  return <p className="admission-undertaking-text">
    मी, <b>{guardianName}</b>, राहणार <b>{details.address || "________________"}</b>,
    माझे पाल्य <b>{details.name || "________________"}</b> याला/हिला माझ्या
    स्वेच्छेने <b>{academyName}</b> मध्ये दाखल करीत आहे. प्रवेशपूर्व प्रशिक्षण,
    खेळ, व्यायाम आणि दैनंदिन कामकाजाबद्दल मला माहिती देण्यात आली असून ती मी
    समजून घेतली आहे. माझे पाल्य अकॅडमीचे नियम व सूचना पाळेल. प्रशिक्षण किंवा
    सरावादरम्यान अपघात किंवा गैरवर्तनामुळे कारवाई झाल्यास मी आवश्यक माहिती
    देऊन सहकार्य करीन. अपघात किंवा वैद्यकीय आपत्कालीन परिस्थितीत योग्य
    वैद्यकीय मदत घेण्यास सहकार्य केले जाईल; कायद्याने ठरवलेली जबाबदारी
    अबाधित राहील.
  </p>;
}

function PrintPage({ academyProfile, academyName, title, children }) {
  const logoUrl = academyProfile?.logo
    ? `${academyProfile.logo}?v=${encodeURIComponent(academyProfile.logoFileId || academyProfile.name || "logo")}`
    : "";
  return <article className="admission-print-page">
    <header className="admission-print-header">
      {logoUrl && <img className="admission-print-logo" src={logoUrl} alt={`${academyName} logo`} />}
      <div className="admission-print-brand">
        <h1>{academyName}</h1>
        {academyProfile?.subtitle && <p>{academyProfile.subtitle}</p>}
        {(academyProfile?.address || academyProfile?.phone) && <p>
          {[academyProfile.address, academyProfile.phone].filter(Boolean).join(" · ")}
        </p>}
      </div>
      <h2>{title}</h2>
    </header>
    {children}
  </article>;
}

export default function AdmissionApplicationWizard({
  courses = [],
  batches = [],
  academyProfile = {},
  initialApplication = null,
  onClose,
  onSave,
  locale,
}) {
  const t = (value) => translate(locale, value);
  const academyName = academyProfile.name?.trim() || "Veer Defence Academy";
  const terms = getAdmissionTerms(academyName);
  const activeCourses = useMemo(
    () => courses.filter((course) => course.status === "Active"),
    [courses],
  );
  const [step, setStep] = useState(initialApplication ? 3 : 1);
  const [acceptedTerms, setAcceptedTerms] = useState(Boolean(initialApplication?.termsAcceptedAt));
  const [photoFileId, setPhotoFileId] = useState(initialApplication?.photoFileId || "");
  const photoInputRef = useRef(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [sharingPdf, setSharingPdf] = useState(false);
  const [error, setError] = useState("");
  const [savedApplication, setSavedApplication] = useState(initialApplication);
  const [printAfterSave, setPrintAfterSave] = useState(false);
  const printDocumentRef = useRef(null);
  const [details, setDetails] = useState(() => ({
    name: "",
    fatherName: "",
    motherName: "",
    dateOfBirth: "",
    birthPlace: "",
    gender: "",
    maritalStatus: "Single",
    spouseName: "",
    address: "",
    phone: "",
    aadhaarNumber: "",
    casteCategory: "",
    caste: "",
    education: "",
    heightCm: "",
    weightKg: "",
    ...initialApplication,
    birthMark: initialApplication?.birthMark || "",
    educationStream: initialApplication?.educationStream || "",
    email: initialApplication?.email || "",
    parentPhone: initialApplication?.parentPhone || "",
    courseId: initialApplication?.courseId || courses.find((course) => course.status === "Active")?.id || "",
    batchId: initialApplication?.batchId || "",
    appliedOn: initialApplication?.appliedOn || localDateKey(new Date()),
  }));
  const selectedBatches = batches.filter((batch) => batch.courseId === details.courseId);

  useEffect(() => {
    if (!initialApplication && !details.courseId && activeCourses[0]) {
      setDetails((current) => ({ ...current, courseId: activeCourses[0].id }));
    }
  }, [activeCourses, details.courseId, initialApplication]);

  useEffect(() => {
    if (!savedApplication || !printAfterSave) return;
    setPrintAfterSave(false);
    window.print();
  }, [printAfterSave, savedApplication]);

  function updateField(event) {
    const { name, value } = event.currentTarget;
    setDetails((current) => ({
      ...current,
      [name]: value,
      ...(name === "courseId" ? { batchId: "" } : {}),
      ...(name === "maritalStatus" && value !== "Married" ? { spouseName: "" } : {}),
      ...(name === "education" ? { educationStream: "" } : {}),
    }));
    setError("");
  }

  async function uploadPhoto(event) {
    const input = event.currentTarget;
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    input.value = "";
    setUploadingPhoto(true);
    setError("");
    try {
      const uploaded = await uploadFile(file, "student_photo");
      setPhotoFileId(uploaded.id);
    } catch (caughtError) {
      setError(caughtError?.message || "विद्यार्थ्याचा फोटो अपलोड करता आला नाही.");
    } finally {
      setUploadingPhoto(false);
    }
  }

  function continueToUndertaking(event) {
    event.preventDefault();
    if (!photoFileId) {
      setError("पुढे जाण्यासाठी विद्यार्थ्याचा फोटो अपलोड करा.");
      return;
    }
    setError("");
    setStep(3);
  }

  async function saveApplication({ print = false, closeAfterSave = false } = {}) {
    if (!acceptedTerms || !photoFileId) {
      setError("नियम मान्य करा आणि विद्यार्थ्याचा फोटो अपलोड करा.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const saved = await onSave({
        ...details,
        email: details.email.trim() || null,
        parentPhone: details.parentPhone.trim() || null,
        spouseName: details.spouseName.trim() || null,
        birthMark: details.birthMark.trim() || null,
        educationStream: details.educationStream.trim() || null,
        heightCm: details.heightCm === "" ? null : Number(details.heightCm),
        weightKg: details.weightKg === "" ? null : Number(details.weightKg),
        courseId: details.courseId || null,
        batchId: details.batchId || null,
        photoFileId,
        termsAccepted: true,
      });
      if (closeAfterSave) {
        onClose();
        return;
      }
      setPrintAfterSave(print);
      setSavedApplication(saved);
    } catch (caughtError) {
      setError(caughtError?.message || "अर्ज जतन करता आला नाही. पुन्हा प्रयत्न करा.");
    } finally {
      setSaving(false);
    }
  }

  function getApplicationPdfName() {
    const safeStudentName = String(details.name || "student")
      .trim()
      .replace(/[\\/:*?"<>|]/g, "_")
      .replace(/\s+/g, "_");
    const safeApplicationCode = String(savedApplication?.code || "admission")
      .replace(/[\\/:*?"<>|]/g, "_");
    return `${safeStudentName || "student"}-${safeApplicationCode}.pdf`;
  }

  async function createApplicationPdf() {
    const pages = Array.from(
      printDocumentRef.current?.querySelectorAll(".admission-print-page") || [],
    );
    if (!pages.length) throw new Error("प्रवेश अर्जाचा PDF उपलब्ध नाही.");

    const [{ jsPDF }, { default: html2canvas }] = await Promise.all([
      import("jspdf"),
      import("html2canvas"),
    ]);
    const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
    const margin = 12;
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const availableWidth = pageWidth - margin * 2;
    const availableHeight = pageHeight - margin * 2;

    for (let index = 0; index < pages.length; index += 1) {
      const page = pages[index];
      page.classList.add("admission-pdf-export");
      let canvas;
      try {
        canvas = await html2canvas(page, {
          backgroundColor: "#ffffff",
          scale: 2,
          useCORS: true,
        });
      } finally {
        page.classList.remove("admission-pdf-export");
      }

      if (index > 0) pdf.addPage();
      const imageScale = Math.min(
        availableWidth / canvas.width,
        availableHeight / canvas.height,
      );
      const imageWidth = canvas.width * imageScale;
      const imageHeight = canvas.height * imageScale;
      const imageData = canvas.toDataURL("image/jpeg", 0.94);
      pdf.addImage(
        imageData,
        "JPEG",
        (pageWidth - imageWidth) / 2,
        margin,
        imageWidth,
        imageHeight,
      );
      canvas.width = 0;
      canvas.height = 0;
    }

    return pdf;
  }

  async function downloadApplicationPdf() {
    setDownloadingPdf(true);
    setError("");
    try {
      const pdf = await createApplicationPdf();
      pdf.save(getApplicationPdfName());
    } catch (caughtError) {
      setError(caughtError?.message || "प्रवेश अर्जाचा PDF डाउनलोड करता आला नाही.");
    } finally {
      setDownloadingPdf(false);
    }
  }

  async function sharePdfFile() {
    setSharingPdf(true);
    setError("");
    try {
      const pdf = await createApplicationPdf();
      const blob = pdf.output("blob");
      const file = new File([blob], getApplicationPdfName(), { type: "application/pdf" });
      await navigator.share({
        files: [file],
        title: `${details.name || "Student"} - Admission application`,
        text: "Admission application PDF",
      });
    } catch (caughtError) {
      if (caughtError?.name !== "AbortError") {
        setError(caughtError?.message || "प्रवेश अर्ज शेअर करता आला नाही.");
      }
    } finally {
      setSharingPdf(false);
    }
  }

  function shareOnWhatsApp() {
    const filename = getApplicationPdfName();
    const canShareFile = typeof navigator.share === "function"
      && typeof navigator.canShare === "function"
      && typeof File === "function"
      && navigator.canShare({
        files: [new File([], filename, { type: "application/pdf" })],
      });
    if (canShareFile) {
      void sharePdfFile();
      return;
    }

    const message = "नमस्कार, कृपया डाउनलोड केलेला प्रवेश अर्जाचा PDF तपासा.";
    const shareUrl = `https://wa.me/?text=${encodeURIComponent(message)}`;
    const shareWindow = window.open(shareUrl, "_blank");
    if (!shareWindow) {
      setError("WhatsApp उघडता आले नाही. कृपया pop-ups परवानगी द्या.");
      return;
    }
    shareWindow.opener = null;
    void downloadApplicationPdf();
  }

  const applicantFields = [
    ["name", "संपूर्ण नाव", "text", true],
    ["fatherName", "वडिलांचे नाव", "text", true],
    ["motherName", "आईचे नाव", "text", true],
    ["dateOfBirth", "जन्मदिनांक", "date", true],
    ["birthPlace", "जन्मठिकाण", "text", true],
    ["birthMark", "जन्मखूण (ऐच्छिक)", "text", false],
  ];
  const admissionPrintFields = [
    ["संपूर्ण नाव", details.name],
    ["वडिलांचे नाव", details.fatherName],
    ["आईचे नाव", details.motherName],
    ["जन्मदिनांक व ठिकाण", `${details.dateOfBirth} · ${details.birthPlace}`],
    ["जन्मखूण", details.birthMark],
    ["लिंग", genders.find(([value]) => value === details.gender)?.[1]],
    ["वैवाहिक स्थिती", maritalStatuses.find(([value]) => value === details.maritalStatus)?.[1]],
    ["पती / पत्नीचे नाव", details.spouseName],
    ["पूर्ण पत्ता", details.address],
    ["मोबाईल क्रमांक", details.phone],
    ...(details.parentPhone ? [["पालकांचा मोबाईल", details.parentPhone]] : []),
    ["ईमेल आयडी", details.email || "—"],
    ["आधार क्रमांक", details.aadhaarNumber],
    ["जात प्रवर्ग व जात", `${casteCategories.find(([value]) => value === details.casteCategory)?.[1]} · ${details.caste}`],
    ["शैक्षणिक पात्रता", details.education],
    ...(details.educationStream ? [["शाखा / Stream", details.educationStream]] : []),
    ["उंची (से.मी.)", details.heightCm],
    ["वजन (कि.ग्रॅ.)", details.weightKg],
    ["अभ्यासक्रम", activeCourses.find((course) => course.id === details.courseId)?.name || "—"],
    ["बॅच", selectedBatches.find((batch) => batch.id === details.batchId)?.name || "—"],
  ];

  return <div
    className="modal-backdrop admission-wizard-backdrop"
    onMouseDown={(event) => event.target === event.currentTarget && onClose()}
  >
    <section className="record-modal admission-wizard-modal" role="dialog" aria-modal="true" aria-labelledby="admission-wizard-title">
      <div className="modal-heading">
        <div>
          <span className="modal-kicker">नवीन प्रवेश अर्ज · पान {step} / 3</span>
          <h2 id="admission-wizard-title">
            {step === 1 ? "अकॅडमीचे नियम" : step === 2 ? "विद्यार्थ्याची माहिती" : "पालक व विद्यार्थ्याचे हमीपत्र"}
          </h2>
        </div>
        <button type="button" className="icon-button" onClick={onClose} aria-label="बंद करा"><X size={19} /></button>
      </div>

      {!savedApplication && step === 1 && <div className="admission-wizard-content">
        <ol className="admission-terms-list">{terms.map((term) => <li key={term}>{term}</li>)}</ol>
        <label className="admission-terms-check">
          <input type="checkbox" checked={acceptedTerms} onChange={(event) => setAcceptedTerms(event.target.checked)} />
          <span>मी वरील नियम व अटी वाचल्या आहेत आणि त्या मान्य करतो/करते.</span>
        </label>
        <div className="modal-footer">
          <button type="button" className="button button-outline" onClick={onClose}>रद्द करा</button>
          <button type="button" className="button button-dark" disabled={!acceptedTerms} onClick={() => setStep(2)}>
            पुढे <ArrowRight size={15} />
          </button>
        </div>
      </div>}

      {!savedApplication && step === 2 && <form className="admission-wizard-content" onSubmit={continueToUndertaking} onChange={() => setError("")}>
        <div className="admission-form-grid">
          {applicantFields.map(([name, label, type, required]) => <label className="field-label" key={name}>
            {label}
            <input
              name={name}
              type={type}
              value={details[name]}
              max={name === "dateOfBirth" ? details.appliedOn : undefined}
              onChange={updateField}
              pattern={["name", "fatherName", "motherName"].includes(name)
                ? "[\\p{L}\\p{M}][\\p{L}\\p{M}\\s.'’\\-]*"
                : undefined}
              maxLength={name === "birthMark" ? 160 : undefined}
              required={required}
            />
          </label>)}
          <label className="field-label">लिंग
            <select name="gender" value={details.gender} onChange={updateField} required>
              <option value="">निवडा</option>
              {genders.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="field-label">वैवाहिक स्थिती
            <select name="maritalStatus" value={details.maritalStatus} onChange={updateField} required>
              {maritalStatuses.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          {details.maritalStatus === "Married" && <label className="field-label">पती / पत्नीचे नाव
            <input
              name="spouseName"
              value={details.spouseName}
              onChange={updateField}
              pattern="[\\p{L}\\p{M}][\\p{L}\\p{M}\\s.'’\\-]*"
              required
            />
          </label>}
          <label className="field-label admission-field-wide">पूर्ण पत्ता
            <textarea name="address" value={details.address} onChange={updateField} maxLength={500} required />
          </label>
          <label className="field-label">मोबाईल क्रमांक
            <input
              name="phone"
              type="tel"
              inputMode="numeric"
              value={details.phone}
              onChange={updateField}
              pattern="[0-9]{10}"
              maxLength={10}
              required
            />
          </label>
          <label className="field-label">पालकांचा मोबाईल (ऐच्छिक)
            <input
              name="parentPhone"
              type="tel"
              inputMode="numeric"
              value={details.parentPhone}
              onChange={updateField}
              pattern="[0-9]{10}"
              maxLength={10}
            />
          </label>
          <label className="field-label">ईमेल आयडी
            <input name="email" type="email" value={details.email} onChange={updateField} maxLength={254} />
          </label>
          <label className="field-label">आधार क्रमांक
            <input
              name="aadhaarNumber"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={details.aadhaarNumber}
              onChange={(event) => {
                const value = event.currentTarget.value.replace(/\D/g, "").slice(0, 12);
                setDetails((current) => ({ ...current, aadhaarNumber: value }));
                setError("");
              }}
              pattern="[0-9]{12}"
              maxLength={12}
              required
            />
          </label>
          <label className="field-label">जात प्रवर्ग
            <select name="casteCategory" value={details.casteCategory} onChange={updateField} required>
              <option value="">निवडा</option>
              {casteCategories.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="field-label">जात
            <input name="caste" value={details.caste} onChange={updateField} maxLength={100} required />
          </label>
          <label className="field-label">शैक्षणिक पात्रता
            <select name="education" value={details.education} onChange={updateField} required>
              <option value="">निवडा</option>
              {educationLevels.map((level) => <option key={level} value={level}>{level}</option>)}
            </select>
          </label>
          {details.education === "इतर" ? <label className="field-label">शाखा / Stream
            <input
              name="educationStream"
              value={details.educationStream}
              onChange={updateField}
              maxLength={160}
              required
            />
          </label> : educationStreams[details.education] && <label className="field-label">शाखा / Stream
            <select name="educationStream" value={details.educationStream} onChange={updateField} required>
              <option value="">निवडा</option>
              {educationStreams[details.education].map((stream) => (
                <option key={stream} value={stream}>{stream}</option>
              ))}
            </select>
          </label>}
          <label className="field-label">उंची (से.मी.)
            <input
              name="heightCm"
              type="number"
              min="0.1"
              step="0.1"
              value={details.heightCm}
              onChange={updateField}
            />
          </label>
          <label className="field-label">वजन (कि.ग्रॅ.)
            <input
              name="weightKg"
              type="number"
              min="0.1"
              step="0.1"
              value={details.weightKg}
              onChange={updateField}
            />
          </label>
          <label className="field-label">अभ्यासक्रम (मंजुरीपूर्वी निवडा)
            <select name="courseId" value={details.courseId} onChange={updateField}>
              <option value="">नंतर निवडू</option>
              {activeCourses.map((course) => <option key={course.id} value={course.id}>{course.name}</option>)}
            </select>
          </label>
          <label className="field-label">बॅच (ऐच्छिक)
            <select name="batchId" value={details.batchId} onChange={updateField}>
              <option value="">नंतर निवडू</option>
              {selectedBatches.map((batch) => <option key={batch.id} value={batch.id}>{batch.name}</option>)}
            </select>
          </label>
          <label className="field-label admission-field-wide">विद्यार्थ्याचा फोटो
            <input
              ref={photoInputRef}
              type="file"
              accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
              disabled={uploadingPhoto}
              onChange={uploadPhoto}
              required={!photoFileId}
            />
          </label>
        </div>
        <p className="admission-photo-help">PNG, JPEG किंवा WEBP · कमाल 1 MB</p>
        {uploadingPhoto && <p role="status">फोटो अपलोड होत आहे…</p>}
        {photoFileId && <div className="admission-photo-preview">
          <img src={getFileContentUrl(photoFileId)} alt="विद्यार्थ्याचा फोटो" />
          <button type="button" className="button button-outline" disabled={uploadingPhoto} onClick={() => {
            setPhotoFileId("");
            if (photoInputRef.current) photoInputRef.current.value = "";
          }}>फोटो काढा</button>
        </div>}
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="modal-footer">
          <button type="button" className="button button-outline" onClick={() => setStep(1)}><ArrowLeft size={15} /> मागे</button>
          <button type="submit" className="button button-dark" disabled={uploadingPhoto}>हमीपत्राकडे पुढे <ArrowRight size={15} /></button>
        </div>
      </form>}

      {!savedApplication && step === 3 && <div className="admission-wizard-content">
        <h3>पालक व विद्यार्थ्याचे हमीपत्र</h3>
        <UndertakingText details={details} academyName={academyName} />
        <p className="admission-signature-note">या मजकुरास मान्यता देऊन अर्ज सबमिट करा किंवा जतन करून तिन्ही पाने छापा.</p>
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="modal-footer">
          <button type="button" className="button button-outline" onClick={() => setStep(2)}><ArrowLeft size={15} /> मागे</button>
          <button type="button" className="button button-outline" disabled={saving} onClick={() => saveApplication({ print: true })}>
            <Printer size={15} /> {saving ? t("Saving...") : t("Save and Print")}
          </button>
          <button type="button" className="button button-dark" disabled={saving} onClick={() => saveApplication({ closeAfterSave: true })}>
            <Check size={15} /> {saving ? t("Saving...") : t("Submit")}
          </button>
        </div>
      </div>}

      {savedApplication && <div className="admission-wizard-content">
        <div className="admission-save-success" role="status">
          <Check size={18} />
          <span>{t("Application saved")}: <b>{savedApplication.code}</b></span>
        </div>
        <div className="admission-print-toolbar">
          <button type="button" className="button button-dark" disabled={downloadingPdf || sharingPdf} onClick={() => window.print()}>
            <Printer size={15} /> {t("Print all three pages")}
          </button>
          <button type="button" className="button button-outline" disabled={downloadingPdf || sharingPdf} onClick={downloadApplicationPdf}>
            <Download size={15} /> {downloadingPdf ? "PDF तयार होत आहे…" : "PDF डाउनलोड"}
          </button>
          <button type="button" className="button admission-whatsapp-button" disabled={downloadingPdf || sharingPdf} onClick={shareOnWhatsApp}>
            <MessageCircle size={15} /> {sharingPdf ? "PDF तयार होत आहे…" : "WhatsApp वर शेअर"}
          </button>
          <button type="button" className="button button-outline" onClick={onClose}>{t("Done")}</button>
        </div>
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="admission-print-document" ref={printDocumentRef}>
          <PrintPage academyProfile={academyProfile} academyName={academyName} title="अकॅडमीचे नियम">
            <ol className="admission-print-terms">{terms.map((term) => <li key={term}>{term}</li>)}</ol>
            <p className="admission-print-acceptance">नियम व अटी मान्य: ☑️ {details.name} · दिनांक: {details.appliedOn}</p>
          </PrintPage>
          <PrintPage academyProfile={academyProfile} academyName={academyName} title="प्रवेश अर्ज">
            <div className="admission-print-form-meta">
              <span><b>फॉर्म क्र.:</b> {savedApplication.code}</span>
              <span><b>प्रवेश दिनांक:</b> {details.appliedOn}</span>
              <img className="admission-print-photo" src={getFileContentUrl(photoFileId)} alt="विद्यार्थ्याचा फोटो" />
            </div>
            <table className="admission-print-table">
              <thead><tr><th>अ.क्र.</th><th>शीर्षक</th><th>माहिती</th></tr></thead>
              <tbody>{admissionPrintFields.map(([label, value], index) => <tr key={label}>
                <td>{index + 1}</td>
                <th scope="row">{label}</th>
                <td>{value || "—"}</td>
              </tr>)}</tbody>
            </table>
          </PrintPage>
          <PrintPage academyProfile={academyProfile} academyName={academyName} title="पालक व विद्यार्थ्याचे हमीपत्र">
            <UndertakingText details={details} academyName={academyName} />
            <p className="admission-print-date">दिनांक: {details.appliedOn} <span>ठिकाण: ____________________</span></p>
            <div className="admission-signatures">
              <div><span>विद्यार्थ्याची सही</span><b>{details.name}</b></div>
              <div><span>पालकांची सही</span><b>{details.fatherName || details.motherName}</b></div>
            </div>
            <div className="admission-office-use">
              <h2>कार्यालयीन वापरासाठी</h2>
              <p>प्रवेश क्रमांक: {savedApplication.code}</p>
              <p>दिनांक: {details.appliedOn}</p>
              <p>प्रवेशावेळी भरलेली फी: ____________________</p>
              <p>Student ID: ____________________</p>
              <p>PW: स्वतंत्रपणे दिला जाईल (छापला जाणार नाही)</p>
            </div>
          </PrintPage>
        </div>
      </div>}
    </section>
  </div>;
}
