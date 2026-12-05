import useCollection from "../../../shared/hooks/useCollection.js";
import { academyProfileService } from "../services/academyProfileService.js";

export default function useAcademyProfile() {
  return useCollection(academyProfileService);
}
