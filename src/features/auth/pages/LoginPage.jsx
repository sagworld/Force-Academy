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
  const { user, loginUser, changePassword } = useAuth();
  const { locale, setLocale, setToast } = useUI();
  const { data: profiles } = useAcademyProfile();
  const t = (value) => translate(locale, value);
  const profile = profiles[0] || {};
  const academyName = profile.name?.trim() || "Veer Defence Academy";

  useEffect(() => {
    if (user) navigate("/dashboard", { replace: true });
  }, [navigate, user]);

  function handleLogin(user) {
    loginUser(user);
    setToast(`${t("Welcome back,")} ${user.name}.`);
    navigate(location.state?.from?.pathname || "/dashboard", { replace: true });
  }

  return <Login
    onLogin={handleLogin}
    onChangePassword={changePassword}
    locale={locale}
    setLocale={setLocale}
    academyName={academyName}
    academyLogo={profile.logo || ""}
  />;
}
