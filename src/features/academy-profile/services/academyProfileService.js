import { createCollectionService } from "../../../shared/storage/collectionStore.js";
import { academyProfileMapper } from "../mappers/academyProfileMapper.js";

export const USE_MOCK = true;
export const academyProfileService = createCollectionService("profile", null, {
  mapper: academyProfileMapper,
  useMock: USE_MOCK,
  endpoint: "academy-profile",
});
export async function getAcademyProfilesForUser(user) {
  return user ? academyProfileService.getForUser(user) : [];
}
export const getAcademyProfiles = academyProfileService.getAll;
export const getAcademyProfileById = academyProfileService.getById;
export const createAcademyProfile = academyProfileService.create;
export const updateAcademyProfile = academyProfileService.update;
export const deleteAcademyProfile = academyProfileService.remove;
