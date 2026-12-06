import { apiClient } from "./apiClient.js";

export async function uploadFile(file, purpose) {
  const formData = new FormData();
  formData.set("file", file);
  formData.set("purpose", purpose);
  const response = await apiClient.post("files", formData);
  return response.data;
}

export function getFileContentUrl(id) {
  return `/api/v1/files/${encodeURIComponent(id)}/content`;
}

export const publicLogoUrl = "/api/v1/public/branding/logo";
