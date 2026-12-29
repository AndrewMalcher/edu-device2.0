import type { Role, MembershipStatus } from "@prisma/client";
export const roles: Record<Role, string> = {
  ADMIN: "Administrador",
  IT_OPERATOR: "Operador de TI",
  TEACHER: "Professor",
  SUPER_ADMIN: "Superadministrador",
};
export const statuses: Record<MembershipStatus, string> = {
  ACTIVE: "Ativo",
  INACTIVE: "Inativo",
  PENDING: "Pendente",
  BLOCKED: "Bloqueado",
};
type Principal = { role: Role; permissions: string[] };
export function pagePermission(role: Role, page: string) {
  switch (page) {
    case "inicio":
      return role === "SUPER_ADMIN" ? "global.read" : "dashboard.read";
    case "reservas":
      return role === "TEACHER" ? "bookings.own" : "bookings.read";
    case "pessoas":
      return "users.manage";
    case "instituicoes":
      return "institutions.manage";
    case "administradores":
      return "admins.manage";
    case "globais":
      return "global.settings";
    case "perfil":
      return "profile.manage";
    case "auditoria":
      return role === "SUPER_ADMIN" ? "global.audit" : "audit.read";
    case "avisos":
      return "notifications.read";
    case "inventario": return role==="TEACHER"?"availability.read":"inventory.read"
    case "importacao":return "inventory.transfer"
    case "manutencoes":return "maintenance.manage"
    case "ocorrencias":return "incidents.create"
    case "movimentacoes":
    case "tipos":
    case "carrinhos":
    case "salas":
    case "espacos":
    case "equipamentos":
      return "inventory.read";
    default:
      return null;
  }
}
export function permits(ctx: Principal, page: string) {
  const key = pagePermission(ctx.role, page);
  return key !== null && ctx.permissions.includes(key);
}
export function allowedDomain(email: string, domains: { domain: string }[]) {
  return (
    !domains.length ||
    domains.some((d) => d.domain === email.split("@")[1]?.toLowerCase())
  );
}
export function peak(
  rows: { start: number; end: number; quantity: number }[],
  start: number,
  end: number,
) {
  let total = 0,
    max = 0;
  for (const [, delta] of rows
    .filter((r) => r.start < end && r.end > start)
    .flatMap((r) => [
      [Math.max(start, r.start), r.quantity],
      [Math.min(end, r.end), -r.quantity],
    ])
    .sort(([a, x], [b, y]) => a - b || x - y)) {
    total += delta;
    max = Math.max(max, total);
  }
  return max;
}
