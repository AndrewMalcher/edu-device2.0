"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useHydrated } from "./use-hydrated";
import Image from "next/image";

import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { Dialog } from "radix-ui";
import {
  Bell,Wrench,
  BookOpen,
  Building2,
  CalendarDays,
  CalendarPlus,
  ChartNoAxesColumn,
  ClipboardList,
  Clock3,
  DoorOpen,
  FileWarning,
  LayoutDashboard,
  LockKeyhole,
  LogOut,
  Menu,
  MonitorSmartphone,
  PanelLeft,
  School,
  ScrollText,
  Settings,
  ShoppingCart,
  UserRound,
  Users,
  UsersRound,
  X,
} from "lucide-react";
import { logout } from "@/app/actions";
import { roles, permits } from "@/domain/access";
import type { Context } from "@/application/access";
import { Brand } from "./brand";
import { Button } from "./ui/button";
import { ThemeButton } from "./identity-buttons";

export type Options = { id: string; name: string }[];

const icons = {
  inicio: LayoutDashboard,
  nova: CalendarPlus,
  reservas: BookOpen,
  agenda: CalendarDays,
  avisos: Bell,
  perfil: UserRound,
  equipamentos: MonitorSmartphone,inventario:MonitorSmartphone,manutencoes:Wrench,
  pessoas: Users,
  auditoria: ScrollText,
  administradores: UsersRound,
  instituicoes: Building2,
  entregas: ClipboardList,
  ocorrencias: FileWarning,
  carrinhos: ShoppingCart,
  salas: DoorOpen,
  horarios: Clock3,
  relatorios: ChartNoAxesColumn,
  configuracoes: Settings,
  globais: Settings,
};

const menus: Record<Context["role"], Array<[keyof typeof icons, string]>> = {
  TEACHER: [
    ["inicio","Início"],["inventario","Recursos"],
    ["nova", "Nova reserva"],
    ["reservas", "Minhas reservas"],
    ["agenda", "Agenda"],
    ["avisos", "Notificações"],
    ["perfil", "Meu perfil"],
  ],
  IT_OPERATOR: [
    ["inicio", "Visão geral"],
    ["agenda", "Agenda operacional"],
    ["reservas", "Reservas"],
    ["entregas", "Entregas e devoluções"],
    ["inventario","Inventário"],["equipamentos","Equipamentos"],["manutencoes","Manutenções"],
    ["ocorrencias", "Ocorrências"],
    ["perfil", "Meu perfil"],
  ],
  ADMIN: [
    ["inicio", "Dashboard"],
    ["reservas", "Reservas"],
    ["agenda", "Agenda"],
    ["inventario","Inventário"],["equipamentos","Equipamentos"],["manutencoes","Manutenções"],
    ["carrinhos", "Carrinhos"],
    ["salas", "Salas e blocos"],
    ["horarios", "Horários"],
    ["pessoas", "Usuários"],
    ["relatorios", "Relatórios"],
    ["auditoria", "Auditoria"],
    ["configuracoes", "Configurações"],
    ["perfil", "Meu perfil"],
  ],
  SUPER_ADMIN: [
    ["inicio", "Visão global"],
    ["instituicoes", "Instituições"],
    ["administradores", "Administradores"],
    ["pessoas", "Usuários"],
    ["auditoria", "Auditoria"],
    ["globais", "Configurações globais"],
    ["perfil", "Meu perfil"],
  ],
};

export function Avatar({
  name,
  image,
}: {
  name: string;
  image: string | null;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="avatar">
      {image && !failed ? (
        <Image
          unoptimized
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          src={image}
          alt=""
          width={60}
          height={60}
        />
      ) : (
        name
          .trim()
          .split(/\s+/)
          .slice(0, 2)
          .map((n) => n[0])
          .join("")
          .toUpperCase()
      )}
    </div>
  );
}

