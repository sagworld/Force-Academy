import { useState } from "react";
import { ArrowRight, GraduationCap, Shield, ShieldCheck, Users } from "lucide-react";
import { authenticate } from "../services/authService.js";
import { translate } from "../../../shared/i18n/index.js";
import Avatar from "../../../shared/components/ui/Avatar.jsx";
import LanguageSelect from "../../../shared/components/ui/LanguageSelect.jsx";


export function Login({ onLogin, onChangePassword, locale, setLocale, academyName, academyLogo }) {
  const t = (value) => translate(locale, value);
  const [role, setRole] = useState("admin");
  const [email, setEmail] = useState("admin@veeracademy.in");
  const [password, setPassword] = useState("Admin@123");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [changeMode, setChangeMode] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  function chooseRole(nextRole) {
    setRole(nextRole);
    setEmail(nextRole === "admin" ? "admin@veeracademy.in" : "");
    setPassword(nextRole === "admin" ? "Admin@123" : "");
    setError("");
    setChangeMode(false);
  }
  async function submit(event) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const user = await authenticate(role, email, password);
      if (!user) {
        setError(t("The username or password is incorrect."));
        return;
      }
      await onLogin(user);
    } catch (caughtError) {
      console.error("Could not sign in.", caughtError);
      setError(t("Could not sign in right now. Please try again."));
    } finally {
      setLoading(false);
    }
  }
  async function submitPasswordChange(event) {
    event.preventDefault();
    if (newPassword.length < 6) { setError(t("Password must contain at least 6 characters.")); return; }
    if (newPassword !== confirmPassword) { setError(t("Passwords do not match.")); return; }
    setLoading(true);
    setError("");
    try {
      if (!await onChangePassword(role, email, password, newPassword)) {
        setError(t("The username or password is incorrect."));
        return;
      }
    } catch (caughtError) {
      console.error("Could not change the password.", caughtError);
      setError(t("Could not change the password right now. Please try again."));
      return;
    } finally {
      setLoading(false);
    }
    setPassword(newPassword);
    setNewPassword("");
    setConfirmPassword("");
    setChangeMode(false);
    setError(t("Password changed successfully."));
  }
  return <main className="login-shell">
    <div className="login-left">
      <div className="login-brand"><span className="brand-emblem">{academyLogo ? <img src={academyLogo} alt={`${academyName} logo`} /> : <Shield size={22} />}</span><span className="login-brand-name">{academyName}</span></div>
      <div className="login-hero"><span className="login-kicker"><span /> {t("DISCIPLINE. COURAGE. SERVICE.")}</span><h1>{t("Earn your place")}<br />{t("among the")} <em>{t("finest.")}</em></h1><p>{t("India’s next generation of Army Police leaders starts here. Train with purpose, serve with pride.")}</p><div className="login-proof"><span className="proof-avatars"><Avatar initials="VS" color="sage" /><Avatar initials="PK" color="rose" /><Avatar initials="RP" color="blue" /></span><span><b>1,200+</b><small>{t("cadets trained with pride")}</small></span></div></div>
      <div className="login-foot"><span>{t("EST. 2012")}</span><span>{t("MAHARASHTRA, INDIA")}</span><span>© {academyName}</span></div>
    </div>
    <div className="login-right"><div className="login-language"><LanguageSelect locale={locale} onChange={setLocale} /></div><form className="login-form" onSubmit={changeMode ? submitPasswordChange : submit}>
      <div className="mobile-login-brand"><span className="brand-emblem">{academyLogo ? <img src={academyLogo} alt={`${academyName} logo`} /> : <Shield size={20} />}</span><b>{academyName}</b></div>
      <div className="form-eyebrow">{t("WELCOME BACK")}</div><h2>{t("Sign in to your portal")}</h2><p className="login-subtitle">{t("Choose your account and enter your credentials.")}</p>
      <div className="role-picker"><button type="button" className={role === "admin" ? "selected" : ""} onClick={() => chooseRole("admin")}><ShieldCheck size={16} /> {t("Administrator")}</button><button type="button" className={role === "teacher" ? "selected" : ""} onClick={() => chooseRole("teacher")}><GraduationCap size={17} /> {t("Teacher")}</button><button type="button" className={role === "student" ? "selected" : ""} onClick={() => chooseRole("student")}><Users size={16} /> {t("Student")}</button></div>
      <label className="field-label">{t(role === "admin" ? "Email address" : role === "teacher" ? "Teacher name" : "Student PRN")}<input type={role === "admin" ? "email" : "text"} autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} placeholder={t(role === "teacher" ? "Enter teacher name" : role === "student" ? "Enter student PRN" : "admin@veeracademy.in")} /></label>
      <label className="field-label">{t("Password")}<input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} />{changeMode ? <button className="forgot-link" type="button" onClick={() => setChangeMode(false)}>{t("Back to sign in")}</button> : <button className="forgot-link" type="button" onClick={() => setChangeMode(true)}>{t("Change password")}</button>}</label>
      {changeMode && <><label className="field-label">{t("New password")}<input type="password" autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} /></label><label className="field-label">{t("Confirm new password")}<input type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} /></label></>}
      {error && <div className="form-error">{error}</div>}
      <button className="button button-dark login-submit" type="submit" disabled={loading}>{t(loading ? "Loading..." : changeMode ? "Change password" : "Sign in")} <ArrowRight size={16} /></button>
    </form></div>
  </main>;
}
