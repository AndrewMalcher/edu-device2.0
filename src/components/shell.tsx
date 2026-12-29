import { LogOut, ShieldCheck } from "lucide-react";
import type { Context } from "@/application/access";
import { acceptTerms, logout, saveProfile } from "@/app/actions";
import { roles } from "@/domain/access";
import { Brand } from "./brand";
import { Button } from "./ui/button";
import { ActionForm } from "./action-form";
import { ThemeButton } from "./identity-buttons";
import {
  Avatar,
  Institution,
  Shell as Navigation,
  type Options,
} from "./identity-nav";

export function Shell({
  ctx,
  options,
  unread,
  page,
  children,
}: {
  ctx: Context;
  options: Options;
  unread: boolean;
  page: string;
  children: React.ReactNode;
}) {
  const { org, role, name, image, logoUrl, color, permissions, theme } = ctx;
  return (
    <Navigation
      ctx={{ org, role, name, image, logoUrl, color, permissions, theme }}
      page={page}
      options={options}
      unread={unread}
    >
      {children}
    </Navigation>
  );
}

const introductions: Record<Context["role"], string> = {
  ADMIN:
    "Acompanhe as reservas e o inventário da instituição, gerencie usuários e consulte a auditoria.",
  IT_OPERATOR:
    "Confira as reservas da instituição e consulte o estado dos equipamentos para planejar a operação diária.",
  TEACHER:
    "Consulte suas próximas reservas, veja seu histórico e acompanhe as notificações.",
  SUPER_ADMIN:
    "Gerencie instituições, administradores e usuários e consulte os indicadores e a auditoria da plataforma.",
};

function Terms() {
  return (
    <div className="identity-terms">
      <details>
        <summary>Termos de utilização</summary>
        <p>
          Use a sua conta pessoal apenas para as atividades autorizadas.
          Respeite as regras da instituição, preserve os dados das outras
          pessoas e comunique qualquer acesso indevido ao administrador.
        </p>
      </details>
      <details>
        <summary>Política de privacidade</summary>
        <p>
          O EduDevice usa seu nome, e-mail e foto da conta Google para
          identificar você. Registra vínculos, preferências, acessos e ações
          para controlar permissões, operar o serviço e auditar alterações.
          Administradores autorizados consultam esses dados conforme o perfil e
          a instituição. Para esclarecer dúvidas, consultar ou corrigir dados,
          procure o administrador da sua instituição.
        </p>
      </details>
    </div>
  );
}
export function Onboarding({
  ctx,
  options,
}: {
  ctx: Context;
  options: Options;
}) {
  return (
    <main className="login identity-screen">
      <div className="theme-switch">
        <ThemeButton />
      </div>
      <section className="card identity-welcome">
        <Brand />
        <h1>Boas-vindas, {ctx.name}!</h1>
        <Institution
          key={"selector-" + ctx.org}
          org={ctx.org}
          logoUrl={ctx.logoUrl}
          options={options}
        />
        <div className="flex gap-2 items-center justify-center mt-3 font-medium">
          <ShieldCheck size={17} aria-hidden />
          {roles[ctx.role]}
        </div>
        <p>{introductions[ctx.role]}</p>
        <Terms />
        <ActionForm
          key={ctx.org}
          action={acceptTerms.bind(null, ctx.org)}
          submit="Continuar"
        >
          <label className="identity-check">
            <input required type="checkbox" name="accepted" />
            Li e estou ciente dos termos de utilização e da política de
            privacidade.
          </label>
        </ActionForm>
        <form action={logout}>
          <Button variant="outline">Encerrar sessão</Button>
        </form>
      </section>
    </main>
  );
}

export function Profile({ ctx }: { ctx: Context }) {
  const fmt = new Intl.DateTimeFormat("pt-BR", {
    timeZone: ctx.timezone,
    dateStyle: "short",
    timeStyle: "short",
  });
  return (
    <div className="identity-profile">
      <section className="card">
        <div className="flex items-center gap-4">
          <Avatar name={ctx.name} image={ctx.image} />
          <div>
            <h2>{ctx.name}</h2>
            <p>{ctx.email}</p>
          </div>
        </div>
        <dl>
          <div>
            <dt>Instituição</dt>
            <dd>{ctx.organizationName}</dd>
          </div>
          <div>
            <dt>Perfil de acesso</dt>
            <dd>{roles[ctx.role]}</dd>
          </div>
          <div>
            <dt>Data de cadastro</dt>
            <dd>{fmt.format(ctx.createdAt)}</dd>
          </div>
          <div>
            <dt>Último acesso</dt>
            <dd>
              {ctx.lastLoginAt ? fmt.format(ctx.lastLoginAt) : "Sem registro"}
            </dd>
          </div>
        </dl>
        <Terms />
        {ctx.acceptedAt && (
          <small className="my-4">
            Ciência registrada em {fmt.format(ctx.acceptedAt)}
          </small>
        )}
        <form action={logout}>
          <Button variant="outline">
            <LogOut size={17} />
            Encerrar sessão
          </Button>
        </form>
      </section>
      <section className="card">
        <h2>Preferências</h2>
        <p>Suas escolhas valem para todas as instituições da conta.</p>
        <ActionForm
          key={[ctx.org, ctx.theme, ctx.notifications].join("-")}
          action={saveProfile.bind(null, ctx.org)}
          className="grid gap-5 mt-5"
          submit="Salvar preferências"
        >
          <label className="grid gap-2">
            Tema
            <select name="theme" defaultValue={ctx.theme} className="field">
              <option value="system">Usar tema do dispositivo</option>
              <option value="light">Claro</option>
              <option value="dark">Escuro</option>
            </select>
          </label>
          <label className="identity-check">
            <input
              type="checkbox"
              name="notifications"
              defaultChecked={ctx.notifications}
            />
            Mostrar indicador de notificações não lidas
          </label>
        </ActionForm>
      </section>
    </div>
  );
}
