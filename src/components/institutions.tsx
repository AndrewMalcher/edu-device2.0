import { scoped } from "../infrastructure/scope";
import {
  Building2,
  GraduationCap,
  Plus,
  ShieldCheck,
  UsersRound,
} from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import type { Context } from "../application/access";
import {
  canAccessPlatform,
  getInstitution,
  platformDefaults,
  saveDefaults,
  saveInstitution,
  setInstitutionStatus,
  type Institution,
} from "../application/institutions";
import { mutate } from "../application/secure";
import { db } from "../infrastructure/db";
import { ActionForm } from "./action-form";

const base = "/?org=global&page=instituicoes";
const createLink = base + "&create=1";

function TimezoneField({
  value,
  name = "timezone",
}: {
  value: string;
  name?: string;
}) {
  return (
    <label>
      Fuso horário
      <input
        className="field"
        required
        name={name}
        maxLength={80}
        list="iana"
        defaultValue={value}
      />
      <datalist id="iana">
        {["UTC", ...Intl.supportedValuesOf("timeZone")].map((zone) => (
          <option key={zone} value={zone} />
        ))}
      </datalist>
      <small>Use o identificador IANA, como America/Manaus.</small>
    </label>
  );
}

async function GlobalSettings() {
  const data = await platformDefaults(db);
  async function save(form: FormData) {
    "use server";
    return mutate("global", "global.settings", (tx, ctx) =>
      saveDefaults(tx, ctx, form),
    );
  }
  return (
    <section className="card max-w-3xl">
      <h2>Padrões para novas instituições</h2>
      <p>As instituições existentes mantêm suas configurações atuais.</p>
      <ActionForm action={save} submit="Salvar padrões" className="mt-6">
        <div className="grid gap-5 mb-6 md:grid-cols-2">
          <TimezoneField value={data.defaultTimezone} name="defaultTimezone" />
          <label>
            Antecedência máxima (dias)
            <input
              className="field"
              name="defaultAdvanceDays"
              type="number"
              min={0}
              max={3650}
              required
              defaultValue={data.defaultAdvanceDays}
            />
          </label>
          <label>
            Prazo para cancelamento (minutos)
            <input
              className="field"
              name="defaultCancelMinutes"
              type="number"
              min={0}
              max={525600}
              required
              defaultValue={data.defaultCancelMinutes}
            />
          </label>
          <label>
            Limite de reservas simultâneas
            <input
              className="field"
              name="defaultSimultaneousLimit"
              type="number"
              min={1}
              max={10000}
              required
              defaultValue={data.defaultSimultaneousLimit}
            />
          </label>
        </div>
      </ActionForm>
    </section>
  );
}

