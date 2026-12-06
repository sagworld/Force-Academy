import { useEffect, useState } from "react";
import { Download, Filter, MoreHorizontal, Plus, Search, Settings2, X } from "lucide-react";
import { useAuth } from "../../../app/providers/AuthContext.jsx";
import { useUI } from "../../../app/providers/UIContext.jsx";
import { useNote } from "../index.js";
import { createNote, deleteNote, publishNote, updateNote } from "../services/noteService.js";
import { uploadFile } from "../../../services/fileService.js";
import { NoteDownloadLink } from "../components/NoteDownloadLink.jsx";
import { Avatar, StatusPill } from "../../../shared/components/ui/index.js";
import { translate } from "../../../shared/i18n/index.js";

const pageSize = 10;
const allowedTypes = ".pdf,.txt,.md,.doc,.docx";
const maxFileSize = 25 * 1024 * 1024;

function NoteModal({ record, locale, onClose, onSave }) {
  const t = (value) => translate(locale, value);
  const [file, setFile] = useState(null);
  const [removeFile, setRemoveFile] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const values = {
      name: String(form.get("title") || "").trim(),
      subject: String(form.get("subject") || "").trim(),
      description: String(form.get("description") || "").trim(),
    };
    if (!record) values.status = String(form.get("status") || "Draft");
    setSaving(true);
    setError("");
    try {
      if (file) {
        const uploaded = await uploadFile(file, "note_attachment");
        values.fileId = uploaded.id;
      } else if (removeFile) {
        values.fileId = null;
      }
      await onSave(values);
      onClose();
    } catch (caughtError) {
      setError(caughtError?.message || t("Could not save this note."));
    } finally {
      setSaving(false);
    }
  }

  function chooseFile(event) {
    const selected = event.currentTarget.files?.[0] ?? null;
    event.currentTarget.value = "";
    if (!selected) return;
    if (selected.size === 0 || selected.size > maxFileSize) {
      setError(t("Choose a non-empty file no larger than 25 MB."));
      return;
    }
    const extension = selected.name.slice(selected.name.lastIndexOf(".")).toLowerCase();
    if (!allowedTypes.split(",").includes(extension)) {
      setError(t("Choose a PDF, TXT, Markdown, DOC, or DOCX file."));
      return;
    }
    setFile(selected);
    setRemoveFile(false);
    setError("");
  }

  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && !saving && onClose()}>
    <form className="record-modal" onSubmit={submit}>
      <div className="modal-heading">
        <div><span className="modal-kicker">{t(record ? "EDIT NOTE" : "NEW NOTE")}</span><h2>{t(record ? "Edit note" : "Add note")}</h2></div>
        <button type="button" className="icon-button" onClick={onClose} disabled={saving} aria-label={t("Close dialog")}><X size={19} /></button>
      </div>
      <div className="modal-fields">
        <label className="field-label">{t("Title")}<input name="title" maxLength="160" defaultValue={record?.name || ""} required /></label>
        <label className="field-label">{t("Subject")}<input name="subject" maxLength="100" defaultValue={record?.subject || ""} required /></label>
        <label className="field-label">{t("Description")}<textarea name="description" maxLength="4000" defaultValue={record?.description || ""} required /></label>
        {!record && <label className="field-label">{t("Publication status")}
          <select name="status" defaultValue="Draft"><option value="Draft">{t("Draft")}</option><option value="Published">{t("Published")}</option></select>
        </label>}
      </div>
      <div className="question-attachment-editor">
        <label className="field-label">{t("Note attachment")}
          <input type="file" accept={allowedTypes} onChange={chooseFile} disabled={saving} />
        </label>
        <p>{t("Allowed types: PDF, TXT, Markdown, DOC, DOCX. Maximum size: 25 MB.")}</p>
        {file && <div className="question-attachment-preview"><Download size={16} /><span title={file.name}>{file.name}</span></div>}
        {!file && record?.attachment && !removeFile && <div className="question-attachment-preview">
          <Download size={16} /><span title={record.attachment.name}>{record.attachment.name}</span>
          <button type="button" className="button button-outline" onClick={() => setRemoveFile(true)}>{t("Remove file")}</button>
        </div>}
        {removeFile && <p>{t("The attachment will be removed when you save.")}</p>}
      </div>
      {error && <div className="form-error" role="alert">{error}</div>}
      {saving && <div role="status">{t("Uploading and saving...")}</div>}
      <div className="modal-footer">
        <button type="button" className="button button-outline" onClick={onClose} disabled={saving}>{t("Cancel")}</button>
        <button type="submit" className="button button-dark" disabled={saving}>{t(saving ? "Saving..." : "Save note")}</button>
      </div>
    </form>
  </div>;
}

