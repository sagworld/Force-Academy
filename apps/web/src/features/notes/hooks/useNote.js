import useCollection from "../../../shared/hooks/useCollection.js";
import { noteService } from "../services/noteService.js";
import { publishNote } from "../services/noteService.js";

export default function useNote(user, query = {}) {
  return {
    ...useCollection(noteService, user, query),
    publishNote,
  };
}
