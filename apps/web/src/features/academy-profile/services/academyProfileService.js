import { apiClient } from "../../../services/apiClient.js";
import { academyProfileMapper } from "../mappers/academyProfileMapper.js";

export const USE_MOCK = false;

export async function getAcademyProfilesForUser(user) {
  if (!user) return [];
  const response = await apiClient.get("academy-profile");
  const profile = response?.data ?? response;
  return profile ? [academyProfileMapper.fromApi(profile)] : [];
}

export async function getAcademyProfiles(user) {
  return getAcademyProfilesForUser(user);
}

export async function getAcademyProfileById(_id, { user } = {}) {
  return (await getAcademyProfilesForUser(user))[0] ?? null;
}

export async function updateAcademyProfile(_id, record) {
  const body = {
    name: record.name,
    subtitle: record.subtitle,
    address: record.address,
    phone: record.phone,
    email: record.email,
  };
  const response = await apiClient.put("academy-profile", body);
  return response?.data ?? response;
}
