import { createCollectionService } from "../../../shared/storage/collectionStore.js";
import { academyProfileMapper } from "../mappers/academyProfileMapper.js";

function selectProfilesForUser(user, data) {
  const allowedRoles = ["public", "admin", "teacher", "student"];
  return allowedRoles.includes(user?.role) && Array.isArray(data.profile) ? data.profile : [];
}

export const USE_MOCK = true;
export const academyProfileService = createCollectionService("profile", selectProfilesForUser, {
  mapper: academyProfileMapper,
  useMock: USE_MOCK,
  endpoint: "academy-profile",
});
export async function getAcademyProfilesForUser(user) {
  return user ? academyProfileService.getForUser(user) : [];
}
export async function getAcademyProfiles(user) {
  return academyProfileService.getAll(user);
}
export async function getAcademyProfileById(id, options) {
  return academyProfileService.getById(id, options);
}
export async function createAcademyProfile(record) {
  return academyProfileService.create(record);
}
export async function updateAcademyProfile(id, record) {
  return academyProfileService.update(id, record);
}
export async function deleteAcademyProfile(id) {
  return academyProfileService.remove(id);
}
