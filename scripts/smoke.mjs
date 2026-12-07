const [baseUrl] = process.argv.slice(2);
const loginId = process.env.SMOKE_LOGIN;
const password = process.env.SMOKE_PASSWORD;

if (!baseUrl || !loginId || !password) {
  throw new Error("Usage: npm run smoke -- <baseUrl> with SMOKE_LOGIN and SMOKE_PASSWORD set");
}

const base = new URL(baseUrl);
if (!["http:", "https:"].includes(base.protocol)) {
  throw new Error("Smoke-test base URL must use HTTP or HTTPS");
}
const origin = base.origin;
const api = (path) => new URL(`/api/v1${path}`, origin);
const headers = { Origin: origin };

async function checkedFetch(path, options = {}) {
  const response = await fetch(api(path), {
    ...options,
    headers: { ...headers, ...options.headers },
  });
  if (!response.ok) throw new Error(`${options.method ?? "GET"} ${path} failed with ${response.status}`);
  return response;
}

await checkedFetch("/health");
process.stdout.write("GET health: ok\n");
await checkedFetch("/public/branding");
process.stdout.write("GET public branding: ok\n");

const loginResponse = await checkedFetch("/auth/login", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ identifier: loginId, password }),
});
const setCookie = loginResponse.headers.get("set-cookie");
const sessionCookie = setCookie?.split(";", 1)[0];
if (!sessionCookie?.startsWith("__Host-vasid=")) {
  throw new Error("Login succeeded without the expected session cookie");
}
process.stdout.write("POST login: ok\n");

try {
  await checkedFetch("/auth/me", { headers: { Cookie: sessionCookie } });
  process.stdout.write("GET auth/me: ok\n");
  await checkedFetch("/dashboard", { headers: { Cookie: sessionCookie } });
  process.stdout.write("GET dashboard: ok\n");
} finally {
  await checkedFetch("/auth/logout", {
    method: "POST",
    headers: { Cookie: sessionCookie },
  });
  process.stdout.write("POST logout: ok\n");
}

process.stdout.write(
  "No academy records are changed. Login/logout create and remove a session and auth audit entries.\n",
);
