import { createCollectionService } from "../../../shared/storage/collectionStore.js";

function selectNotesForUser(user, data) {
  const notes = Array.isArray(data.notes) ? data.notes : [];
  if (user?.role === "student") {
    return notes.filter((note) => note.status?.toLowerCase() === "published" && note.attachment?.id);
  }
  return user?.role === "admin" || user?.role === "teacher" ? notes : [];
}

export const noteService = createCollectionService("notes", selectNotesForUser);
export function getNotesForUser(user) {
  return noteService.getForUserSync(user);
}
export const getNotes = noteService.getAll;
export const getNoteById = noteService.getById;
export const createNote = noteService.create;
export const updateNote = noteService.update;
export const deleteNote = noteService.remove;
