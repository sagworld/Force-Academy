import { spawn } from "node:child_process";
import { resolve } from "node:path";
import process from "node:process";

const children = [
  spawn(process.execPath, [resolve("node_modules/vite/bin/vite.js")], {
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
  ], {
    stdio: "inherit",
  }),
];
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
