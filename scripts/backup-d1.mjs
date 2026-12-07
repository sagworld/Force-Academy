import { mkdir } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { join } from "node:path";

const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
const output = join("backups", `${timestamp}.sql`);
await mkdir("backups", { recursive: true });

const executable = process.platform === "win32" ? "npx.cmd" : "npx";
const result = spawnSync(
  executable,
  [
    "wrangler",
    "d1",
    "export",
    "veer-academy-db-prod",
    "--remote",
    "--output",
    output,
    "--config",
    "apps/api/wrangler.jsonc",
    "--env",
    "production",
  ],
  { stdio: "inherit", shell: process.platform === "win32" },
);

if (result.error) throw result.error;
if (result.status !== 0) process.exitCode = result.status ?? 1;
else process.stdout.write(`D1 export written to ${output}\n`);
