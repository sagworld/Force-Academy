import { createCollectionService } from "../../../shared/storage/collectionStore.js";

export const noteService = createCollectionService("notes");
export const getNotes = noteService.getAll;
export const getNoteById = noteService.getById;
export const createNote = noteService.create;
export const updateNote = noteService.update;
export const deleteNote = noteService.remove;