async function InstitutionEditor({
  institution,
}: {
  institution: Institution | null;
}) {
  const settings = await platformDefaults(db);
  const id = institution?.id;
  async function save(form: FormData) {
    "use server";
    const result = await mutate("global", "institutions.manage", (tx, ctx) =>
      saveInstitution(tx, ctx, form, id),
    );
    if (result.ok && !id) redirect(base);
    return result;
  }
  return (
    <section className="card max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2>{institution ? "Editar instituição" : "Nova instituição"}</h2>
        <Link href={base}>Voltar à lista</Link>
      </div>
      {institution && (
        <small className="mt-2 wrap-anywhere">
          ID {institution.id} · Cadastro em{" "}
          {institution.createdAt.toLocaleDateString("pt-BR", {
            timeZone: "UTC",
          })}{" "}
          · Atualização em{" "}
          {institution.updatedAt.toLocaleString("pt-BR", { timeZone: "UTC" })}{" "}
          UTC
        </small>
      )}
      <ActionForm
        key={institution?.updatedAt.toISOString()}
        action={save}
        submit={institution ? "Salvar alterações" : "Cadastrar instituição"}
        className="mt-6"
      >
        {institution && (
          <input
            type="hidden"
            name="version"
            value={institution.updatedAt.toISOString()}
          />
        )}
        <div className="grid gap-4 mb-6 sm:grid-cols-2">
          <label>
            Nome institucional
            <input
              className="field"
              name="name"
              required
              minLength={2}
              maxLength={150}
              defaultValue={institution?.name}
            />
          </label>
          <label>
            Nome abreviado
            <input
              className="field"
              name="shortName"
              required
              maxLength={40}
              defaultValue={institution?.shortName ?? ""}
            />
          </label>
          <label>
            CNPJ
            <input
              className="field"
              name="cnpj"
              required
              maxLength={18}
              defaultValue={institution?.cnpj ?? ""}
            />
          </label>
          <label>
            Telefone com DDD
            <input
              className="field"
              name="phone"
              required
              maxLength={25}
              type="tel"
              defaultValue={institution?.phone ?? ""}
            />
          </label>
          <label>
            E-mail de contato
            <input
              className="field"
              name="contactEmail"
              required
              maxLength={254}
              type="email"
              defaultValue={institution?.contactEmail ?? ""}
            />
          </label>
          <label>
            Endereço
            <input
              className="field"
              name="address"
              required
              minLength={3}
              maxLength={300}
              defaultValue={institution?.address ?? ""}
            />
          </label>
          <label>
            URL pública do logotipo (opcional)
            <input
              className="field"
              name="logoUrl"
              type="url"
              placeholder="https://"
              maxLength={1024}
              defaultValue={institution?.logoUrl ?? ""}
            />
          </label>
          <label>
            Cor da instituição
            <input
              className="field min-h-10 cursor-pointer"
              name="color"
              type="color"
              required
              defaultValue={institution?.color ?? "#2865f6"}
            />
          </label>
          <TimezoneField
            value={
              institution?.organizationsettings?.timezone ??
              settings.defaultTimezone
            }
          />
          <label>
            Domínios autorizados (opcional)
            <input
              className="field"
              name="domains"
              placeholder="escola.edu.br, rede.edu.br"
              maxLength={4096}
              defaultValue={institution?.domains
                .map((d) => d.domain)
                .join(", ")}
            />
            <small>
              Separe por vírgulas. Deixe em branco para aceitar usuários
              cadastrados de qualquer domínio.
            </small>
          </label>
        </div>
        <fieldset className="border border-line rounded-xl p-4 mb-6 space-y-2">
          <legend className="px-1 font-semibold">Vínculo automático</legend>
          <label className="flex gap-2 items-start">
            <input
              className="mt-1"
              name="autoJoin"
              type="checkbox"
              defaultChecked={institution?.organizationsettings?.autoJoin}
            />
            Cadastrar como professor quem entrar com um domínio institucional
            autorizado.
          </label>
          <label className="flex gap-2 items-start">
            <input className="mt-1" name="verified" type="checkbox" />
            Verifiquei que todos os domínios pertencem à instituição.
          </label>
          <small>
            Ao habilitar o vínculo automático, confirme a titularidade a cada
            alteração e use somente domínios institucionais do Google Workspace.
          </small>
        </fieldset>
        {!institution && (
          <fieldset className="border border-line rounded-xl p-4 mb-6">
            <legend className="px-1 font-semibold">
              Administrador inicial
            </legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <label>
                Nome completo
                <input
                  className="field"
                  required
                  name="adminName"
                  minLength={2}
                  maxLength={150}
                />
              </label>
              <label>
                E-mail do administrador
                <input
                  className="field"
                  required
                  name="adminEmail"
                  type="email"
                  maxLength={254}
                />
              </label>
            </div>
            <small className="mt-2">
              Informe outra pessoa responsável pela instituição. O acesso fica
              ativo para login com Google. Avise o responsável sobre a
              liberação.
            </small>
          </fieldset>
        )}
      </ActionForm>
    </section>
  );
}

async function Indicators() {
  const [all, active, users, admins] = await scoped("global", (db) =>
    Promise.all([
      db.organization.count(),
      db.organization.count({ where: { active: true } }),
      db.user.count(),
      db.organizationMembership.count({
        where: {
          role: "ADMIN",
          status: "ACTIVE",
          user: { active: true },
          organization: { active: true },
        },
      }),
    ]),
  );
  return (
    <div className="stats">
      {(
        [
          ["Instituições", all, Building2, "blue", "Cadastros na plataforma"],
          [
            "Instituições ativas",
            active,
            GraduationCap,
            "green",
            all - active + " inativas",
          ],
          ["Usuários", users, UsersRound, "purple", "Contas únicas"],
          [
            "Administradores",
            admins,
            ShieldCheck,
            "orange",
            "Vínculos ativos em instituições ativas",
          ],
        ] as const
      ).map(([label, value, Icon, color, caption]) => (
        <article className="card" key={label}>
          <div className={"icon " + color}>
            <Icon size={21} />
          </div>
          {label}
          <strong>{value}</strong>
          <small>{caption}</small>
        </article>
      ))}
    </div>
  );
}

