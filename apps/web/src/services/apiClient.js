import { getPortalMode } from "./portalMode.js";

function apiUrl(path, portalMode = getPortalMode()) {
  const normalizedPath = String(path).replace(/^\/+/, "");
  const versionedPath = normalizedPath.startsWith("api/v1/")
    ? normalizedPath
    : `api/v1/${normalizedPath}`;
  return `${import.meta.env.DEV && portalMode === "prime" ? "/prime-api" : ""}/${versionedPath}`;
}

function dispatchClientEvent(name, detail) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(name, { detail }));
  }
}

export class ApiError extends Error {
  constructor(message, { status = 0, code = "API_ERROR", details = null, retryable = false } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.retryable = retryable;
  }
}

async function request(path, options = {}) {
  const { responseType, handleAuthErrors = true, portalMode, ...requestOptions } = options;
  const headers = new Headers(options.headers || {});
  headers.set("Accept", "application/json");

  let body = options.body;
  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
  const isBlob = typeof Blob !== "undefined" && body instanceof Blob;
  if (body !== undefined && !isFormData && !isBlob) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(apiUrl(path, portalMode), {
      ...requestOptions,
      credentials: "same-origin",
      headers,
      body,
    });
  } catch (error) {
    throw new ApiError("Unable to reach the service. Please try again.", {
      code: "NETWORK_ERROR",
      details: error,
      retryable: true,
    });
  }

  if (responseType === "blob" && response.ok) return response.blob();
  const contentType = response.headers.get("content-type") || "";
  let data = null;
  if (response.status !== 204) {
    try {
      data = contentType.includes("application/json")
        ? await response.json()
        : await response.text();
    } catch (error) {
      throw new ApiError("The server returned an unreadable response.", {
        status: response.status,
        code: "INVALID_RESPONSE",
        details: error,
      });
    }
  }

  if (!response.ok) {
    const code = typeof data === "object" && data ? data.code || "HTTP_ERROR" : "HTTP_ERROR";
    const details = typeof data === "object" && data ? data.details ?? null : null;
    let message = typeof data === "object" && data ? data.message || data.error : data;
    const retryable = response.status === 429 || response.status >= 500;

    if (response.status === 401 && handleAuthErrors) {
      dispatchClientEvent("auth:session-expired");
    }
    if (response.status === 403 && details?.reason === "PASSWORD_CHANGE_REQUIRED") {
      dispatchClientEvent("auth:password-change-required");
    }
    if (response.status === 429) {
      message = "Too many requests. Please wait a moment and try again.";
    } else if (response.status >= 500) {
      message = "The service is temporarily unavailable. Please try again.";
    }

    throw new ApiError(
      typeof message === "string" && message
        ? message
        : `Request failed with status ${response.status}.`,
      { status: response.status, code, details, retryable },
    );
  }
  return data;
}

export const apiClient = {
  request,
  get: (path, options) => request(path, { ...options, method: "GET" }),
  post: (path, body, options) => request(path, { ...options, method: "POST", body }),
  put: (path, body, options) => request(path, { ...options, method: "PUT", body }),
  patch: (path, body, options) => request(path, { ...options, method: "PATCH", body }),
  delete: (path, options) => request(path, { ...options, method: "DELETE" }),
};
