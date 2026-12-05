import useCollection from "../../../shared/hooks/useCollection.js";
import { examinationService } from "../services/examinationService.js";

export default function useExamination() {
  return useCollection(examinationService);
}
