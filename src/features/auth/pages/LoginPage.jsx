import { useEffect } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "../../../app/providers/AuthContext.jsx";
import { useUI } from "../../../app/providers/UIContext.jsx";
import { useAcademyProfile } from "../../academy-profile/index.js";
import { translate } from "../../../shared/i18n/index.js";
import { Login } from "../index.js";

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, authLoading, loginUser, changePassword } = useAuth();
  const { locale, setLocale, setToast } = useUI();
  const profileState = useAcademyProfile();
  const { data: profiles } = profileState;
  const t = (value) => translate(locale, value);
  const profile = profiles[0] || {};
  const academyName = profile.name?.trim() || "Veer Defence Academy";

  useEffect(() => {
    if (user) navigate("/dashboard", { replace: true });
  }, [navigate, user]);

  async function handleLogin(user) {
    await loginUser(user);
    setToast(`${t("Welcome back,")} ${user.name}.`);
    navigate(location.state?.from?.pathname || "/dashboard", { replace: true });
  }

  if (authLoading || profileState.loading) return <div className="route-loading" role="status">{t("Loading...")}</div>;
  if (profileState.error) return <div className="content-area">
    <div className="form-error" role="alert">
      {t("Could not load academy profile. Please try again.")}
      <button type="button" className="button button-outline" onClick={profileState.refresh}>{t("Retry")}</button>
    </div>
  </div>;

  return <Login
    onLogin={handleLogin}
    onChangePassword={changePassword}
    locale={locale}
    setLocale={setLocale}
    academyName={academyName}
    academyLogo={profile.logo || ""}
  />;
}
