import { apiClient } from "../../../services/apiClient.js";

export async function listSelections() {
  const response = await apiClient.get("selections");
  return response?.data ?? response;
}

export async function createSelection(selection) {
  const response = await apiClient.post("selections", selection);
  return response?.data ?? response;
}

export async function deleteSelection(id) {
  return apiClient.delete(`selections/${encodeURIComponent(id)}`);
}
