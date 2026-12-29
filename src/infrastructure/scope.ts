import type { Prisma } from "@prisma/client";
import { db } from "./db";
// Only use server-authorized scopes. Local settings never leak to the pool.
export async function setScope(tx: Prisma.TransactionClient, scope: string) {
  await tx.$queryRaw`SELECT set_config('edudevice.scope',${scope},true)`;
}
export function scoped<T>(
  scope: string,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  return db.$transaction(
    async (tx) => {
      await setScope(tx, scope);
      return work(tx);
    },
    { timeout: 10000 },
  );
}