function StatusAction({
  id,
  active,
  name,
}: {
  id: string;
  active: boolean;
  name: string;
}) {
  async function toggle() {
    "use server";
    return mutate("global", "institutions.manage", (tx, ctx) =>
      setInstitutionStatus(tx, ctx, id, !active),
    );
  }
  const label = active ? "Desativar" : "Ativar";
  return (
    <ActionForm
      submit={label}
      action={toggle}
      confirm={
        label +
        " " +
        name +
        "?" +
        (active
          ? " Todos os vínculos perderão o acesso a esta instituição."
          : "")
      }
    >
      {null}
    </ActionForm>
  );
}

async function InstitutionList({ home, p }: { home: boolean; p: number }) {
  const size = home ? 5 : 20;
  const rows = await scoped("global", (db) =>
    db.organization.findMany({
      select: {
        id: true,
        name: true,
        shortName: true,
        cnpj: true,
        active: true,
        color: true,
        organizationsettings: { select: { timezone: true } },
        _count: { select: { organizationmembership: true } },
      },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      skip: (p - 1) * size,
      take: size + 1,
    }),
  );
  return (
    <section className="card table-card">
      <div className="table-title">
        <h2>{home ? "Cadastros recentes" : "Instituições cadastradas"}</h2>
        {home ? (
          <Link href={base}>Ver instituições</Link>
        ) : (
          <Link href={createLink}>
            <Plus size={16} />
            Nova instituição
          </Link>
        )}
      </div>
      {rows.length ? (
        <div className="overflow-auto">
          <table>
            <thead>
              <tr>
                <th>Instituição</th>
                <th>Fuso horário</th>
                <th>Status</th>
                <th>Vínculos</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, size).map((o) => (
                <tr key={o.id}>
                  <td>
                    <div className="flex gap-2 items-center">
                      <span
                        className="size-3 rounded-full"
                        style={{ backgroundColor: o.color ?? "var(--blue)" }}
                      />
                      <strong>{o.name}</strong>
                    </div>
                    <small>
                      {[o.shortName, o.cnpj].filter(Boolean).join(" · ")}
                    </small>
                  </td>
                  <td>
                    {o.organizationsettings?.timezone ?? "Sem configuração"}
                  </td>
                  <td>
                    <span
                      className={
                        "badge " + (o.active ? "AVAILABLE" : "BLOCKED")
                      }
                    >
                      {o.active ? "Ativa" : "Inativa"}
                    </span>
                  </td>
                  <td>
                    <Link
                      href={
                        "/?org=global&page=pessoas&tenant=" +
                        encodeURIComponent(o.id)
                      }
                    >
                      Usuários ({o._count.organizationmembership})
                    </Link>
                    <br />
                    <Link
                      href={
                        "/?org=global&page=administradores&tenant=" +
                        encodeURIComponent(o.id)
                      }
                    >
                      Administradores
                    </Link>
                  </td>
                  <td>
                    <div className="flex items-center gap-4">
                      <Link href={base + "&edit=" + encodeURIComponent(o.id)}>
                        Editar
                      </Link>
                      {!home && (
                        <StatusAction
                          id={o.id}
                          name={o.name}
                          active={o.active}
                        />
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="p-8 text-center">Nenhuma instituição nesta página.</p>
      )}
      {!home && (p > 1 || rows.length > size) && (
        <div className="table-title">
          {p > 1 && <Link href={base + "&p=" + (p - 1)}>Anterior</Link>}Página{" "}
          {p}
          {rows.length > size && (
            <Link href={base + "&p=" + (p + 1)}>Próxima</Link>
          )}
        </div>
      )}
    </section>
  );
}

export async function Institutions({
  ctx,
  page,
  query,
}: {
  ctx: Context;
  page: string;
  query: Record<string, string>;
}) {
  if (!canAccessPlatform(ctx, page)) notFound();
  if (page === "globais") return <GlobalSettings />;
  if (page === "inicio")
    return (
      <>
        <Indicators />
        {canAccessPlatform(ctx, "instituicoes") && (
          <InstitutionList home p={1} />
        )}
      </>
    );
  if (page !== "instituicoes") notFound();
  if (query.create === "1") return <InstitutionEditor institution={null} />;
  if (query.edit) {
    const id = z.string().min(1).max(100).safeParse(query.edit);
    if (!id.success) notFound();
    const institution = await scoped("global", (tx) =>
      getInstitution(tx, id.data),
    );
    if (!institution) notFound();
    return <InstitutionEditor institution={institution} />;
  }
  const p = z.coerce.number().int().min(1).max(100000).catch(1).parse(query.p);
  return <InstitutionList home={false} p={p} />;
}
