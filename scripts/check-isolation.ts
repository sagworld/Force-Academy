import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function stripJsoncComments(source: string): string {
  let result = "";
  let inString = false;
  let escaped = false;

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    const next = source[index + 1];

    if (inString) {
      result += character;
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === '"') inString = false;
      continue;
    }

    if (character === '"') {
      inString = true;
      result += character;
    } else if (character === "/" && next === "/") {
      while (index < source.length && source[index] !== "\n") index += 1;
      result += "\n";
    } else if (character === "/" && next === "*") {
      index += 2;
      while (index < source.length && !(source[index] === "*" && source[index + 1] === "/")) {
        index += 1;
      }
      index += 1;
    } else {
      result += character;
    }
  }

  return result.replace(/,\s*([}\]])/g, "$1");
}

function fail(message: string): void {
  errors.push(message);
}

function visit(value: unknown, callback: (key: string, value: unknown) => void): void {
  if (!value || typeof value !== "object") return;
  for (const [key, child] of Object.entries(value)) {
    callback(key, child);
    visit(child, callback);
  }
}

const errors: string[] = [];
const configPath = resolve("apps/api/wrangler.jsonc");
const config = JSON.parse(stripJsoncComments(readFileSync(configPath, "utf8")));
const allowedBindings = new Set(["DB", "FILES", "ASSETS"]);
const forbiddenBindings = new Set([
  "kv_namespaces",
  "queues",
  "services",
  "durable_objects",
  "ratelimits",
  "analytics_engine_datasets",
  "dispatch_namespaces",
  "vectorize",
  "hyperdrive",
  "workflows",
  "browser",
  "ai",
  "pipelines",
  "secrets_store_secrets",
  "send_email",
  "mtls_certificates",
  "logfwdr",
  "images",
  "unsafe",
]);
const allowedBindingPaths = new Set([
  "env.staging.d1_databases.0.binding",
  "env.staging.r2_buckets.0.binding",
  "env.staging.assets.binding",
  "env.production.d1_databases.0.binding",
  "env.production.r2_buckets.0.binding",
  "env.production.assets.binding",
]);

function visitWithPath(
  value: unknown,
  callback: (key: string, value: unknown, path: string) => void,
  path = "",
): void {
  if (!value || typeof value !== "object") return;
  for (const [key, child] of Object.entries(value)) {
    const childPath = path ? `${path}.${key}` : key;
    callback(key, child, childPath);
    visitWithPath(child, callback, childPath);
  }
}

visitWithPath(config, (key, value, path) => {
  if (forbiddenBindings.has(key.toLowerCase())) {
    fail(`Forbidden binding configuration exists: ${key}`);
  }
  if (key === "binding" && (typeof value !== "string" || !allowedBindings.has(value))) {
    fail(`Unexpected binding name: ${String(value)}`);
  }
  if (key === "binding" && !allowedBindingPaths.has(path)) {
    fail(`Bindings may only be configured for DB, FILES, or ASSETS: ${path}`);
  }
  if (key === "name" && (typeof value !== "string" || !value.startsWith("veer-academy-"))) {
    fail(`Worker name must start with veer-academy-: ${String(value)}`);
  }
  if ((key === "database_name" || key === "bucket_name") &&
      (typeof value !== "string" || !value.startsWith("veer-academy-"))) {
    fail(`${key} must start with veer-academy-: ${String(value)}`);
  }
  if (key === "routes" || key === "route") {
    const routes = Array.isArray(value) ? value : [value];
    for (const route of routes) {
      const pattern = typeof route === "string" ? route : route?.pattern;
      if (typeof pattern !== "string" || pattern.includes("*")) {
        fail(`Routes must be exact and contain no wildcard: ${String(pattern)}`);
      }
    }
  }
  if (key === "triggers") {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      fail("Cron triggers must be configured as an object");
    } else {
      const triggerConfig = value as Record<string, unknown>;
      if (Object.keys(triggerConfig).some((trigger) => trigger !== "crons")) {
        fail("Only cron triggers are allowed");
      }
      if (
        triggerConfig.crons !== undefined &&
        (!Array.isArray(triggerConfig.crons) ||
          triggerConfig.crons.some((cron) => typeof cron !== "string"))
      ) {
        fail("Cron triggers must be an array of cron expressions");
      }
    }
  }
});

const environments = config.env ?? {};
const expected = {
  staging: {
    worker: "veer-academy-stg",
    database: "veer-academy-db-stg",
    bucket: "veer-academy-files-stg",
    hostname: "shauryaacademy-stg.primesolutions.app",
  },
  production: {
    worker: "veer-academy-prod",
    database: "veer-academy-db-prod",
    bucket: "veer-academy-files-prod",
    hostname: "shauryaacademy.primesolutions.app",
  },
};

const databaseIds: string[] = [];
const bucketNames: string[] = [];

for (const [environment, required] of Object.entries(expected)) {
  const settings = environments[environment];
  if (!settings) {
    fail(`Missing ${environment} environment configuration`);
    continue;
  }

  if (settings.name !== required.worker) {
    fail(`${environment} Worker must be named ${required.worker}`);
  }
  const databases = settings.d1_databases ?? [];
  const buckets = settings.r2_buckets ?? [];
  const routes = settings.routes ?? [];
  const bindings = [];
  visit(settings, (key, value) => {
    if (key === "binding") bindings.push(value);
  });

  if (databases.length !== 1 || databases[0].binding !== "DB" ||
      databases[0].database_name !== required.database) {
    fail(`${environment} must bind only ${required.database} as DB`);
  }
  const databaseId = databases[0]?.database_id;
  if (typeof databaseId !== "string" || databaseId.length === 0) {
    fail(`${environment} D1 database_id must be set or use REPLACE_AFTER_CREATE`);
  } else {
    databaseIds.push(databaseId);
  }
  if (buckets.length !== 1 || buckets[0].binding !== "FILES" ||
      buckets[0].bucket_name !== required.bucket) {
    fail(`${environment} must bind only ${required.bucket} as FILES`);
  }
  if (buckets[0]?.bucket_name) bucketNames.push(buckets[0].bucket_name);
  if (bindings.length !== 3 ||
      !["DB", "FILES", "ASSETS"].every((binding) => bindings.filter((item) => item === binding).length === 1)) {
    fail(`${environment} must have exactly the DB, FILES, and ASSETS bindings`);
  }
  if (routes.length !== 1 || routes[0].custom_domain !== true ||
      routes[0].pattern !== required.hostname) {
    fail(`${environment} must have exactly its configured custom domain ${required.hostname}`);
  }
}

if (databaseIds.length === 2 &&
    databaseIds.every((id) => id !== "REPLACE_AFTER_CREATE") &&
    databaseIds[0] === databaseIds[1]) {
  fail("Production and staging must use different D1 database IDs");
}
if (bucketNames.length === 2 && bucketNames[0] === bucketNames[1]) {
  fail("Production and staging must use different R2 buckets");
}

if (errors.length > 0) {
  console.error("Isolation check failed:");
  for (const error of errors) console.error(`- ${error}`);
  process.exitCode = 1;
} else {
  console.log("Isolation check passed.");
}
