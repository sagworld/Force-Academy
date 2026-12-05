import { useState } from "react";
import { Check, X } from "lucide-react";
import { translate } from "../../../shared/i18n/index.js";
import { validatePasswordChange } from "../services/authService.js";

export function PasswordChangeModal({ onClose, onChangePassword, locale }) {
  const t = (value) => translate(locale, value);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [retryable, setRetryable] = useState(false);
  const [loading, setLoading] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const validationError = validatePasswordChange(
      currentPassword,
      newPassword,
      confirmPassword,
    );
    if (validationError) {
      setError(t(validationError));
      setRetryable(false);
      return;
    }
    setLoading(true);
    setError("");
    setRetryable(false);
    try {
      await onChangePassword(currentPassword, newPassword);
      onClose();
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : t("Could not change the password."));
      setRetryable(caughtError?.retryable === true);
    } finally {
      setLoading(false);
    }
  }

  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <form className="record-modal password-change-modal" onSubmit={submit}>
      <div className="modal-heading">
        <div><span className="modal-kicker">{t("ACCOUNT SECURITY")}</span><h2>{t("Change password")}</h2></div>
        <button type="button" className="icon-button" onClick={onClose} aria-label={t("Close dialog")}><X size={19} /></button>
      </div>
      <div className="modal-fields password-change-fields">
        <label className="field-label">{t("Current password")}<input type="password" autoComplete="current-password" minLength={8} maxLength={128} value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required /></label>
        <label className="field-label">{t("New password")}<input type="password" autoComplete="new-password" minLength={8} maxLength={128} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required /></label>
        <label className="field-label">{t("Confirm new password")}<input type="password" autoComplete="new-password" minLength={8} maxLength={128} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required /></label>
      </div>
      {error && <div className="form-error password-change-error" role="alert">{error}</div>}
      {retryable && <button className="forgot-link" type="button" onClick={() => submit({ preventDefault() {} })}>{t("Retry")}</button>}
      <div className="modal-footer">
        <button type="button" className="button button-outline" onClick={onClose}>{t("Cancel")}</button>
        <button type="submit" className="button button-dark" disabled={loading}>
          <Check size={15} />{t(loading ? "Loading..." : "Change password")}
        </button>
      </div>
    </form>
  </div>;
}
