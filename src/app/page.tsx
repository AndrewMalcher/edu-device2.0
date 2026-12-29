import { scoped } from "../infrastructure/scope";
import { currentUser } from "@/application/session";
import { authorizePage } from "@/application/access";
import { denied, withinLimit } from "@/application/secure";

import { redirect, notFound } from "next/navigation";
import { z } from "zod";
import { Shell, Onboarding, Profile } from "@/components/shell";
import { Operations } from "@/components/operations";
import { Users } from "@/components/users";
import { Institutions } from "@/components/institutions";
import { Audit } from "@/components/audit";

import {Inventory,inventoryPages} from "@/components/inventory";
const titles = { ...inventoryPages,
  inicio: "Visão global",
  perfil: "Meu perfil",
  instituicoes: "Instituições",
  administradores: "Administradores",
  pessoas: "Usuários",
  auditoria: "Auditoria",
  globais: "Configurações globais",
  reservas: "Reservas",

  avisos: "Notificações",
};
const params = z.object({
  org: z.string().min(1).max(80).optional(),
  page: z
    .enum(
      Object.keys(titles) as [keyof typeof titles, ...(keyof typeof titles)[]],
    )
    .default("inicio"),
  days: z.enum(["7", "14", "30"]).default("7"),
  p: z.coerce.number().int().min(1).max(100000).default(1),
});
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  const user = await currentUser();
  if (!user) {
    if (await withinLimit("anonymous", "private", 20))
      await denied(null, "Acesso sem sessão", "Área privada");
    redirect("/login");
  }
  if (!user.contexts.length) {
    await denied(user.userId, "Acesso sem vínculo ativo", "Área privada");
    redirect("/acesso");
  }
  const query = await searchParams;
  if(Object.values(query).some(v=>typeof v!=="string"))notFound();const parsed = params.safeParse(query);
  if (!parsed.success) notFound();
  const { org, page, days, p } = parsed.data;
  const ctx = authorizePage(user.contexts, org, page);
  if (!ctx) {
    const actor = user.contexts.find((x) => x.org === org) ?? user.contexts[0];
    await denied(user.userId, "Acesso não autorizado", titles[page], actor);
    notFound();
  }
  const options = user.contexts.map((c) => ({
    id: c.org,
    name: c.organizationName,
  }));
  if (!ctx.acceptedAt) return <Onboarding ctx={ctx} options={options} />;
  const memberId = ctx.memberId;
  const unreadCount = memberId
    ? await scoped(ctx.org, (db) =>
        db.notification.count({
          where: {
            organizationId: ctx.org,
            recipientId: memberId,
            readAt: null,
          },
        }),
      )
    : 0;
  const operations =
    ctx.memberId &&
    ["inicio","reservas","avisos"].includes(page);
  return (
    <Shell
      ctx={ctx}
      options={options}
      page={page}
      unread={ctx.notifications && unreadCount > 0}
    >
      {Object.hasOwn(inventoryPages,page)?<Inventory ctx={ctx} page={page} query={query}/>:operations ? (
        <Operations
          ctx={ctx}
          page={page}
          p={p}
          days={Number(days)}
          unreadCount={unreadCount}
        />
      ) : (
        <>
          <div className="heading">
            <div>
              <h1>{titles[page]}</h1>
              <p>
                {ctx.org === "global"
                  ? "Administração da plataforma"
                  : ctx.organizationName}
              </p>
            </div>
          </div>
          {page === "perfil" ? (
            <Profile ctx={ctx} />
          ) : page === "auditoria" ? (
            <Audit ctx={ctx} p={p} />
          ) : page === "pessoas" || page === "administradores" ? (
            <Users
              ctx={ctx}
              adminsOnly={page === "administradores"}
              query={query}
            />
          ) : (
            <Institutions ctx={ctx} page={page} query={query} />
          )}
        </>
      )}
    </Shell>
  );
}
