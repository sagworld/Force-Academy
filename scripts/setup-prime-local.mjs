import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { access, readFile, writeFile, unlink } from "node:fs/promises";
import { constants } from "node:fs";
import { resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const primeDir = resolve(root, "apps/api/prime-local");
const config = resolve(primeDir, "wrangler.jsonc");
const varsFile = resolve(primeDir, ".dev.vars");
const localStateDir = resolve(primeDir, ".wrangler");
const sqlFile = resolve(primeDir, "create-prime-user.sql");
const wrangler = resolve(root, "node_modules/wrangler/bin/wrangler.js");
const createAdmin = resolve(root, "apps/api/scripts/create-admin.ts");
const loginId = "primeadmin@local.prime";
let generatedSql = false;

function runNode(args, options = {}) {
  const result = spawnSync(process.execPath, args, {
    cwd: root,
    encoding: "utf8",
    ...options,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(
      [result.stdout, result.stderr].filter(Boolean).join("\n").trim()
      || `Command failed with exit code ${result.status}`,
    );
  }
  return result.stdout;
}

async function loadOrCreateLocalSecrets() {
  try {
    await access(varsFile, constants.F_OK);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    try {
      await access(localStateDir, constants.F_OK);
      throw new Error("Prime local secrets are missing while local database state exists; refusing to replace the password pepper");
    } catch (stateError) {
      if (stateError.code !== "ENOENT") throw stateError;
    }
    const secrets = [
      `PEPPER=${randomBytes(32).toString("hex")}`,
      `CONNECTOR_ENCRYPTION_KEY=${randomBytes(32).toString("hex")}`,
      "",
    ].join("\n");
    await writeFile(varsFile, secrets, { encoding: "utf8", flag: "wx", mode: 0o600 });
  }

  const entries = new Map(
    (await readFile(varsFile, "utf8"))
      .split(/\r?\n/)
      .filter((line) => line && !line.startsWith("#"))
      .map((line) => {
        const separator = line.indexOf("=");
        if (separator < 1) throw new Error("Invalid entry in Prime local .dev.vars");
        return [line.slice(0, separator).trim(), line.slice(separator + 1).trim()];
      }),
  );
  const pepper = entries.get("PEPPER");
  const encryptionKey = entries.get("CONNECTOR_ENCRYPTION_KEY");
  if (!pepper || !encryptionKey || encryptionKey.length < 32) {
    throw new Error("Prime local .dev.vars must contain PEPPER and a 32-character CONNECTOR_ENCRYPTION_KEY");
  }
  return pepper;
}

function findPrimeAccount() {
  const output = runNode([
    wrangler,
    "d1",
    "execute",
    "veer-prime-local-only",
    "--local",
    "--config",
    config,
    "--command",
    "SELECT login_id FROM users WHERE portal_type = 'prime' LIMIT 1;",
    "--json",
  ]);
  const results = JSON.parse(output);
  return results.flatMap((result) => result.results ?? []);
}

async function main() {
  const pepper = await loadOrCreateLocalSecrets();

  runNode([
    wrangler,
    "d1",
    "migrations",
    "apply",
    "veer-prime-local-only",
    "--local",
    "--config",
    config,
    "--force",
  ], { stdio: "inherit" });

  const existingAccounts = findPrimeAccount();
  if (existingAccounts.length > 0) {
    process.stdout.write(
      `Prime local account already exists (${existingAccounts[0].login_id}); `
      + "setup did not change its password.\n"
      + "Use http://localhost:5173 and choose Prime Solutions on the shared login page.\n",
    );
    return;
  }

  try {
    await access(sqlFile, constants.F_OK);
    throw new Error(`Remove the existing temporary SQL file before setup: ${sqlFile}`);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }

  const bootstrapOutput = runNode([
    "--experimental-strip-types",
    createAdmin,
    "--portal",
    "prime",
    "--login-id",
    loginId,
    "--name",
    "Prime Solutions",
    "--generate-password",
  ], {
    cwd: primeDir,
    env: { ...process.env, PEPPER: pepper },
  });
  generatedSql = true;
  const password = bootstrapOutput.match(/Temporary prime portal password \(shown once\): ([^\r\n]+)/)?.[1];
  if (!password) throw new Error("The Prime bootstrap did not return a temporary password");

  runNode([
    wrangler,
    "d1",
    "execute",
    "veer-prime-local-only",
    "--local",
    "--config",
    config,
    "--file",
    sqlFile,
    "--yes",
  ], { stdio: "inherit" });

  process.stdout.write(
    `\nPrime sign-in is available on the Academy login page at http://localhost:5173\n`
    + `Username: ${loginId}\n`
    + `Temporary password (shown once): ${password}\n`
    + "Change this password at first sign-in. This account is local-only.\n",
  );
}

main()
  .catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.message : "Prime local setup failed"}\n`);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (!generatedSql) return;
    try {
      await unlink(sqlFile);
    } catch (error) {
      if (error.code !== "ENOENT") {
        process.stderr.write(`Could not remove temporary Prime SQL file: ${error.message}\n`);
        process.exitCode = 1;
      }
    }
  });
