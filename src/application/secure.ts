import { setScope, scoped } from "../infrastructure/scope";
import { Prisma } from "@prisma/client";
import { createHash } from "node:crypto";
import { db } from "../infrastructure/db";
import { contextsFor, activeSession, type Context } from "./access";
export class InputError extends Error {}
export type ActionResult = { ok: boolean; message: string };
export type Tx = Prisma.TransactionClient;
type Changes = {
  organizationId: string | null;
  action: string;
  target: string;
  targetId: string;
  before?: Prisma.InputJsonObject;
  after?: Prisma.InputJsonObject;
};
export async function audit(tx: Tx, ctx: Context, changes: Changes) {
  if (ctx.org !== "global" && ctx.org !== changes.organizationId)
    throw new InputError("Instituição inválida.");
  await tx.auditLog.create({
    data: { ...changes, actorId: ctx.memberId, actorUserId: ctx.userId },
  });
}
export async function denied(
  userId: string | null,
  action: string,
  target: string,
  ctx?: Context,
) {
  await scoped(ctx?.org ?? "global", (tx) =>
    tx.auditLog.create({
      data: {
        action,
        target,
        result: "DENIED",
        actorUserId: userId,
        organizationId: ctx?.memberId ? ctx.org : null,
        actorId: ctx?.memberId,
      },
    }),
  );
}
export async function withinLimit(scope: string, subject: string, max: number) {
  const key =
    createHash("sha256")
      .update(scope + ":" + subject)
      .digest("hex") +
    "-" +
    Math.floor(Date.now() / 60000);
  const row = await db.rateLimit.upsert({
    where: { key },
    create: { key, count: 1, expires: new Date(Date.now() + 120000) },
    update: { count: { increment: 1 } },
  });
  if (row.count === 1)
    await db.rateLimit.deleteMany({ where: { expires: { lt: new Date() } } });
  return row.count <= max;
}
type Operation = (tx: Tx, ctx: Context) => Promise<string | void>;
class Denied extends Error {}
export async function execute(
  sessionId: string,
  org: string,
  permission: string,
  work: Operation,
): Promise<ActionResult> {
  const session = await scoped("global", (tx) => activeSession(tx, sessionId));
  if (!session)
    return { ok: false, message: "Sessão expirada. Entre novamente." };
  let actor: Context | undefined;
  try {
    if (!(await withinLimit("write", session.userId, 30))) throw new Denied();
    const message = await db.$transaction(
      async (tx) => {
        await setScope(tx, "global");
        const live = await activeSession(tx, sessionId);
        if (!live) throw new Denied();
        const ctx = (await contextsFor(tx, live.userId)).find(
          (x) => x.org === org,
        );
        actor = ctx;
        if (
          !ctx ||
          !ctx.permissions.includes(permission) ||
          (!ctx.acceptedAt && permission !== "terms.accept")
        )
          throw new Denied();
        await setScope(tx, ctx.org);
        await tx.$queryRaw`SELECT set_config('edudevice.actor',${ctx.userId},true)`;
        return work(tx, ctx);
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        timeout: 30000,
      },
    );
    return { ok: true, message: message || "Alterações salvas." };
  } catch (error) {
    await denied(session.userId, "Operação recusada", permission, actor);
    if (error instanceof InputError)
      return { ok: false, message: error.message };
    if (error instanceof Denied)
      return {
        ok: false,
        message: "Acesso não autorizado ou limite de operações atingido.",
      };
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002")
        return {
          ok: false,
          message: "Já existe um cadastro com esse identificador.",
        };
      if (error.code === "P2034")
        return {
          ok: false,
          message: "Os dados mudaram. Atualize a página e tente novamente.",
        };
    }
    return {
      ok: false,
      message:
        "Não foi possível concluir a operação. Confira os dados e tente novamente.",
    };
  }
}
export async function mutate(
  org: string,
  permission: string,
  work: Operation,
): Promise<ActionResult> {
  const { sessionId } = await import("./session");
  const id = await sessionId();
  if (!id) {
    await denied(null, "Sessão inválida", permission);
    return { ok: false, message: "Entre novamente." };
  }
  const result = await execute(id, org, permission, work);
  if (result.ok) {
    const { revalidatePath } = await import("next/cache");
    revalidatePath("/");
  }
  return result;
}

