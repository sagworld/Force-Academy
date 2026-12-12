import { apiClient } from "../../../services/apiClient.js";
import { authMapper } from "../mappers/authMapper.js";

export const USE_MOCK = false;

export async function getCurrentUser() {
  try {
    const response = await apiClient.get("auth/me");
    const user = response?.data ?? response;
    return user ? authMapper.fromApi(user) : null;
  } catch (error) {
    if (error?.status === 401) return null;
    throw error;
  }
}

export async function authenticate(identifier, password) {
  await apiClient.post("auth/login", { identifier, password }, { handleAuthErrors: false });
  const user = await getCurrentUser();
  if (!user) {
    throw new Error("The login succeeded but the session could not be loaded. Please try again.");
  }
  return user;
}

export async function logout() {
  await apiClient.post("auth/logout", {}, { handleAuthErrors: false });
}

export async function changePassword(currentPassword, newPassword) {
  await apiClient.post(
    "auth/change-password",
    { currentPassword, newPassword },
    { handleAuthErrors: false },
  );
  return getCurrentUser();
}

export async function getPublicBranding() {
  const response = await apiClient.get("public/branding", {
    handleAuthErrors: false,
    portalMode: "academy",
  });
  return response?.data ?? response;
}

export function validatePasswordChange(currentPassword, newPassword, confirmPassword) {
  if (newPassword.length < 8) return "Password must contain at least 8 characters.";
  if (newPassword !== confirmPassword) return "Passwords do not match.";
  if (newPassword === currentPassword) return "New password must differ from the current password.";
  return null;
}
