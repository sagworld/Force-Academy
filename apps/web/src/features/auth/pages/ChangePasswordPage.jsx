import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../../app/providers/AuthContext.jsx";
import { useUI } from "../../../app/providers/UIContext.jsx";
import { translate } from "../../../shared/i18n/index.js";
import { validatePasswordChange } from "../services/authService.js";

export default function ChangePasswordPage() {
  const { user, changePassword } = useAuth();
  const { locale, setToast } = useUI();
  const navigate = useNavigate();
  const t = (value) => translate(locale, value);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [retryable, setRetryable] = useState(false);
  const [loading, setLoading] = useState(false);

  async function submit(event) {
    event?.preventDefault();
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
      await changePassword(currentPassword, newPassword);
      setToast(t("Password changed successfully."));
      navigate("/dashboard", { replace: true });
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : t("Could not change the password."));
      setRetryable(caughtError?.retryable === true);
    } finally {
      setLoading(false);
    }
  }

  return <main className="login-right">
    <form className="login-form" onSubmit={submit}>
      <div className="form-eyebrow">{t("ACCOUNT SECURITY")}</div>
      <h2>{t("Change your password")}</h2>
      <p className="login-subtitle">{t("A new password is required before you continue.")}</p>
      <p className="login-subtitle">{user?.name}</p>
      <label className="field-label">
        {t("Current password")}
        <input type="password" autoComplete="current-password" minLength={8} maxLength={128} value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required />
      </label>
      <label className="field-label">
        {t("New password")}
        <input type="password" autoComplete="new-password" minLength={8} maxLength={128} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required />
      </label>
      <label className="field-label">
        {t("Confirm new password")}
        <input type="password" autoComplete="new-password" minLength={8} maxLength={128} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required />
      </label>
      {error && <div className="form-error" role="alert">{error}</div>}
      {retryable && <button className="forgot-link" type="button" onClick={() => submit()}>{t("Retry")}</button>}
      <button className="button button-dark login-submit" type="submit" disabled={loading}>
        {t(loading ? "Loading..." : "Change password")}
      </button>
    </form>
  </main>;
}
