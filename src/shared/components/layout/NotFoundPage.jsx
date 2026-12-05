import { useNavigate } from "react-router-dom";
import { useAuth } from "../../../app/providers/AuthContext.jsx";
import { translate } from "../../i18n/index.js";
import { useUI } from "../../../app/providers/UIContext.jsx";

export default function NotFoundPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { locale } = useUI();
  const t = (value) => translate(locale, value);
  return <div className="data-page">
    <div className="page-intro"><div><h1>{t("Page not found")}</h1></div></div>
    <section className="panel records-panel">
      <p>{t("The page you are looking for does not exist.")}</p>
      <button className="button button-dark" onClick={() => navigate(user ? "/dashboard" : "/login")}>
        {t(user ? "Back to dashboard" : "Back to sign in")}
      </button>
    </section>
  </div>;
}
