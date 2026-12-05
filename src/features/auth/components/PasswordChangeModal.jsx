import { useState } from "react";
import { Check, X } from "lucide-react";


import { translate } from "../../../shared/i18n/index.js";





export function PasswordChangeModal({ user, onClose, onChangePassword, locale }) {
  const t = (value) => translate(locale, value);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  async function submit(event) {
    event.preventDefault();
    if (newPassword.length < 6) { setError(t("Password must contain at least 6 characters.")); return; }
    if (newPassword !== confirmPassword) { setError(t("Passwords do not match.")); return; }
    if (!await onChangePassword(user.role, user.role === "admin" ? "admin@veeracademy.in" : user.role === "teacher" ? user.name : user.prn, currentPassword, newPassword)) {
      setError(t("The current password is incorrect."));
      return;
    }
    onClose();
  }
  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <form className="record-modal password-change-modal" onSubmit={submit}>
      <div className="modal-heading"><div><span className="modal-kicker">{t("ACCOUNT SECURITY")}</span><h2>{t("Change password")}</h2></div><button type="button" className="icon-button" onClick={onClose} aria-label={t("Close dialog")}><X size={19} /></button></div>
      <div className="modal-fields password-change-fields">
        <label className="field-label">{t("Current password")}<input type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required /></label>
        <label className="field-label">{t("New password")}<input type="password" autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required /></label>
        <label className="field-label">{t("Confirm new password")}<input type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required /></label>
      </div>
      {error && <div className="form-error password-change-error" role="alert">{error}</div>}
      <div className="modal-footer"><button type="button" className="button button-outline" onClick={onClose}>{t("Cancel")}</button><button type="submit" className="button button-dark"><Check size={15} />{t("Change password")}</button></div>
    </form>
  </div>;
}
