import useCollection from "../../../shared/hooks/useCollection.js";
import { noteService } from "../services/noteService.js";

export default function useNote() {
  return useCollection(noteService);
}
