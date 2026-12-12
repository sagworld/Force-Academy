import { apiClient } from "../../../services/apiClient.js";
import { academyProfileMapper } from "../mappers/academyProfileMapper.js";

export const USE_MOCK = false;

export async function getAcademyProfilesForUser(user) {
  if (!user) return [];
  if (user.role === "prime") return [];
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
  if (Object.prototype.hasOwnProperty.call(record, "instagramId")) {
    body.instagramId = record.instagramId ?? "";
  }
  if (Object.prototype.hasOwnProperty.call(record, "logoFileId")) {
    body.logoFileId = record.logoFileId;
  }
  if (Object.prototype.hasOwnProperty.call(record, "feeQrFileId")) {
    body.feeQrFileId = record.feeQrFileId;
  }
  const response = await apiClient.put("academy-profile", body);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("academy-profile-updated"));
  }
  return response?.data ?? response;
}

export async function generatePrimeConnectorCode() {
  const response = await apiClient.post("connector/invitations", {});
  const result = response?.data ?? response;
  if (
    !result ||
    typeof result.code !== "string" ||
    typeof result.academyName !== "string" ||
    typeof result.expiresAt !== "string"
  ) {
    throw new Error("Academy connector invitation response is invalid.");
  }
  return result;
}
