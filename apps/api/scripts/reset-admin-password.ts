import { writeFile } from "node:fs/promises";
import process from "node:process";
import { z } from "zod";
import { generateTemporaryPassword, hashPassword } from "../../../shared/password.ts";

const argsSchema = z.object({
  loginId: z.string().trim().min(1).max(64).toLowerCase(),
}).strict();

function parseArguments(args: string[]): { loginId: string; generate: boolean } {
  let loginId: string | undefined;
  let generate = false;
  for (let index = 0; index < args.length; index += 1) {
    const option = args[index];
    if (option === "--generate-password") {
      if (generate) throw new Error("Duplicate --generate-password option");
      generate = true;
    } else if (option === "--login-id") {
      if (loginId !== undefined) throw new Error("Duplicate --login-id option");
      const value = args[index + 1];
      if (!value || value.startsWith("--")) throw new Error("--login-id requires a value");
      loginId = value;
      index += 1;
    } else {
      throw new Error(`Unknown option: ${option}`);
    }
  }
  if (loginId === undefined) {
    throw new Error("Usage: reset-admin-password.ts --login-id <id> [--generate-password]");
  }
  return { ...argsSchema.parse({ loginId }), generate };
}

function promptHiddenPassword(): Promise<string> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error("A hidden password prompt requires an interactive terminal; use --generate-password");
  }
  process.stdout.write("New admin password (input hidden): ");
  process.stdin.setRawMode(true);
  process.stdin.resume();

  return new Promise((resolve, reject) => {
    let password = "";
    const finish = (error?: Error) => {
      process.stdin.off("data", onData);
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdout.write("\n");
      if (error) reject(error);
      else resolve(password);
    };
    const onData = (chunk: string) => {
      for (const character of chunk) {
        if (character === "\u0003") {
          finish(new Error("Password prompt cancelled"));
          return;
        }
        if (character === "\u0004") {
          finish(new Error("Password prompt ended before a password was entered"));
          return;
        }
        if (character === "\r" || character === "\n") {
          finish();
          return;
        }
        if (character === "\u007f" || character === "\b") password = password.slice(0, -1);
        else password += character;
      }
    };
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", onData);
  });
}

function sqlString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

async function main(): Promise<void> {
  const { loginId, generate } = parseArguments(process.argv.slice(2));
  const pepper = process.env.PEPPER;
  if (!pepper) throw new Error("Set PEPPER to the same value as the Worker secret");

  const password = generate ? generateTemporaryPassword() : await promptHiddenPassword();
  if (password.length < 8 || password.length > 128) {
    throw new Error("Password must be between 8 and 128 characters");
  }

  const passwordHash = await hashPassword(password, pepper);
  const at = new Date().toISOString();
  const login = sqlString(loginId);
  const sql = `UPDATE users
SET password_hash = ${sqlString(passwordHash)},
    must_change_password = 1,
    failed_attempts = 0,
    locked_until = NULL,
    updated_at = ${sqlString(at)}
WHERE login_id = ${login} AND role = 'admin';

DELETE FROM sessions
WHERE user_id = (SELECT id FROM users WHERE login_id = ${login} AND role = 'admin');
`;

  await writeFile("reset-admin-password.sql", sql, {
    encoding: "utf8",
    flag: "wx",
    mode: 0o600,
  });
  if (generate) process.stdout.write(`Temporary admin password (shown once): ${password}\n`);
  process.stdout.write(
    "Wrote reset-admin-password.sql. Apply it only with the pinned production Wrangler command.\n",
  );
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Admin password reset failed";
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