export default function NotesPage() {
  const { user } = useAuth();
  const { locale, search, setSearch, setToast } = useUI();
  const t = (value) => translate(locale, value);
  const [filter, setFilter] = useState("All records");
  const [currentPage, setCurrentPage] = useState(1);
  const [modalRecord, setModalRecord] = useState(null);
  const [isAdding, setIsAdding] = useState(false);
  const query = {
    search,
    filter,
    page: currentPage,
    pageSize,
    sort: "createdAt:desc",
  };
  const notesState = useNote(user, query);
  const canWrite = user.role === "admin" || user.role === "teacher";
  const totalPages = Math.max(1, Math.ceil(notesState.total / pageSize));

  useEffect(() => {
    setCurrentPage(1);
  }, [search, filter]);

  async function save(values) {
    if (modalRecord) await updateNote(modalRecord.id, values);
    else await createNote(values);
    await notesState.refresh();
    setToast(t(modalRecord ? "Note updated." : "Note created."));
  }

  async function togglePublication(note) {
    try {
      await publishNote(note.id, note.status !== "Published");
      await notesState.refresh();
      setToast(t(note.status === "Published" ? "Note unpublished." : "Note published."));
    } catch (error) {
      setToast(error?.message || t("Could not update note publication."));
    }
  }

  async function removeNote(note) {
    if (!window.confirm(`${t("Delete")} "${note.name}"? ${t("This action cannot be undone.")}`)) return;
    try {
      await deleteNote(note.id);
      await notesState.refresh();
      setToast(t("Note deleted."));
    } catch (error) {
      setToast(error?.message || t("Could not delete this note."));
    }
  }

  if (notesState.error) return <div className="content-area">
    <div className="form-error" role="alert">{t("Could not load notes. Please try again.")}
      <button type="button" className="button button-outline" onClick={notesState.refresh}>{t("Retry")}</button>
    </div>
  </div>;
  if (notesState.loading) return <div className="content-area" role="status">{t("Loading...")}</div>;

  return <div className="data-page">
    <div className="page-intro"><div><h1>{t("Notes")}</h1></div>
      {canWrite && <button className="button button-dark" type="button" onClick={() => setIsAdding(true)}><Plus size={16} />{t("Add note")}</button>}
    </div>
    <section className="panel records-panel">
      <div className="records-toolbar">
        <div className="records-count"><b>{notesState.total} {t(notesState.total === 1 ? "note" : "notes")}</b></div>
        <div className="toolbar-actions">
          <label className="table-search"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("Search notes...")} /></label>
          <label className="filter-control"><Filter size={15} /><select value={filter} onChange={(event) => setFilter(event.target.value)}>
            {["All records", "Published", "Draft"].map((status) => <option key={status} value={status}>{t(status)}</option>)}
          </select></label>
        </div>
      </div>
      <div className="table-scroll"><table className="data-table"><thead><tr>
        <th>{t("Title")}</th><th>{t("Subject")}</th><th>{t("Attachment")}</th><th>{t("Status")}</th>{canWrite && <th>{t("Actions")}</th>}
      </tr></thead><tbody>
        {notesState.data.map((note) => <tr key={note.id}>
          <td><div className="person-cell"><Avatar name={note.name} /><b>{note.name}</b></div><small>{note.description}</small></td>
          <td>{note.subject}</td>
          <td>{note.attachment?.id
            ? <NoteDownloadLink attachment={note.attachment} user={user} locale={locale} />
            : "—"}</td>
          <td><StatusPill locale={locale}>{note.status}</StatusPill></td>
          {canWrite && <td><div className="row-actions">
            {note.canManage && <>
              <button type="button" title={t("Edit note")} onClick={() => setModalRecord(note)}><Settings2 size={15} /></button>
              <button type="button" className="button button-outline" onClick={() => togglePublication(note)}>{t(note.status === "Published" ? "Unpublish" : "Publish")}</button>
              <button type="button" title={t("Delete note")} onClick={() => removeNote(note)}><MoreHorizontal size={17} /></button>
            </>}
          </div></td>}
        </tr>)}
        {notesState.data.length === 0 && <tr><td className="empty-row" colSpan={canWrite ? 5 : 4}>{t("No notes found.")}</td></tr>}
      </tbody></table></div>
      <div className="table-pagination"><span>{t("Page")} {currentPage} {t("of")} {totalPages}</span><div>
        <button type="button" disabled={currentPage <= 1} onClick={() => setCurrentPage((page) => page - 1)}>{t("Previous")}</button>
        <button type="button" disabled={currentPage >= totalPages} onClick={() => setCurrentPage((page) => page + 1)}>{t("Next")}</button>
      </div></div>
    </section>
    {(isAdding || modalRecord) && <NoteModal
      record={modalRecord}
      locale={locale}
      onClose={() => { setModalRecord(null); setIsAdding(false); }}
      onSave={save}
    />}
  </div>;
}
