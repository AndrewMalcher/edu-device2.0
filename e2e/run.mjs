import "dotenv/config";
import { createRuntime } from "../prisma/runtime.mjs";
import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
const local = new URL(process.env.DIRECT_URL);
if (local.hostname !== "127.0.0.1" || local.protocol !== "postgresql:")
  throw Error("E2E requer PostgreSQL local");
local.pathname = "/postgres";
local.search = "";
const admin = new PrismaClient({ datasourceUrl: local.href });
const name = "edudevice_e2e_" + randomBytes(8).toString("hex");
local.pathname = "/" + name;
const env = {
  ...process.env,
  DATABASE_URL: local.href,
  DIRECT_URL: local.href,
  AUTH_SECRET: randomBytes(48).toString("hex"),
  AUTH_URL: "http://127.0.0.1:3176",
  AUTH_GOOGLE_ID: "",
  AUTH_GOOGLE_SECRET: "",
  RESEND_API_KEY: "",
  MAIL_FROM: "",
  ALLOW_LOCAL_SEED: "1",
};
function run(...args) {
  const result = spawnSync(process.execPath, args, { env, stdio: "inherit" });
  if (result.status !== 0) throw Error("Falha na execução de " + args[0]);
}
// Only the database just created under our random, internal identifier is discarded.
await admin.$executeRawUnsafe('CREATE DATABASE "' + name + '"');
let created = false;
try {
  run("node_modules/prisma/build/index.js", "migrate", "deploy");
  run("node_modules/tsx/dist/cli.mjs", "prisma/seed.ts");
  env.TEST_RUNTIME_URL = await createRuntime(local, name);
  created = true;
  run("node_modules/@playwright/test/cli.js", "test", ...process.argv.slice(2));
} finally {
  await admin.$executeRawUnsafe('DROP DATABASE "' + name + '" WITH (FORCE)');
  if (created) await admin.$executeRawUnsafe('DROP ROLE "' + name + '"');
  await admin.$disconnect();
}
