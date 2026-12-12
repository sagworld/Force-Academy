import { useEffect, useState } from "react";
import { useAuth } from "../../../app/providers/AuthContext.jsx";
import { useUI } from "../../../app/providers/UIContext.jsx";
import { translate } from "../../../shared/i18n/index.js";
import useAcademyProfile from "../hooks/useAcademyProfile.js";
import { updateAcademyProfile } from "../services/academyProfileService.js";
import { getFileContentUrl, uploadFile } from "../../../services/fileService.js";
import PrimeConnectorCodePanel from "../components/PrimeConnectorCodePanel.jsx";

const emptyProfile = {
  name: "",
  subtitle: "",
  address: "",
  phone: "",
  email: "",
  instagramId: "",
};

export default function AcademyProfilePage() {
  const { user } = useAuth();
  const { locale, setToast } = useUI();
  const t = (value) => translate(locale, value);
  const profileState = useAcademyProfile(user);
  const profile = profileState.data[0] ?? null;
  const [form, setForm] = useState(emptyProfile);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [retryable, setRetryable] = useState(false);
  const [logoFileId, setLogoFileId] = useState(null);
  const [uploadingLogo, setUploadingLogo] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setForm({
      name: profile.name ?? "",
      subtitle: profile.subtitle ?? "",
      address: profile.address ?? "",
      phone: profile.phone ?? "",
      email: profile.email ?? "",
      instagramId: profile.instagramId ?? "",
    });
    setLogoFileId(profile.logoFileId ?? null);
  }, [profile]);

  async function saveProfile(event) {
    event?.preventDefault();
    if (!profile || user?.role !== "admin") return;
    setSaving(true);
    setError("");
    setRetryable(false);
    try {
      await updateAcademyProfile(profile.id, { ...form, logoFileId });
      await profileState.refresh();
      setToast(t("Profile updated successfully."));
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : t("Could not save this profile."));
      setRetryable(caughtError?.retryable === true);
    } finally {
      setSaving(false);
    }
  }

  async function uploadLogo(event) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    setUploadingLogo(true);
    setError("");
    try {
      const uploaded = await uploadFile(file, "logo");
      setLogoFileId(uploaded.id);
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : t("Could not upload the academy logo."));
    } finally {
      setUploadingLogo(false);
    }
  }

  if (profileState.loading) {
    return <div className="route-loading" role="status">{t("Loading...")}</div>;
  }
  if (profileState.error) {
    return <div className="data-page">
      <div className="form-error" role="alert">
        {profileState.error.message}
        <button type="button" className="button button-outline" onClick={profileState.refresh}>
          {t("Retry")}
        </button>
      </div>
    </div>;
  }
  if (!profile) {
    return <div className="data-page"><div className="form-error" role="alert">{t("Academy profile is unavailable.")}</div></div>;
  }

  const canEdit = user?.role === "admin";
  return <div className="data-page">
    <div className="page-intro"><div><h1>{t("Academy profile")}</h1></div></div>
    <section className="panel records-panel">
      <form onSubmit={saveProfile}>
        <div className="modal-fields">
          <label className="field-label">{t("Academy name")}
            <input maxLength={120} value={form.name} disabled={!canEdit} onChange={(event) => setForm((value) => ({ ...value, name: event.target.value }))} required />
          </label>
          <label className="field-label">{t("Academy subtitle")}
            <input maxLength={180} value={form.subtitle} disabled={!canEdit} onChange={(event) => setForm((value) => ({ ...value, subtitle: event.target.value }))} />
          </label>
          <label className="field-label">{t("Address")}
            <input maxLength={500} value={form.address} disabled={!canEdit} onChange={(event) => setForm((value) => ({ ...value, address: event.target.value }))} />
          </label>
          <label className="field-label">{t("Phone")}
            <input type="tel" maxLength={40} value={form.phone} disabled={!canEdit} onChange={(event) => setForm((value) => ({ ...value, phone: event.target.value }))} />
          </label>
          <label className="field-label">{t("Email")}
            <input type="email" maxLength={254} value={form.email} disabled={!canEdit} onChange={(event) => setForm((value) => ({ ...value, email: event.target.value }))} required />
          </label>
          <label className="field-label">{t("Instagram ID")}
            <input maxLength={120} placeholder="@academy_official" value={form.instagramId} disabled={!canEdit} onChange={(event) => setForm((value) => ({ ...value, instagramId: event.target.value }))} />
          </label>
          <label className="field-label">{t("Academy logo")}
            <input type="file" accept=".png,.jpg,.jpeg,.webp,.gif,image/png,image/jpeg,image/webp,image/gif" disabled={!canEdit || uploadingLogo || saving} onChange={uploadLogo} />
            <span>{t("PNG, JPEG, WEBP, or GIF; maximum 1 MB.")}</span>
            {logoFileId && <span className="person-cell">
              <img src={getFileContentUrl(logoFileId)} alt={t("Academy logo preview")} style={{ width: 48, height: 48, objectFit: "contain" }} />
              {canEdit && <button type="button" className="button button-outline" disabled={saving} onClick={() => setLogoFileId(null)}>{t("Remove logo")}</button>}
            </span>}
            {uploadingLogo && <span role="status">{t("Uploading logo...")}</span>}
          </label>
        </div>
        {error && <div className="form-error" role="alert">{error}</div>}
        {retryable && <button className="forgot-link" type="button" onClick={() => saveProfile()}>{t("Retry")}</button>}
        {canEdit && <div className="modal-footer">
          <button type="submit" className="button button-dark" disabled={saving || uploadingLogo}>
            {t(saving ? "Saving..." : "Save changes")}
          </button>
        </div>}
      </form>
    </section>
    {canEdit && <PrimeConnectorCodePanel academyCode={profile.academyCode} />}
  </div>;
}
