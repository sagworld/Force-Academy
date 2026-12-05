import { createCollectionService } from "../../../shared/storage/collectionStore.js";
import {
  deleteNoteFile, getNoteFile, saveNoteFile,
} from "../../../shared/storage/index.js";
import { apiClient } from "../../../services/apiClient.js";
import { noteMapper } from "../mappers/noteMapper.js";
import { mockDelay } from "../../../shared/utils/mockDelay.js";

function selectNotesForUser(user, data) {
  const notes = Array.isArray(data.notes) ? data.notes : [];
  if (user?.role === "student") {
    return notes.filter((note) => note.status?.toLowerCase() === "published" && note.attachment?.id);
  }
  return user?.role === "admin" || user?.role === "teacher" ? notes : [];
}

export const USE_MOCK = true;
export const noteService = createCollectionService("notes", selectNotesForUser, {
  mapper: noteMapper,
  useMock: USE_MOCK,
  endpoint: "notes",
});
export async function getNotesForUser(user) {
  return noteService.getForUser(user);
}
export async function getNotes(user) {
  return noteService.getAll(user);
}
export async function getNoteById(id, options) {
  return noteService.getById(id, options);
}
export async function createNote(record) {
  return noteService.create(record);
}
export async function updateNote(id, record) {
  return noteService.update(id, record);
}
export async function deleteNote(id) {
  return noteService.remove(id);
}

export async function getNoteAttachment(id, user) {
  const note = await noteService.getById(id, { user });
  if (!note) throw new Error(`Note not found or unavailable: ${id}`);
  if (!USE_MOCK) {
    return apiClient.get(`notes/${encodeURIComponent(id)}/attachment`, { responseType: "blob" });
  }
  await mockDelay();
  return getNoteFile(id);
}

export async function saveNoteAttachment(id, file) {
  if (!USE_MOCK) {
    const formData = new FormData();
    formData.append("file", file);
    return apiClient.post(`notes/${encodeURIComponent(id)}/attachment`, formData);
  }
  await mockDelay();
  return saveNoteFile(id, file);
}

export async function deleteNoteAttachment(id) {
  if (!USE_MOCK) {
    return apiClient.delete(`notes/${encodeURIComponent(id)}/attachment`);
  }
  await mockDelay();
  return deleteNoteFile(id);
}

export async function publishNote(id, published, user) {
  if (!USE_MOCK) {
    return apiClient.patch(`notes/${encodeURIComponent(id)}/publication`, { published });
  }
  const record = await noteService.getById(id, { user });
  if (!record) throw new Error(`Note not found: ${id}`);
  return noteService.update(id, { status: published ? "Published" : "Draft" });
}
