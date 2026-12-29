import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";
// Local provisioning and disposable E2E databases only. Never print the URL.
export async function createRuntime(url, role) {
  if (
    url.hostname !== "127.0.0.1" ||
    !/^edudevice_(?:app|e2e_[0-9a-f]{16})$/.test(role)
  )
    throw Error("Ambiente inválido");
  const client = new PrismaClient({ datasourceUrl: url.href });
  const password = randomBytes(32).toString("hex");
  const sql = readFileSync("prisma/permissions.sql", "utf8")
    .replace(/^--.*$/gm, "")
    .replaceAll("edudevice_app", role);
  try {
    await client.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        'CREATE ROLE "' +
          role +
          "\" LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD '" +
          password +
          "'",
      );
      for (const stmt of sql.split(";"))
        if (stmt.trim()) await tx.$executeRawUnsafe(stmt);
    });
  } finally {
    await client.$disconnect();
  }
  const runtime = new URL(url.href);
  runtime.username = role;
  runtime.password = password;
  return runtime.href;
}
