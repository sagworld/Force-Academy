const baseUrl = import.meta.env.VITE_API_BASE_URL || "";

export class ApiError extends Error {
  constructor(message, { status = 0, code = "API_ERROR", details = null } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function authHeader() {
  if (typeof localStorage === "undefined") return {};
  const token = localStorage.getItem("veer-academy-token");
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function request(path, options = {}) {
  const url = `${baseUrl.replace(/\/+$/, "")}/${String(path).replace(/^\/+/, "")}`;
  const { responseType, ...requestOptions } = options;
  const headers = new Headers(options.headers || {});
  headers.set("Accept", "application/json");
  Object.entries(authHeader()).forEach(([name, value]) => headers.set(name, value));

  let body = options.body;
  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
  const isBlob = typeof Blob !== "undefined" && body instanceof Blob;
  if (body !== undefined && !isFormData && !isBlob) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(url, { ...requestOptions, headers, body });
  } catch (error) {
    throw new ApiError(error instanceof Error ? error.message : "Network request failed.", {
      code: "NETWORK_ERROR",
      details: error,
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
    const message = typeof data === "object" && data
      ? data.message || data.error
      : data;
    throw new ApiError(message || `Request failed with status ${response.status}.`, {
      status: response.status,
      code: typeof data === "object" && data ? data.code || "HTTP_ERROR" : "HTTP_ERROR",
      details: data,
    });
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
