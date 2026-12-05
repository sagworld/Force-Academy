import useCollection from "../../../shared/hooks/useCollection.js";
import { academyProfileService } from "../services/academyProfileService.js";

const publicProfileUser = { role: "public" };

export default function useAcademyProfile(user = publicProfileUser) {
  return useCollection(academyProfileService, user);
}
