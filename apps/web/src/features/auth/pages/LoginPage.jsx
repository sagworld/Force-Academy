import { useEffect } from "react";
import { useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "../../../app/providers/AuthContext.jsx";
import { useUI } from "../../../app/providers/UIContext.jsx";
import { getPublicBranding } from "../services/authService.js";
import { translate } from "../../../shared/i18n/index.js";
import { Login } from "../index.js";
import { publicLogoUrl } from "../../../services/fileService.js";

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, authLoading, loginUser } = useAuth();
  const { locale, setLocale, setToast } = useUI();
  const [branding, setBranding] = useState(null);
  const t = (value) => translate(locale, value);
  const academyName = branding?.name?.trim() || "Academy Portal";
  const academySubtitle = branding?.subtitle?.trim() || "";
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
    if (user) navigate("/dashboard", { replace: true });
  }, [navigate, user]);

  async function handleLogin(identifier, password) {
    const user = await loginUser(identifier, password);
    setToast(`${t("Welcome back,")} ${user.name}.`);
    navigate(location.state?.from?.pathname || "/dashboard", { replace: true });
  }

  if (authLoading) return <div className="route-loading" role="status">{t("Loading...")}</div>;

  return <Login
    onLogin={handleLogin}
    locale={locale}
    setLocale={setLocale}
    academyName={academyName}
    academySubtitle={academySubtitle}
    academyLogo={academyLogo}
  />;
}
