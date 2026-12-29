import { scoped } from "../infrastructure/scope";
import Link from "next/link";
import { Avatar } from "./identity-nav";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Search,
  UsersRound,
} from "lucide-react";
import { listUsers } from "@/application/users";
import { invitesEnabled, saveUser } from "@/application/users-action";
import { type Context } from "@/application/access";

import { roles, statuses } from "@/domain/access";
import {
  assignableRoles,
  memberStatuses,
  userFilters,
  type UserFilters,
} from "@/domain/users";
import { Button } from "./ui/button";
import { ActionForm } from "./action-form";
import { UsersDialog } from "./users-dialog";

const columns = [
  ["name", "Nome"],
  ["email", "E-mail"],
  ["organization", "Instituição"],
  ["role", "Perfil"],
  ["status", "Status"],
  ["lastLoginAt", "Último acesso"],
  ["createdAt", "Cadastro"],
] as const;
const badges = {
  ACTIVE: "AVAILABLE",
  INACTIVE: "",
  BLOCKED: "BLOCKED",
  PENDING: "PENDING",
};

function RoleOptions() {
  return (
    <>
      {assignableRoles.map((role) => (
        <option key={role} value={role}>
          {roles[role]}
        </option>
      ))}
    </>
  );
}

export async function Users({
  ctx,
  query,
  adminsOnly,
}: {
  ctx: Context;
  query: Record<string, string>;
  adminsOnly: boolean;
}) {
  const filters = userFilters.parse(query);
  const org = ctx.org;
  const global = org === "global";
  const page = adminsOnly ? "administradores" : "pessoas";
  const mail = invitesEnabled();
  const date = new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: ctx.timezone,
  });
  const data = await scoped(ctx.org, (tx) =>
    listUsers(tx, ctx, filters, adminsOnly),
  );
  const schools = global
    ? await scoped(ctx.org, (db) =>
        db.organization.findMany({
          select: { id: true, name: true },
          orderBy: [{ name: "asc" }, { id: "asc" }],
        }),
      )
    : [];
  const schoolOptions = schools.map((o) => (
    <option key={o.id} value={o.id}>
      {o.name}
    </option>
  ));
  const href = (values: Partial<UserFilters>) => {
    const params = new URLSearchParams({ org, page });
    for (const [key, value] of Object.entries({ ...filters, ...values }))
      if (value) params.set(key, String(value));
    return "/?" + params;
  };
  async function save(form: FormData) {
    "use server";
    return saveUser(org, adminsOnly, form);
  }
  const canAdd = !global || schools.length > 0;
  return (
    <section className="card table-card">
      <div className="table-title">
        <div>
          <h2>
            {adminsOnly
              ? "Administradores institucionais"
              : "Acessos institucionais"}
          </h2>
          <p className="text-sm">
            {data.total === 1
              ? "1 vínculo encontrado"
              : data.total + " vínculos encontrados"}
          </p>
        </div>
        {canAdd ? (
          <UsersDialog
            title={adminsOnly ? "Novo administrador" : "Novo usuário"}
            description={
              mail
                ? "Enviaremos um convite para o e-mail institucional."
                : "O envio de e-mails está desativado. Após o cadastro, oriente a pessoa a entrar com Google."
            }
          >
            <ActionForm
              action={save}
              submit={mail ? "Cadastrar e convidar" : "Cadastrar"}
              className="grid gap-4"
            >
              <input type="hidden" name="operation" value="invite" />
              {global ? (
                <label>
                  Instituição
                  <select
                    className="field"
                    defaultValue={filters.tenant}
                    name="organizationId"
                    required
                  >
                    <option value="">Selecione a instituição</option>
                    {schoolOptions}
                  </select>
                </label>
              ) : (
                <input type="hidden" name="organizationId" value={org} />
              )}
              <label>
                Nome completo
                <input
                  className="field"
                  name="name"
                  minLength={2}
                  maxLength={120}
                  autoComplete="off"
                  required
                />
              </label>
              <label>
                E-mail institucional
                <input
                  className="field"
                  name="email"
                  type="email"
                  maxLength={254}
                  autoComplete="off"
                  required
                />
              </label>
              {adminsOnly ? (
                <input type="hidden" name="role" value="ADMIN" />
              ) : (
                <label>
                  Perfil de acesso
                  <select className="field" name="role" defaultValue="TEACHER">
                    <RoleOptions />
                  </select>
                </label>
              )}
            </ActionForm>
          </UsersDialog>
        ) : (
          <Link href="/?org=global&page=instituicoes">
            Cadastrar instituição
          </Link>
        )}
      </div>
      <form
        method="get"
        action="/"
        className="flex flex-wrap items-end gap-3 px-5 pb-5"
      >
        <input type="hidden" name="org" value={org} />
        <input type="hidden" name="page" value={page} />
        <input type="hidden" name="sort" value={filters.sort} />
        <input type="hidden" name="direction" value={filters.direction} />
        <label className="grow min-w-36">
          Pesquisa
          <input
            type="search"
            className="field"
            name="q"
            maxLength={120}
            placeholder="Nome ou e-mail"
            defaultValue={filters.q}
          />
        </label>
        {global && (
          <label className="max-w-full md:max-w-56">
            Instituição
            <select
              className="field"
              name="tenant"
              defaultValue={filters.tenant}
            >
              <option value="">Todas</option>
              {schoolOptions}
            </select>
          </label>
        )}
        {!adminsOnly && (
          <label>
            Perfil
            <select
              className="field"
              name="role"
              defaultValue={filters.role ?? ""}
            >
              <option value="">Todos</option>
              <RoleOptions />
            </select>
          </label>
        )}
        <label>
          Status
          <select
            className="field"
            name="status"
            defaultValue={filters.status ?? ""}
          >
            <option value="">Todos</option>
            {memberStatuses.map((s) => (
              <option key={s} value={s}>
                {statuses[s]}
              </option>
            ))}
          </select>
        </label>
        <Button variant="outline" className="py-2.5">
          <Search size={17} />
          Filtrar
        </Button>
        <Link
          className="py-2.5"
          href={"/?" + new URLSearchParams({ org, page })}
        >
          Limpar
        </Link>
      </form>
      {data.rows.length ? (
        <div className="overflow-auto">
          <table>
            <thead>
              <tr>
                {columns.map(([value, title]) => {
                  const current = value === filters.sort;
                  const Sort = current
                    ? filters.direction === "asc"
                      ? ArrowUp
                      : ArrowDown
                    : ArrowUpDown;
                  return (
                    <th
                      key={value}
                      scope="col"
                      aria-sort={
                        current
                          ? filters.direction === "asc"
                            ? "ascending"
                            : "descending"
                          : "none"
                      }
                    >
                      <Link
                        style={{ color: "inherit" }}
                        className="inline-flex items-center gap-1"
                        href={href({
                          p: 1,
                          sort: value,
                          direction:
                            current && filters.direction === "asc"
                              ? "desc"
                              : "asc",
                        })}
                      >
                        {title}
                        <Sort size={14} />
                      </Link>
                    </th>
                  );
                })}
                <th scope="col" className="sticky right-0">
                  Ações
                </th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((u) => (
                <tr key={u.id}>
                  <td>
                    <div className="flex items-center gap-3">
                      <Avatar
                        name={u.name}
                        image={
                          u.image &&
                          /^https:\/\/[a-z\d.-]+\.googleusercontent\.com\//i.test(
                            u.image,
                          )
                            ? u.image
                            : null
                        }
                      />
                      <strong>{u.name}</strong>
                    </div>
                  </td>
                  <td>{u.email}</td>
                  <td>{u.organizationName}</td>
                  <td>{roles[u.role]}</td>
                  <td>
                    <span className={"badge " + badges[u.status]}>
                      {statuses[u.status]}
                    </span>
                  </td>
                  <td>
                    {u.lastLoginAt ? date.format(u.lastLoginAt) : "Sem acesso"}
                  </td>
                  <td>{date.format(u.createdAt)}</td>
                  <td className="sticky right-0 bg-card">
                    {u.userId === ctx.userId ? (
                      <small>Seu acesso</small>
                    ) : (
                      <UsersDialog
                        key={u.updatedAt.toISOString()}
                        edit
                        title="Editar acesso"
                        description={u.name + " · " + u.organizationName}
                      >
                        <ActionForm
                          action={save}
                          className="grid gap-4"
                          submit="Salvar alterações"
                          confirm="Confirma a alteração de acesso nesta instituição?"
                        >
                          <input type="hidden" name="operation" value="edit" />
                          <input
                            type="hidden"
                            name="organizationId"
                            value={u.organizationId}
                          />
                          <input
                            type="hidden"
                            name="membershipId"
                            value={u.id}
                          />
                          <input
                            type="hidden"
                            name="version"
                            value={u.updatedAt.toISOString()}
                          />
                          <label>
                            Perfil de acesso
                            <select
                              className="field"
                              name="role"
                              defaultValue={u.role}
                            >
                              <RoleOptions />
                            </select>
                          </label>
                          <label>
                            Status
                            <select
                              className="field"
                              name="status"
                              defaultValue={u.status}
                            >
                              {memberStatuses
                                .filter(
                                  (s) =>
                                    s !== "PENDING" || u.status === "PENDING",
                                )
                                .map((s) => (
                                  <option key={s} value={s}>
                                    {statuses[s]}
                                  </option>
                                ))}
                            </select>
                          </label>
                        </ActionForm>
                        {mail && u.status === "PENDING" && (
                          <ActionForm
                            className="mt-4"
                            action={save}
                            submit="Reenviar convite"
                          >
                            <input
                              type="hidden"
                              name="operation"
                              value="resend"
                            />
                            <input
                              type="hidden"
                              name="organizationId"
                              value={u.organizationId}
                            />
                            <input
                              type="hidden"
                              name="membershipId"
                              value={u.id}
                            />
                          </ActionForm>
                        )}
                      </UsersDialog>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="p-10 text-center border-t border-line">
          <UsersRound size={24} className="mx-auto text-muted" />
          <p>Nenhum vínculo encontrado.</p>
        </div>
      )}
      {data.pages > 1 && (
        <div className="table-title border-t border-line">
          {data.page > 1 && (
            <Link href={href({ p: data.page - 1 })}>
              <ChevronLeft size={16} />
              Anterior
            </Link>
          )}
          <span>
            Página {data.page} de {data.pages}
          </span>
          {data.page < data.pages && (
            <Link href={href({ p: data.page + 1 })}>
              Próxima
              <ChevronRight size={16} />
            </Link>
          )}
        </div>
      )}
    </section>
  );
}
