import { apiClient } from "../../../services/apiClient.js";
import { dashboardMapper } from "../mappers/dashboardMapper.js";

export const USE_MOCK = false;

export async function getDashboardData(user) {
  if (!user) return null;
  const response = await apiClient.get("dashboard");
  return dashboardMapper.fromApi(response?.data ?? response);
}
