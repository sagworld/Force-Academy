import { useState } from "react";
import { BadgeCheck, Copy, RefreshCw } from "lucide-react";
import { useUI } from "../../../app/providers/UIContext.jsx";
import { translate } from "../../../shared/i18n/index.js";
import { generatePrimeConnectorCode } from "../services/academyProfileService.js";
import "../academy-profile.css";

export default function PrimeConnectorCodePanel({ academyCode }) {
  const { locale, setToast } = useUI();
  const t = (value) => translate(locale, value);
  const [invitation, setInvitation] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const isLocalDevelopment = typeof window !== "undefined"
    && window.location.hostname === "localhost"
    && window.location.port === "5173";
  const canGeneratePrimeCode = isLocalDevelopment || (typeof window !== "undefined"
    && window.location.protocol === "https:"
    && window.location.hostname.endsWith(".primesolutions.app"));

  async function generateCode() {
    setBusy(true);
    setError("");
    try {
      const result = await generatePrimeConnectorCode();
      setInvitation(result);
      setToast(t("Prime connector code generated."));
    } catch (caughtError) {
      setError(caughtError.message || t("Could not generate the Prime connector code."));
    } finally {
      setBusy(false);
    }
  }

  async function copyCode() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error(t("Clipboard is unavailable; select and copy the code."));
      await navigator.clipboard.writeText(invitation.code);
      setToast(t("Prime connection code copied."));
    } catch (caughtError) {
      setError(caughtError.message || t("Could not copy the academy code."));
    }
  }

  async function copyAcademyCode() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error(t("Clipboard is unavailable; select and copy the code."));
      await navigator.clipboard.writeText(academyCode);
      setToast(t("Academy code copied."));
    } catch (caughtError) {
      setError(caughtError.message || t("Could not copy the academy code."));
    }
  }

  return <section className="panel records-panel academy-code-panel">
    <header className="academy-code-panel__header">
      <span className="academy-code-panel__icon"><BadgeCheck size={21} /></span>
      <div>
        <span className="academy-code-panel__eyebrow">{t("ACADEMY IDENTIFIER")}</span>
        <h2>{t("Academy Code")}</h2>
        <p>{t("A unique, permanent code created for this academy profile.")}</p>
      </div>
    </header>
    <div className="academy-code-panel__value">
      <div>
        <span>{t("Unique Academy Code")}</span>
        <code>{academyCode}</code>
      </div>
      <button type="button" className="button button-outline" onClick={copyAcademyCode}>
        <Copy size={15} />{t("Copy Academy Code")}
      </button>
    </div>
    {isLocalDevelopment
      ? <p className="prime-connection-panel__note">
        {t("On localhost, use this permanent Academy Code in Academy Connectors.")}
      </p>
      : <section className="prime-connection-panel">
      <div className="prime-connection-panel__header">
        <div>
          <h3>{t("Prime connection code")}</h3>
          <p>{t("Generate a one-time code for Prime to connect this academy. It expires in 30 minutes.")}</p>
        </div>
        <button
          type="button"
          className="button button-outline"
          onClick={generateCode}
          disabled={busy || !canGeneratePrimeCode}
          title={!canGeneratePrimeCode ? t("Available on the deployed academy website.") : undefined}
        >
          <RefreshCw size={15} />{t(busy ? "Generating..." : "Generate code")}
        </button>
      </div>
      {!canGeneratePrimeCode && <p className="prime-connection-panel__note">
        {t("Prime connection codes are available on the deployed HTTPS academy website.")}
      </p>}
      {error && <div className="form-error" role="alert">{t(error)}</div>}
      {invitation && <>
        <p className="prime-connection-panel__details">
          {t("Code for")}: <b>{invitation.academyName}</b>
          <span>{t("Expires")}: {new Date(invitation.expiresAt).toLocaleString()}</span>
        </p>
        <label className="field-label">{t("Prime connection code")}
          <textarea value={invitation.code} readOnly rows={3} onFocus={(event) => event.target.select()} />
        </label>
        <button type="button" className="button button-outline" onClick={copyCode}>
          <Copy size={15} />{t("Copy connection code")}
        </button>
      </>}
    </section>}
  </section>;
}
