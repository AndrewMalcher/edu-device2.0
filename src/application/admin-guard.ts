import type { Prisma } from "@prisma/client";
import { allowedDomain } from "../domain/access";
import { InputError } from "./secure";
// Run after each role, status or domain change, in the same serializable transaction.
export async function ensureAdmin(
  tx: Prisma.TransactionClient,
  organizationId: string,
) {
  const org = await tx.organization.findUniqueOrThrow({
    where: { id: organizationId },
    select: {
      domains: true,
      organizationmembership: {
        where: { role: "ADMIN", status: "ACTIVE", user: { active: true } },
        select: { user: { select: { email: true } } },
      },
    },
  });
  if (
    !org.organizationmembership.some((m) =>
      allowedDomain(m.user.email, org.domains),
    )
  )
    throw new InputError(
      "Mantenha ao menos um administrador ativo com e-mail autorizado nesta instituição.",
    );
}
