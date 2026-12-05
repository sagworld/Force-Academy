import { createCollectionService } from "../../../shared/storage/collectionStore.js";

export const academyProfileService = createCollectionService("profile");
export function getAcademyProfilesForUser(user) {
  return user ? academyProfileService.getAllSync() : [];
}
export const getAcademyProfiles = academyProfileService.getAll;
export const getAcademyProfileById = academyProfileService.getById;
export const createAcademyProfile = academyProfileService.create;
export const updateAcademyProfile = academyProfileService.update;
export const deleteAcademyProfile = academyProfileService.remove;
