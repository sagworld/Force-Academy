import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import process from "node:process";

const primeLocalSecrets = resolve("apps/api/prime-local/.dev.vars");
const localConnectorToken = randomBytes(32).toString("hex");
const children = [
  spawn(process.execPath, [resolve("node_modules/vite/bin/vite.js"), "--host", "127.0.0.1"], {
    cwd: resolve("apps/web"),
    stdio: "inherit",
  }),
  spawn(process.execPath, [
    resolve("node_modules/wrangler/bin/wrangler.js"),
    "dev",
    "--local",
    "--config",
    "apps/api/wrangler.jsonc",
    "--env",
    "production",
    "--var",
    "APP_ENV:local",
    "--var",
    "APP_ORIGIN:http://localhost:5173",
    "--var",
    `ACADEMY_CONNECTOR_TOKEN:${localConnectorToken}`,
  ], {
    stdio: "inherit",
  }),
];

if (existsSync(primeLocalSecrets)) {
  children.push(spawn(process.execPath, [
    resolve("node_modules/wrangler/bin/wrangler.js"),
    "dev",
    "--local",
    "--config",
    resolve("apps/api/prime-local/wrangler.jsonc"),
    "--port",
    "8788",
  ], {
    stdio: "inherit",
  }));
} else {
  console.log("Prime local API is disabled. Run npm run prime:local:setup to enable Prime sign-in.");
}
let stopping = false;

function stop(exitCode) {
  if (stopping) return;
  stopping = true;
  process.exitCode = exitCode;
  for (const child of children) {
    if (child.exitCode === null) child.kill();
  }
}

for (const child of children) {
  child.once("error", (error) => {
    console.error("Could not start a development process.", error);
    stop(1);
  });
  child.once("exit", (code, signal) => {
    if (!stopping) {
      console.error(`A development process exited (${signal || code}).`);
      stop(code ?? 1);
    }
  });
}

process.once("SIGINT", () => stop(130));
process.once("SIGTERM", () => stop(143));
