import { useState } from "react";
import { Check, Copy, X } from "lucide-react";
import { translate } from "../../../shared/i18n/index.js";

export function CredentialsModal({ credentials, onClose, locale }) {
  const [copyError, setCopyError] = useState("");
  const [copied, setCopied] = useState(false);
  const t = (value) => translate(locale, value);

  async function copyCredentials() {
    const text = `Login ID: ${credentials.loginId}\nTemporary password: ${credentials.temporaryPassword}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setCopyError("");
    } catch {
      setCopied(false);
      setCopyError(t("Could not copy credentials. Select and copy them manually."));
    }
  }

  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <section className="record-modal" role="dialog" aria-modal="true" aria-labelledby="credentials-heading">
      <div className="modal-heading">
        <div><span className="modal-kicker">{t("ONE-TIME CREDENTIALS")}</span><h2 id="credentials-heading">{t("Share these credentials")}</h2></div>
        <button type="button" className="icon-button" onClick={onClose} aria-label={t("Close dialog")}><X size={19} /></button>
      </div>
      <p>{t("These credentials are shown only once. Share them securely with the account holder.")}</p>
      <label className="field-label">{t("Login ID")}<input readOnly value={credentials.loginId || ""} /></label>
      <label className="field-label">{t("Temporary password")}<input readOnly value={credentials.temporaryPassword || ""} /></label>
      {copyError && <div className="form-error" role="alert">{copyError}</div>}
      <div className="modal-footer">
        <button type="button" className="button button-outline" onClick={onClose}>{t("Close")}</button>
        <button type="button" className="button button-dark" onClick={copyCredentials}>
          {copied ? <Check size={15} /> : <Copy size={15} />}{t(copied ? "Copied" : "Copy")}
        </button>
      </div>
    </section>
  </div>;
}
