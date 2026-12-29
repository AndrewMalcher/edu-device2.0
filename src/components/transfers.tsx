import Link from "next/link";
import { redirect } from "next/navigation";
import {
  Download,
  FileSpreadsheet,
  FileCheck2,
  ClipboardCheck,
  AlertCircle,
} from "lucide-react";
import type { Context } from "@/application/access";
import { transferScope, preview, confirmImport } from "@/application/transfer";
import { InputError, mutate } from "@/application/secure";
import { scoped } from "@/infrastructure/scope";
import {
  columns,
  fields,
  maxBytes,
  maxExportRows,
  maxRows,
  type Cells,
} from "@/domain/transfer";
import { deviceLabels } from "@/application/dashboard";
import { conditions } from "@/domain/devices";
import { ActionForm } from "./action-form";
import { Upload } from "./transfer-upload";
import { Button } from "./ui/button";

const phases: Record<string, string> = {
  PREVIEW: "Aguardando confirmação",
  INVALID: "Com erros",
  COMPLETED: "Concluída",
};
export async function Transfers({
  ctx,
  query,
}: {
  ctx: Context;
  query: Record<string, string>;
}) {
  const owner = transferScope(ctx);
  const { organizationId: org } = owner;
  const base = "/?" + new URLSearchParams({ org, page: "importacao" });
  const report =
    typeof query.report === "string" ? query.report.slice(0, 80) : undefined;
  const page = Number(query.p) || 1;
  const { current, history, types, carts, buildings, rooms } = await scoped(
    org,
    async (tx) => {
      const filters = {
        where: { organizationId: org },
        select: { id: true, name: true },
        orderBy: { name: "asc" as const },
      };
      const history = await tx.inventoryImport.findMany({
        where: owner,
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        take: 9,
        skip: 8 * (page - 1),
        include: { _count: { select: { items: true } } },
      });
      const current = await tx.inventoryImport.findFirst({
        where: { ...owner, id: report ?? history[0]?.id ?? "" },
        include: { items: { orderBy: { line: "asc" } } },
      });
      return {
        history,
        current,
        types: await tx.resourceType.findMany(filters),
        carts: await tx.deviceCart.findMany(filters),
        buildings: await tx.building.findMany(filters),
        rooms: await tx.room.findMany({
          ...filters,
          select: {
            id: true,
            name: true,
            building: { select: { name: true } },
          },
        }),
      };
    },
  );
  async function upload(data: FormData) {
    "use server";
    let id = "";
    const result = await mutate(
      org,
      "inventory.transfer",
      async (tx, actor) => {
        const file = data.get("file");
        if (
          !file ||
          typeof file === "string" ||
          !file.size ||
          file.size > maxBytes
        )
          throw new InputError("Envie um arquivo de até 768 KiB.");
        const format = file.name.toLowerCase().split(".").pop();
        if (format !== "csv" && format !== "xlsx")
          throw new InputError("Selecione um arquivo CSV ou XLSX.");
        const batch = await preview(
          tx,
          actor,
          format,
          new Uint8Array(await file.arrayBuffer()),
        );
        id = batch.id;
        return "Arquivo validado.";
      },
    );
    if (result.ok)
      redirect(base + "&report=" + encodeURIComponent(id) + "#relatorio");
    return result;
  }
  const id = current?.id;
  async function confirm() {
    "use server";
    return mutate(org, "inventory.transfer", async (tx, actor) => {
      if (!id) throw new InputError("Selecione uma prévia válida.");
      const count = await confirmImport(tx, actor, id);
      return count + " equipamento(s) importado(s).";
    });
  }
  const failures = current?.items.filter((row) => row.error).length ?? 0;
  const title =
    current?.status === "PREVIEW"
      ? "Pré-visualização"
      : "Relatório de importação";
  const date = new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: ctx.timezone,
  });
  const options = (items: { id: string; name: string }[]) =>
    items.map((item) => (
      <option value={item.id} key={item.id}>
        {item.name}
      </option>
    ));
  const formats = ["csv", "xlsx"];
  return (
    <div className="grid gap-5 min-w-0">
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 min-w-0">
        <section className="card">
          <h2 className="flex items-center gap-2">
            <FileSpreadsheet size={20} />
            Importar equipamentos
          </h2>
          <p>
            Use um dos modelos. Aceitamos até {maxRows} registros e 768 KiB por
            arquivo.
          </p>
          <div className="flex gap-4 my-4">
            {formats.map((format) => (
              <a
                className="inline-flex items-center gap-2"
                key={format}
                href={
                  "/api/inventory/export?" +
                  new URLSearchParams({ org, format, template: "1" })
                }
              >
                <Download size={16} />
                Modelo {format.toUpperCase()}
              </a>
            ))}
          </div>
          <details className="text-sm mb-4 rounded-lg bg-soft p-3">
            <summary className="cursor-pointer font-medium">
              Como preencher a planilha
            </summary>
            <p>
              Preserve a ordem das colunas. Informe nome, código, nome exato do
              tipo, conservação e status. Para o local, use os códigos do bloco
              e da sala. Para o carrinho, use o código dele.
            </p>
            <p>Conservação aceita {Object.values(conditions).join(", ")}.</p>
            <p>Status aceito {Object.values(deviceLabels).join(", ")}.</p>
            <p>
              Preencha datas como DD/MM/AAAA e valores sem símbolo monetário. Em
              CSV, use UTF-8 com vírgula ou ponto e vírgula. Em XLSX, use uma
              única aba sem fórmulas ou macros.
            </p>
          </details>
          <ActionForm
            action={upload}
            submit="Validar arquivo"
            className="grid gap-4"
          >
            <Upload />
          </ActionForm>
        </section>
        <section className="card">
          <h2 className="flex items-center gap-2">
            <Download size={19} />
            Exportar inventário
          </h2>
          <p>
            Filtre os equipamentos desta instituição. Limite de {maxExportRows}{" "}
            por arquivo.
          </p>
          <form
            method="get"
            action="/api/inventory/export"
            className="grid sm:grid-cols-2 gap-3 mt-4"
          >
            <input type="hidden" name="org" value={org} />
            <label className="sm:col-span-2">
              Pesquisa
              <input
                type="search"
                name="q"
                className="field"
                defaultValue={query.q}
                maxLength={120}
                placeholder="Nome, código, patrimônio ou série"
              />
            </label>
            <label className="min-w-0">
              Tipo
              <select
                className="field"
                name="typeId"
                defaultValue={query.typeId}
              >
                <option value="">Todos</option>
                {options(types)}
              </select>
            </label>
            <label className="min-w-0">
              Carrinho
              <select
                className="field"
                name="cartId"
                defaultValue={query.cartId}
              >
                <option value="">Todos</option>
                <option value="none">Sem carrinho</option>
                {options(carts)}
              </select>
            </label>
            <label className="min-w-0">
              Bloco
              <select
                className="field"
                name="buildingId"
                defaultValue={query.buildingId}
              >
                <option value="">Todos</option>
                {options(buildings)}
              </select>
            </label>
            <label className="min-w-0">
              Sala
              <select
                className="field"
                name="roomId"
                defaultValue={query.roomId}
              >
                <option value="">Todas</option>
                {options(
                  rooms.map((r) => ({
                    id: r.id,
                    name: r.building.name + " · " + r.name,
                  })),
                )}
              </select>
            </label>
            <label>
              Status
              <select
                className="field"
                name="status"
                defaultValue={query.status}
              >
                <option value="">Todos</option>
                {Object.entries(deviceLabels).map(([v, t]) => (
                  <option key={v} value={v}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Conservação
              <select
                className="field"
                name="condition"
                defaultValue={query.condition}
              >
                <option value="">Todas</option>
                {Object.entries(conditions).map(([v, t]) => (
                  <option key={v} value={v}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            {formats.map((format) => (
              <Button
                type="submit"
                variant="outline"
                key={format}
                name="format"
                value={format}
              >
                Baixar {format.toUpperCase()}
              </Button>
            ))}
          </form>
        </section>
      </div>
      {current ? (
        <section id="relatorio" className="card table-card scroll-mt-24">
          <div className="table-title">
            <div>
              <h2 className="flex gap-2 items-center">
                {failures ? (
                  <AlertCircle size={20} />
                ) : (
                  <FileCheck2 size={20} />
                )}
                {title}
              </h2>
              <p>
                {date.format(current.updatedAt)} · {phases[current.status]} ·{" "}
                {current.items.length} registro(s)
              </p>
            </div>
            {current.status === "PREVIEW" && (
              <ActionForm
                action={confirm}
                submit="Confirmar importação"
                confirm={
                  "Cadastrar todos os " +
                  current.items.length +
                  " equipamentos?"
                }
              >
                <small>Os dados serão validados novamente.</small>
              </ActionForm>
            )}
          </div>
          {failures > 0 && (
            <div
              role="alert"
              className="pb-4 px-6 text-red-700 dark:text-red-300"
            >
              {failures} linha(s) com inconsistências. Nenhum equipamento
              cadastrado. Corrija o arquivo e valide novamente.
            </div>
          )}
          <div className="max-h-96 overflow-auto">
            <table>
              <thead className="sticky top-0">
                <tr>
                  <th>Linha</th>
                  <th>Resultado</th>
                  {columns.map((key) => (
                    <th key={key}>{fields[key]}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {current.items.map((row) => (
                  <tr key={row.id}>
                    <td>{row.line}</td>
                    <td className="min-w-56 max-w-80 whitespace-normal">
                      <span
                        className={
                          row.error ? "text-red-700 dark:text-red-300" : ""
                        }
                      >
                        {row.error ||
                          (current.status === "COMPLETED"
                            ? "Importado"
                            : "Validado")}
                      </span>
                    </td>
                    {columns.map((key) => (
                      <td
                        className="max-w-80 whitespace-normal wrap-anywhere"
                        key={key}
                      >
                        {(row.data as Cells)[key] || "—"}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <section className="card">
          <p>
            {report
              ? "Relatório indisponível."
              : "A prévia aparecerá aqui após a validação."}
          </p>
        </section>
      )}
      {!!history.length && (
        <section className="card">
          <h2 className="flex items-center gap-2">
            <ClipboardCheck size={20} />
            Minhas importações
          </h2>
          {history.slice(0, 8).map((record) => (
            <div
              key={record.id}
              className="py-3 border-b border-line flex flex-wrap gap-3 justify-between"
            >
              <Link
                href={
                  base + "&p=" + page + "&report=" + record.id + "#relatorio"
                }
              >
                Ver relatório · {date.format(record.createdAt)} ·{" "}
                {record.format.toUpperCase()}
              </Link>
              <span>
                {record._count.items} registro(s) · {phases[record.status]}
              </span>
            </div>
          ))}
          <div className="flex gap-4">
            {page > 1 && <Link href={base + "&p=" + (page - 1)}>Anterior</Link>}
            {history.length > 8 && (
              <Link href={base + "&p=" + (page + 1)}>Próxima</Link>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
