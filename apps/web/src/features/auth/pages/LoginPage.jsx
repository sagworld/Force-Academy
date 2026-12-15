import { useEffect } from "react";
import { useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "../../../app/providers/AuthContext.jsx";
import { useUI } from "../../../app/providers/UIContext.jsx";
import { getPublicBranding } from "../services/authService.js";
import { translate } from "../../../shared/i18n/index.js";
import { Login } from "../index.js";
import { publicLogoUrl } from "../../../services/fileService.js";
import { getPortalMode, setPortalMode } from "../../../services/portalMode.js";

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, authLoading, loginUser } = useAuth();
  const { locale, setLocale, setToast } = useUI();
  const [branding, setBranding] = useState(null);
  const [portalMode, updatePortalMode] = useState(getPortalMode);
  const t = (value) => translate(locale, value);
  const academyName = branding?.name?.trim() || "Academy Portal";
  const academySubtitle = branding?.subtitle?.trim() || "";
  const academyInstagram = branding?.instagramId?.trim() || "";
  const academyLogo = branding?.hasLogo ? publicLogoUrl : "";

  useEffect(() => {
    let active = true;
    getPublicBranding()
      .then((response) => {
        if (active) setBranding(response);
      })
      .catch(() => {
        if (active) setBranding(null);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (user) navigate(user.role === "prime" ? "/paper-setting" : "/dashboard", { replace: true });
  }, [navigate, user]);

  function handlePortalChange(nextMode) {
    setPortalMode(nextMode);
    updatePortalMode(nextMode);
  }

  async function handleLogin(identifier, password) {
    const user = await loginUser(identifier, password, portalMode);
    setToast(`${t("Welcome back,")} ${user.name}.`);
    const destination = user.role === "prime"
      ? "/paper-setting"
      : location.state?.from?.pathname || "/dashboard";
    navigate(destination, { replace: true });
  }

  if (authLoading) return <div className="route-loading" role="status">{t("Loading...")}</div>;

  return <Login
    onLogin={handleLogin}
    portalMode={portalMode}
    onPortalChange={handlePortalChange}
    showPortalSwitch={import.meta.env.DEV}
    locale={locale}
    setLocale={setLocale}
    academyName={academyName}
    academySubtitle={academySubtitle}
    academyInstagram={academyInstagram}
    academyLogo={academyLogo}
  />;
}
