import { scoped } from "../infrastructure/scope";

import { mutate, InputError } from "./secure";
import { manageMembership } from "./users";

function mailConfig() {
  const key = process.env.RESEND_API_KEY?.trim();
  const from = process.env.MAIL_FROM?.trim();
  const base = process.env.AUTH_URL;
  if (!key || !from || !base || !URL.canParse(base)) return null;
  const login = new URL("/login", base);
  if (login.protocol !== "https:" || login.username || login.password)
    return null;
  return { key, from, url: login.href };
}

export const invitesEnabled = () => !!mailConfig();

type Job = NonNullable<Awaited<ReturnType<typeof manageMembership>>["mail"]>;

// Only public sign-in instructions are sent. The Google identity is checked at login.
// The email leaves after commit, so serializable transaction retries never deliver duplicates.
async function deliver(
  job: Job,
  config: NonNullable<ReturnType<typeof mailConfig>>,
) {
  const where = {
    organizationId: job.organizationId,
    id: job.invitationId,
    acceptedAt: null,
    membership: { status: "PENDING" as const },
  };
  try {
    if (
      !(await scoped(job.organizationId, (db) =>
        db.invitation.findFirst({ where, select: { id: true } }),
      ))
    )
      return false;
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + config.key,
        "Idempotency-Key":
          "invitation-" +
          job.invitationId +
          "-" +
          Math.floor(Date.now() / 60000),
      },
      body: JSON.stringify({
        from: config.from,
        to: [job.recipient],
        subject: "Seu convite para o EduDevice",
        text:
          "Você recebeu acesso ao EduDevice. Use sua conta Google com este endereço de e-mail para entrar em " +
          config.url +
          ". Se não reconhecer o convite, procure a administração da sua instituição.",
      }),
    });
    if (!response.ok) return false;
    await scoped(job.organizationId, (db) =>
      db.invitation.updateMany({ where, data: { sentAt: new Date() } }),
    );
    return true;
  } catch {
    return false;
  }
}

export async function saveUser(
  org: string,
  adminsOnly: boolean,
  form: FormData,
) {
  const config = mailConfig();
  const jobs: { mail?: Job } = {};
  const result = await mutate(
    org,
    adminsOnly ? "admins.manage" : "users.manage",
    async (tx, ctx) => {
      if (form.get("operation") === "resend" && !config)
        throw new InputError("O envio de e-mails não está configurado.");
      const change = await manageMembership(tx, ctx, Object.fromEntries(form));
      jobs.mail = change.mail;
      return change.message;
    },
  );
  if (!result.ok || !jobs.mail || !config) return result;
  if (await deliver(jobs.mail, config))
    return { ok: true, message: "Convite encaminhado ao serviço de e-mail." };
  return {
    ok: false,
    message:
      "Cadastro mantido. Não foi possível confirmar o envio do convite. Tente reenviar pela lista de usuários.",
  };
}
