import useCollection from "../../../shared/hooks/useCollection.js";
import { examinationService } from "../services/examinationService.js";

export default function useExamination(user) {
  return useCollection(examinationService, user);
}
