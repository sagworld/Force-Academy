import { writeFile } from "node:fs/promises";
import process from "node:process";
import { z } from "zod";
import { prefixedUlid } from "../../../shared/ids.ts";
import { generateTemporaryPassword, hashPassword } from "../../../shared/password.ts";

const cliSchema = z
  .object({
    loginId: z.string().trim().min(1).max(64).toLowerCase(),
    name: z.string().trim().min(1).max(120),
  })
  .strict();

function parseArguments(args: string[]): {
  loginId: string;
  name: string;
  generate: boolean;
  portalType: "academy" | "prime";
} {
  let loginId: string | undefined;
  let name: string | undefined;
  let generate = false;
  let portalType: "academy" | "prime" = "academy";
  let portalSpecified = false;
  for (let index = 0; index < args.length; index += 1) {
    const option = args[index];
    if (option === "--generate-password") {
      if (generate) throw new Error("Duplicate --generate-password option");
      generate = true;
    } else if (option === "--login-id" || option === "--name") {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) {
        throw new Error(`${option} requires a value`);
      }
      if (option === "--login-id") {
        if (loginId !== undefined) throw new Error("Duplicate --login-id option");
        loginId = value;
      } else {
        if (name !== undefined) throw new Error("Duplicate --name option");
        name = value;
      }
      index += 1;
    } else if (option === "--portal") {
      if (portalSpecified) throw new Error("Duplicate --portal option");
      const value = args[index + 1];
      if (value !== "academy" && value !== "prime") {
        throw new Error("--portal must be academy or prime");
      }
      portalType = value;
      portalSpecified = true;
      index += 1;
    } else {
      throw new Error(`Unknown option: ${option}`);
    }
  }

  if (loginId === undefined || name === undefined) {
    throw new Error("Usage: create-admin.ts --login-id <id> --name <name> [--portal academy|prime] [--generate-password]");
  }
  return { ...cliSchema.parse({ loginId, name }), generate, portalType };
}

function promptHiddenPassword(): Promise<string> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error("A hidden password prompt requires an interactive terminal; use --generate-password");
  }

  process.stdout.write("Admin password (input hidden): ");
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
        if (character === "\u007f" || character === "\b") {
          password = password.slice(0, -1);
        } else {
          password += character;
        }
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
  const { loginId, name, generate, portalType } = parseArguments(process.argv.slice(2));
  const pepper = process.env.PEPPER;
  if (!pepper) {
    throw new Error("Set PEPPER to the same value as the production Worker secret");
  }

  const password = generate ? generateTemporaryPassword() : await promptHiddenPassword();
  if (password.length < 8 || password.length > 128) {
    throw new Error("Password must be between 8 and 128 characters");
  }

  const now = new Date().toISOString();
  const id = prefixedUlid("usr");
  const passwordHash = await hashPassword(password, pepper);
  const sql = `INSERT INTO users (
  id, role, login_id, name, password_hash, must_change_password, status,
  student_id, trainer_id, failed_attempts, locked_until, created_at, updated_at, portal_type
) VALUES (
  ${sqlString(id)}, 'admin', ${sqlString(loginId)}, ${sqlString(name)},
  ${sqlString(passwordHash)}, 1, 'active', NULL, NULL, 0, NULL,
  ${sqlString(now)}, ${sqlString(now)}, ${sqlString(portalType)}
);
`;

  const outputFile = portalType === "prime" ? "create-prime-user.sql" : "create-admin.sql";
  await writeFile(outputFile, sql, { encoding: "utf8", flag: "wx", mode: 0o600 });
  if (generate) {
    process.stdout.write(`Temporary ${portalType} portal password (shown once): ${password}\n`);
  }
  process.stdout.write(`Wrote ${outputFile}. Apply it only with the pinned Wrangler command.\n`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Admin bootstrap failed";
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
