import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Context } from "./access";
import { InputError, audit, type Tx } from "./secure";
import { createDevices } from "./devices";
import { deviceLabels } from "./dashboard";
import { conditions, deviceWhere, type DeviceInput } from "../domain/devices";
import { parseFile } from "../domain/transfer-files";
import {
  columns,
  FileError,
  maxExportRows,
  type Cells,
  type Format,
} from "../domain/transfer";
import { validateRows } from "./transfer-validation";

export function transferScope(ctx: Context) {
  if (
    ctx.role !== "ADMIN" ||
    !ctx.permissions.includes("inventory.transfer") ||
    !ctx.memberId ||
    ctx.org === "global" ||
    !ctx.acceptedAt
  ) {
    throw new InputError(
      "Acesso à transferência de inventário não autorizado.",
    );
  }
  return { organizationId: ctx.org, actorId: ctx.memberId };
}

export async function preview(
  tx: Tx,
  ctx: Context,
  format: Format,
  bytes: Uint8Array,
) {
  const owner = transferScope(ctx);
  let rows;
  try {
    rows = parseFile(format, bytes);
  } catch (error) {
    if (error instanceof FileError) throw new InputError(error.message);
    throw error;
  }
  const validated = await validateRows(tx, ctx.org, rows);
  const failures = validated.filter((v) => !!v.error).length;
  const status = failures ? "INVALID" : "PREVIEW";
  const batch = await tx.inventoryImport.create({
    data: { ...owner, format, status },
  });
  await tx.inventoryImportItem.createMany({
    data: validated.map(({ line, data, error, references }) => ({
      organizationId: ctx.org,
      importId: batch.id,
      line,
      error,
      data: { ...data, references },
    })),
  });
  await audit(tx, ctx, {
    organizationId: ctx.org,
    action: "Validação de importação",
    target: "InventoryImport",
    targetId: batch.id,
    after: { status, rows: rows.length, failures, format },
  });
  return { id: batch.id, failures, total: rows.length };
}

const stored = z
  .object({ references: z.array(z.string().nullable()) })
  .catchall(z.string());

export async function confirmImport(tx: Tx, ctx: Context, id: string) {
  const owner = transferScope(ctx);
  const batch = await tx.inventoryImport.findFirst({
    where: { ...owner, id, status: "PREVIEW" },
    include: { items: { orderBy: { line: "asc" } } },
  });
  if (!batch?.items.length)
    throw new InputError("Prévia indisponível ou já importada.");
  const originals = batch.items.map((row) => stored.parse(row.data));
  const rows = batch.items.map(({ line }, i) => {
    const data = {} as Cells;
    for (const key of columns) data[key] = originals[i][key];
    return { line, data };
  });
  // A revalidation closes the race between the upload and confirmation. Also reject
  // codes reassigned to different objects after the original preview.
  const validated = await validateRows(tx, ctx.org, rows);
  const items = validated.map(
    ({ line, error, item, references }, i): DeviceInput => {
      if (!item || error)
        throw new InputError(
          "Linha " +
            line +
            " · " +
            (error ?? "registro inválido") +
            ". Revise o arquivo.",
        );
      if (
        JSON.stringify(references) !== JSON.stringify(originals[i].references)
      )
        throw new InputError(
          "Linha " +
            line +
            " · associação alterada. Valide o arquivo novamente.",
        );
      return item;
    },
  );
  const lock = await tx.inventoryImport.updateMany({
    where: { ...owner, id, status: "PREVIEW" },
    data: { status: "COMPLETED" },
  });
  if (lock.count !== 1) throw new InputError("Prévia já utilizada.");
  const devices = await createDevices(tx, ctx, items, "Importação");
  await audit(tx, ctx, {
    organizationId: ctx.org,
    action: "Importação de equipamentos",
    target: "InventoryImport",
    targetId: id,
    before: { status: "PREVIEW" },
    after: { status: "COMPLETED", quantity: devices.length },
  });
  return devices.length;
}

export async function exportData(
  tx: Tx,
  ctx: Context,
  query: Record<string, string>,
  format: Format,
): Promise<Cells[]> {
  const { organizationId } = transferScope(ctx);
  const devices = await tx.device.findMany({
    where: { ...deviceWhere(organizationId, query), organizationId },
    include: { type: true, room: { include: { building: true } }, cart: true },
    orderBy: { code: "asc" },
    take: maxExportRows + 1,
  });
  if (devices.length > maxExportRows)
    throw new InputError(
      "Aplique filtros para exportar até " +
        maxExportRows +
        " registros por vez.",
    );
  const rows = devices.map((d) => ({
    name: d.name,
    code: d.code,
    type: d.type.name,
    asset: d.asset ?? "",
    serial: d.serial ?? "",
    manufacturer: d.manufacturer ?? "",
    model: d.model ?? "",
    description: d.description ?? "",
    acquiredOn: d.acquiredOn?.toISOString().slice(0, 10) ?? "",
    acquisitionValue: d.acquisitionValue?.toFixed(2) ?? "",
    condition: d.condition ? conditions[d.condition] : "",
    status: deviceLabels[d.status],
    building: d.room?.building.code ?? "",
    room: d.room?.code ?? "",
    cart: d.cart?.code ?? "",
    location: d.location ?? "",
    notes: d.notes ?? "",
  }));
  await audit(tx, ctx, {
    organizationId,
    action: "Exportação do inventário",
    target: "Device",
    targetId: randomUUID(),
    after: { format, quantity: rows.length },
  });
  return rows;
}
