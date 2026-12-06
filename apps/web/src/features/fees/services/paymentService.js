import { apiClient } from "../../../services/apiClient.js";
import { feeMapper } from "../mappers/feeMapper.js";

export const USE_MOCK = false;

function queryString(options = {}) {
  const params = new URLSearchParams();
  ["studentId", "status", "from", "to", "method", "page", "pageSize"].forEach((key) => {
    const value = options.filters?.[key] ?? options[key];
    if (value !== undefined && value !== null && value !== "" && value !== "All records") {
      params.set(key, String(value));
    }
  });
  const sort = options.sort || (options.sortBy
    ? `${options.sortBy}:${options.sortDirection === "desc" ? "desc" : "asc"}`
    : undefined);
  if (sort) params.set("sort", sort);
  const suffix = params.toString();
  return suffix ? `?${suffix}` : "";
}

export const paymentService = {
  async list(options = {}) {
    if (!options.user) return { data: [], total: 0, page: 1, pageSize: 0 };
    const response = await apiClient.get(`fees/payments${queryString(options)}`);
    return {
      data: response.data.map(feeMapper.fromApi),
      total: response.meta.total,
      page: response.meta.page,
      pageSize: response.meta.pageSize,
    };
  },
  async getById(id) {
    const response = await apiClient.get(`fees/payments/${encodeURIComponent(id)}`);
    return feeMapper.fromApi(response.data);
  },
  async create(record, idempotencyKey = crypto.randomUUID()) {
    const response = await apiClient.post(
      "fees/payments",
      feeMapper.toApi(record),
      { headers: { "Idempotency-Key": idempotencyKey } },
    );
    return feeMapper.fromApi(response.data);
  },
  async update(id, record) {
    const response = await apiClient.put(
      `fees/payments/${encodeURIComponent(id)}`,
      feeMapper.updateToApi(record),
    );
    return feeMapper.fromApi(response.data);
  },
  async markPaid(id, values) {
    const response = await apiClient.post(
      `fees/payments/${encodeURIComponent(id)}/mark-paid`,
      values,
    );
    return feeMapper.fromApi(response.data);
  },
  async void(id, reason) {
    const response = await apiClient.post(
      `fees/payments/${encodeURIComponent(id)}/void`,
      { reason },
    );
    return feeMapper.fromApi(response.data);
  },
  async receipt(id) {
    const response = await apiClient.get(
      `fees/payments/${encodeURIComponent(id)}/receipt`,
    );
    return feeMapper.receiptFromApi(response.data);
  },
};

export async function getPaymentsForUser(user) {
  if (user?.role !== "admin" && user?.role !== "student") return [];
  return (await paymentService.list({ user, page: 1, pageSize: 100, sort: "paidOn:desc" })).data;
}

export async function getPayments(user, options = {}) {
  return paymentService.list({ ...options, user });
}

export async function getPaymentById(id, options) {
  return paymentService.getById(id, options);
}

export async function createPayment(record, idempotencyKey) {
  return paymentService.create(record, idempotencyKey);
}

export async function updatePayment(id, record) {
  return paymentService.update(id, record);
}

export async function markPaymentPaid(id, values) {
  return paymentService.markPaid(id, values);
}

export async function voidPayment(id, reason) {
  return paymentService.void(id, reason);
}

export async function getPaymentReceiptData(payment) {
  return paymentService.receipt(payment.id);
}

export async function getFeeOverview(options = {}) {
  const params = new URLSearchParams();
  ["batchId", "search", "feeStatus", "page", "pageSize", "sort"].forEach((key) => {
    if (options[key] !== undefined && options[key] !== null && options[key] !== "") {
      params.set(key, String(options[key]));
    }
  });
  const response = await apiClient.get(`fees/overview?${params.toString()}`);
  return {
    data: response.data.map(feeMapper.overviewFromApi),
    total: response.meta.total,
    page: response.meta.page,
    pageSize: response.meta.pageSize,
  };
}

export async function getFeeSummary(studentId) {
  const params = studentId ? `?studentId=${encodeURIComponent(studentId)}` : "";
  const response = await apiClient.get(`fees/summary${params}`);
  return feeMapper.summaryFromApi(response.data);
}
