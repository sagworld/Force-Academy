import { drizzle } from "drizzle-orm/d1";
import * as schema from "./schema.js";

export function createDb(database: D1Database) {
  return drizzle(database, { schema });
}
