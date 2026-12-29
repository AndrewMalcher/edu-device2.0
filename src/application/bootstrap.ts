import type { Prisma } from "@prisma/client";
import { z } from "zod";

export class BootstrapError extends Error {}

const input = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  name: z
    .string()
    .trim()
    .min(2)
    .max(150)
    .regex(/^[^\p{Cc}]+$/u),
});

export function bootstrapInput(env: Record<string, string | undefined>) {
  const parsed = input.safeParse({
    email: env.BOOTSTRAP_ADMIN_EMAIL,
    name: env.BOOTSTRAP_ADMIN_NAME,
  });
  if (!parsed.success)
    throw new BootstrapError(
      "Defina BOOTSTRAP_ADMIN_EMAIL e BOOTSTRAP_ADMIN_NAME com os dados da conta Google responsável.",
    );
  return parsed.data;
}

// CLI only. The caller owns the transaction and must use READ COMMITTED.
// Lock the single global role so a second CLI waits and observes the first commit.
export async function provisionFirstAdmin(
  tx: Prisma.TransactionClient,
  account: z.infer<typeof input>,
) {
  const { email, name } = input.parse(account);
  const roles = await tx.$queryRaw<
    { key: string }[]
  >`SELECT "key"::text FROM "RoleDefinition" WHERE "key" = 'SUPER_ADMIN' FOR UPDATE`;
  if (!roles.length)
    throw new BootstrapError("Aplique as migrações antes do cadastro inicial.");
  const existing = await tx.user.findFirst({
    where: { superAdmin: true },
    select: { id: true },
  });
  if (existing)
    throw new BootstrapError(
      "Já existe um superadministrador. O cadastro inicial foi encerrado.",
    );
  if (
    await tx.user.findFirst({
      where: { email: { equals: email, mode: "insensitive" } },
      select: { id: true },
    })
  )
    throw new BootstrapError(
      "O e-mail já está cadastrado. Nenhum perfil foi alterado.",
    );
  const user = await tx.user.create({
    data: { name, email, superAdmin: true },
    select: { id: true },
  });
  // No session or authenticated actor exists yet. Record the originating system action.
  await tx.auditLog.create({
    data: {
      action: "Cadastro inicial via CLI",
      target: "User",
      targetId: user.id,
      after: { role: "SUPER_ADMIN" },
    },
  });
  return user.id;
}