export function Institution({
  org,
  logoUrl,
  options,
}: {
  org: string;
  logoUrl: string | null;
  options: Options;
}) {
  // Do not accept a tenant change until the event handler has been hydrated.
  const ready = useHydrated();
  const router = useRouter();
  const [failed, setFailed] = useState(false);
  return (
    <div className="school">
      {logoUrl && !failed ? (
        <Image
          unoptimized
          src={logoUrl}
          alt=""
          width={30}
          height={30}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="size-8 object-contain shrink-0"
        />
      ) : (
        <School size={19} aria-hidden className="shrink-0" />
      )}
      {options.length === 1 ? (
        <span className="truncate" title={options[0].name}>
          {options[0].name}
        </span>
      ) : (
        <select
          aria-label="Instituição"
          disabled={!ready}
          value={org}
          onChange={(e) =>
            router.push("/?org=" + encodeURIComponent(e.target.value))
          }
        >
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

export function Shell({
  ctx,
  options,
  unread,
  page,
  children,
}: {
  ctx: Pick<
    Context,
    | "org"
    | "role"
    | "name"
    | "image"
    | "logoUrl"
    | "color"
    | "permissions"
    | "theme"
  >;
  options: Options;
  unread: boolean;
  page: string;
  children: React.ReactNode;
}) {
  const [mini, setMini] = useState(false);
  const [open, setOpen] = useState(false);
  const { setTheme } = useTheme();
  useEffect(() => {
    setTheme(ctx.theme);
  }, [ctx.theme, setTheme]);
  const { role, org } = ctx;
  const url = (id: string) =>
    "/?org=" + encodeURIComponent(org) + "&page=" + id;
  const menu = menus[role];
  const color =
    ctx.color && /^#[a-fA-F0-9]{6}$/.test(ctx.color) ? ctx.color : undefined;
  const sidebar = (
    <>
      <div className="flex items-center justify-between">
        <Brand />
        {open && (
          <Button
            variant="icon"
            className="md:hidden"
            aria-label="Fechar menu"
            onClick={() => setOpen(false)}
          >
            <X aria-hidden />
          </Button>
        )}
      </div>
      <nav aria-label="Menu principal">
        <small>Principal</small>
        {menu.map(([id, label]) => {
          const Icon = icons[id];
          return permits(ctx, id) ? (
            <Link
              key={id}
              href={url(id)}
              title={label}
              aria-label={label}
              aria-current={page === id ? "page" : undefined}
              onClick={() => setOpen(false)}
            >
              <Icon size={19} aria-hidden />
              <span>{label}</span>
              {id === "avisos" && unread && <i />}
            </Link>
          ) : (
            <div
              key={id}
              className="nav-locked"
              role="link"
              aria-disabled
              title={label + " (indisponível)"}
              aria-label={label + " (indisponível)"}
            >
              <Icon size={19} aria-hidden />
              <span>{label}</span>
              <LockKeyhole aria-hidden size={13} />
            </div>
          );
        })}
        {menu.some(([id]) => !permits(ctx, id)) && (
          <div className="nav-key">
            <LockKeyhole size={13} aria-hidden />
            Indisponível
          </div>
        )}
      </nav>
      <footer>
        <Avatar image={ctx.image} name={ctx.name} />
        <div className="truncate" title={ctx.name}>
          <strong>{ctx.name}</strong>
          <small>{roles[role]}</small>
        </div>
        <form action={logout}>
          <Button variant="icon" aria-label="Sair" title="Sair">
            <LogOut size={18} />
          </Button>
        </form>
      </footer>
    </>
  );
  return (
    <div className={"shell identity-shell " + (mini ? "mini" : "")}>
      <aside>{sidebar}</aside>
      <div className="workspace">
        <header
          style={color ? { boxShadow: "inset 0 3px " + color } : undefined}
        >
          <Button
            variant="icon"
            className="hidden md:inline-flex"
            aria-label="Alternar barra lateral"
            aria-expanded={!mini}
            onClick={() => setMini(!mini)}
          >
            <PanelLeft size={20} />
          </Button>
          <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger asChild>
              <Button
                variant="icon"
                className="md:hidden"
                aria-label="Abrir menu"
              >
                <Menu />
              </Button>
            </Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className="fixed inset-0 bg-black/40 z-30" />
              <Dialog.Content asChild aria-describedby={undefined}>
                <aside className="identity-mobile">
                  <Dialog.Title className="sr-only">
                    Menu principal
                  </Dialog.Title>
                  {sidebar}
                </aside>
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
          <Institution
            key={org}
            org={org}
            logoUrl={ctx.logoUrl}
            options={options}
          />
          <ThemeButton />
          {permits(ctx, "avisos") && (
            <Link
              className="bell"
              aria-label="Notificações"
              href={url("avisos")}
            >
              <Bell size={20} />
              {unread && <i />}
            </Link>
          )}
        </header>
        <main>{children}</main>
      </div>
    </div>
  );
}
