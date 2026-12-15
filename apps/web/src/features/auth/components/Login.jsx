import { useState } from "react";
import { ArrowRight, ExternalLink, Instagram, Shield } from "lucide-react";
import { translate } from "../../../shared/i18n/index.js";
import Avatar from "../../../shared/components/ui/Avatar.jsx";
import LanguageSelect from "../../../shared/components/ui/LanguageSelect.jsx";

function parseInstagram(value) {
  const trimmed = String(value || "").trim();
  if (!trimmed) return null;
  const normalized = trimmed
    .replace(/^https?:\/\/(?:www\.)?instagram\.com\//i, "")
    .replace(/^instagram\.com\//i, "")
    .split(/[?#]/)[0]
    .replace(/\/+$/, "")
    .replace(/^@+/, "");
  const isValidHandle = /^[A-Za-z0-9._]{1,64}$/.test(normalized);
  return {
    label: normalized ? `@${normalized}` : trimmed,
    href: isValidHandle ? `https://www.instagram.com/${normalized}/` : null,
  };
}

export function Login({
  onLogin,
  portalMode,
  onPortalChange,
  showPortalSwitch = false,
  locale,
  setLocale,
  academyName,
  academySubtitle,
  academyInstagram,
  academyLogo,
}) {
  const instagram = parseInstagram(academyInstagram);
  const t = (value) => translate(locale, value);
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [retryable, setRetryable] = useState(false);
  const [loading, setLoading] = useState(false);

  async function submit(event) {
    event?.preventDefault();
    setLoading(true);
    setError("");
    setRetryable(false);
    try {
      await onLogin(identifier, password);
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "Could not sign in.");
      setRetryable(caughtError?.retryable === true);
    } finally {
      setLoading(false);
    }
  }

  return <main className="login-shell">
    <div className="login-left">
      <div className="login-brand">
        <span className="brand-emblem">{academyLogo ? <img src={academyLogo} alt={`${academyName} logo`} style={{ width: "100%", height: "100%", objectFit: "contain" }} /> : <Shield size={22} />}</span>
        <span className="login-brand-name">
          {academyName}{academySubtitle ? ` · ${academySubtitle}` : ""}
        </span>
      </div>
      <div className="login-hero">
        <span className="login-kicker"><span /> {t("DISCIPLINE. COURAGE. SERVICE.")}</span>
        <h1>{t("Earn your place")}<br />{t("among the")} <em>{t("finest.")}</em></h1>
        <p>{t("India’s next generation of Army Police leaders starts here. Train with purpose, serve with pride.")}</p>
        <div className="login-proof">
          <span className="proof-avatars">
            <Avatar initials="VS" color="sage" />
            <Avatar initials="PK" color="rose" />
            <Avatar initials="RP" color="blue" />
          </span>
          <span><b>1,200+</b><small>{t("cadets trained with pride")}</small></span>
        </div>
      </div>
      <div className="login-foot">
        <span>{t("EST. 2012")}</span>
        {instagram
          ? (instagram.href
            ? <a className="login-foot-instagram" href={instagram.href} target="_blank" rel="noopener noreferrer"><Instagram size={12} /> {instagram.label}</a>
            : <span className="login-foot-instagram"><Instagram size={12} /> {instagram.label}</span>)
          : <span>{t("MAHARASHTRA, INDIA")}</span>}
        <span>© {academyName}</span>
      </div>
    </div>
    <div className="login-right">
      <div className="login-language"><LanguageSelect locale={locale} onChange={setLocale} /></div>
      <form className="login-form" onSubmit={submit}>
        <div className="mobile-login-brand">
          <span className="brand-emblem">{academyLogo ? <img src={academyLogo} alt="" style={{ width: "100%", height: "100%", objectFit: "contain" }} /> : <Shield size={20} />}</span>
          <b>{academyName}</b>
        </div>
        <div className="form-eyebrow">{t("WELCOME BACK")}</div>
        <h2>{t("Sign in to your portal")}</h2>
        <p className="login-subtitle">{t("Enter your account credentials.")}</p>
        {showPortalSwitch && <div className="login-portal-switch" role="group" aria-label={t("Choose portal")}>
          <button
            type="button"
            className={portalMode === "academy" ? "active" : ""}
            aria-pressed={portalMode === "academy"}
            onClick={() => onPortalChange("academy")}
          >
            {t("Academy")}
          </button>
          <button
            type="button"
            className={portalMode === "prime" ? "active" : ""}
            aria-pressed={portalMode === "prime"}
            onClick={() => onPortalChange("prime")}
          >
            {t("Prime Solutions")}
          </button>
        </div>}
        <label className="field-label">
          {t("Username, email or PRN")}
          <input
            type="text"
            autoComplete="username"
            value={identifier}
            onChange={(event) => setIdentifier(event.target.value)}
            required
          />
        </label>
        <label className="field-label">
          {t("Password")}
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </label>
        {error && <div className="form-error" role="alert">{error}</div>}
        {retryable && <button className="forgot-link" type="button" onClick={() => submit()}>
          {t("Retry")}
        </button>}
        <button className="button button-dark login-submit" type="submit" disabled={loading}>
          {t(loading ? "Loading..." : "Sign in")} <ArrowRight size={16} />
        </button>
      </form>
      {instagram && (instagram.href
        ? <a className="login-instagram-banner" href={instagram.href} target="_blank" rel="noopener noreferrer">
          <span className="login-instagram-badge"><Instagram size={16} /></span>
          <span className="login-instagram-copy">
            <small>{t("Follow on Instagram")}</small>
            <b>{instagram.label}</b>
          </span>
          <ExternalLink size={14} className="login-instagram-arrow" />
        </a>
        : <div className="login-instagram-banner">
          <span className="login-instagram-badge"><Instagram size={16} /></span>
          <span className="login-instagram-copy">
            <small>{t("Follow on Instagram")}</small>
            <b>{instagram.label}</b>
          </span>
        </div>)}
    </div>
  </main>;
}
