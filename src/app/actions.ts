"use server";
import { z } from "zod";
import { redirect } from "next/navigation";
import { googleReady, signIn, signOut } from "@/auth";
import { audit, mutate, InputError } from "@/application/secure";
import { sessionId } from "@/application/session";
import { revokeSession } from "@/application/google";
export async function login(): Promise<void> {
  if (!googleReady) redirect("/login?error=Configuration");
  let destination: string;
  try {
    destination = await signIn("google", { redirectTo: "/", redirect: false });
  } catch {
    redirect("/login?error=OAuthSignIn");
  }
  redirect(destination);
}
export async function logout(): Promise<void> {
  const id = await sessionId();
  if (id) await revokeSession(id);
  if (!process.env.AUTH_SECRET) redirect("/login");
  await signOut({ redirectTo: "/login" });
}
export async function acceptTerms(org: string, form: FormData) {
  return mutate(org, "terms.accept", async (tx, ctx) => {
    if (form.get("accepted") !== "on")
      throw new InputError("Confirme a leitura dos termos para continuar.");
    const data = { acceptedAt: new Date() };
    if (ctx.memberId)
      await tx.organizationMembership.update({
        where: { id: ctx.memberId },
        data,
      });
    else await tx.user.update({ where: { id: ctx.userId }, data });
    await audit(tx, ctx, {
      organizationId: ctx.memberId ? org : null,
      action: "Ciência dos termos",
      target: "Usuário",
      targetId: ctx.userId,
      after: { version: "1" },
    });
    return "Boas-vindas ao EduDevice!";
  });
}
export async function saveProfile(org: string, form: FormData) {
  return mutate(org, "profile.manage", async (tx, ctx) => {
    const theme = z
      .enum(["light", "dark", "system"])
      .safeParse(form.get("theme"));
    if (!theme.success) throw new InputError("Tema inválido.");
    const data = {
      theme: theme.data,
      notifications: form.get("notifications") === "on",
    };
    await tx.user.update({ where: { id: ctx.userId }, data });
    await audit(tx, ctx, {
      organizationId: ctx.memberId ? org : null,
      action: "Preferências alteradas",
      target: "Usuário",
      targetId: ctx.userId,
      before: { theme: ctx.theme, notifications: ctx.notifications },
      after: data,
    });
  });
}
export async function markRead(org: string) {
  const result = await mutate(org, "notifications.read", async (tx, ctx) => {
    if (!ctx.memberId) throw new InputError("Vínculo inválido.");
    await tx.notification.updateMany({
      where: { organizationId: org, recipientId: ctx.memberId, readAt: null },
      data: { readAt: new Date() },
    });
    await audit(tx, ctx, {
      organizationId: org,
      action: "Leitura",
      target: "Notificações",
      targetId: ctx.memberId,
    });
  });
  if (!result.ok) throw Error("Não foi possível atualizar as notificações.");
}
