import { useCallback, useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { useUI } from "../../../app/providers/UIContext.jsx";
import { translate } from "../../../shared/i18n/index.js";
import {
  connectPrimeAcademy,
  listPrimeAcademies,
} from "../services/primeExaminationService.js";

export default function PrimeAcademyConnectorsPage() {
  const { locale, setToast } = useUI();
  const t = useCallback((value) => translate(locale, value), [locale]);
  const [academies, setAcademies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const isLocalDevelopment = typeof window !== "undefined"
    && window.location.hostname === "localhost"
    && window.location.port === "5173";

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setAcademies(await listPrimeAcademies());
    } catch (caughtError) {
      setError(caughtError.message || t("Could not load academy connectors."));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => { refresh(); }, [refresh]);

  async function addAcademy(event) {
    event.preventDefault();
    if (!isLocalDevelopment && /^[A-Fa-f0-9]{12,64}$/.test(code.trim())) {
      setError(t("The permanent Academy Code is only an identifier. Use the one-time Prime connection code from Academy Profile to connect."));
      return;
    }
    setSaving(true);
    setError("");
    try {
      await connectPrimeAcademy(code);
      setCode("");
      await refresh();
      setToast(t("Academy connector added."));
    } catch (caughtError) {
      setError(caughtError.message || t("Could not add academy connector."));
    } finally {
      setSaving(false);
    }
  }

  return <div className="data-page">
    <div className="page-intro">
      <div>
        <h1>{t("Academy Connectors")}</h1>
        <p>{t("Connect each academy to send papers for approval.")}</p>
      </div>
    </div>
    {error && <div className="form-error" role="alert">{t(error)}</div>}
    <form className="panel modal-fields" onSubmit={addAcademy}>
      <h2>{t("Add academy connector")}</h2>
      <label className="field-label">{t(isLocalDevelopment ? "Academy Code" : "Prime connection code")}
        <input
          name="code"
          maxLength={2048}
          value={code}
          placeholder={isLocalDevelopment ? t("Enter Academy Code") : "ACD1."}
          onChange={(event) => setCode(event.target.value)}
          autoComplete="off"
          required
        />
      </label>
      <p>{t(isLocalDevelopment
        ? "Enter the permanent Academy Code displayed on Academy Profile."
        : "The permanent Academy Code is only an identifier. Use the one-time Prime connection code from Academy Profile to connect.")}</p>
      <button className="button button-dark" type="submit" disabled={saving}>
        <Plus size={16} />{t(saving ? "Adding..." : "Verify and add academy")}
      </button>
    </form>
    <section className="panel records-panel">
      <div className="records-toolbar"><h2>{t("Connected academies")}</h2></div>
      {loading && <div role="status">{t("Loading...")}</div>}
      {!loading && academies.length === 0 && <p>{t("No academy connectors have been added yet.")}</p>}
      {!loading && academies.length > 0 && <div className="table-scroll">
        <table className="data-table">
          <thead><tr><th>{t("Academy")}</th><th>{t("Connector status")}</th></tr></thead>
          <tbody>{academies.map((academy) => (
            <tr key={academy.id}>
              <td>{academy.name}</td>
              <td>{t("Active")}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>}
    </section>
  </div>;
}
