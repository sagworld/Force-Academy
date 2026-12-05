import useCollection from "../../../shared/hooks/useCollection.js";
import { noteService } from "../services/noteService.js";
import {
  deleteNoteAttachment, getNoteAttachment, publishNote, saveNoteAttachment,
} from "../services/noteService.js";

export default function useNote(user) {
  return {
    ...useCollection(noteService, user),
    getNoteAttachment,
    saveNoteAttachment,
    deleteNoteAttachment,
    publishNote,
  };
}
