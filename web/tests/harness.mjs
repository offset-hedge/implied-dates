// Runs the Supabase migration in PGlite (Postgres in WebAssembly) with a small
// Supabase stand-in, so the exchange can be tested with no server.
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";

const ROOT = path.resolve(import.meta.dirname, "..", "..");
export const SQL_FILES = [
  path.join(ROOT, "supabase", "tests", "shim.sql"),
  ...fs.readdirSync(path.join(ROOT, "supabase", "migrations")).sort().map((f) => path.join(ROOT, "supabase", "migrations", f)),
];

export async function freshDb() {
  const db = new PGlite();
  for (const f of SQL_FILES) await db.exec(fs.readFileSync(f, "utf8"));
  return db;
}

async function run(db, role, uid, sql, params = []) {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [uid ?? ""]);
    await tx.exec(`set local role ${role}`);
    return (await tx.query(sql, params)).rows;
  });
}

export const asUser = (db, uid, sql, params) => run(db, "authenticated", uid, sql, params);
export const asAnon = (db, sql, params) => run(db, "anon", null, sql, params);
export const asService = (db, sql, params) => run(db, "service_role", null, sql, params);

export async function signUp(db, email) {
  return (await db.query("insert into auth.users (email) values ($1) returning id", [email])).rows[0].id;
}

export const DAY = 86_400_000;
export const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
