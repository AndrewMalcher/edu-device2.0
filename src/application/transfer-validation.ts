import { z } from "zod";
import type { Tx } from "./secure";
import {
  columns,
  fields,
  formula,
  norm,
  type Field,
  type InputRow,
} from "../domain/transfer";
import { deviceLabels } from "./dashboard";
import { conditions, type DeviceInput } from "../domain/devices";

const identifiers = ["code", "serial", "asset"] as const;
const required = new Set<Field>([
  "code",
  "name",
  "type",
  "status",
  "condition",
]);
function enumValue<T extends string>(map: Record<T, string>, text: string) {
  return (Object.keys(map) as T[]).find(
    (key) => norm(text) === norm(map[key]) || norm(text) === key,
  );
}
function acquisitionDate(raw: string) {
  if (!raw) return null;
  if (/^\d{1,7}$/.test(raw)) {
    const serial = Number(raw);
    if (serial < 61 || serial > 2958465) return raw;
    return new Date((serial - 25569) * 86400000).toISOString().slice(0, 10);
  }
  return raw.replace(/^(\d{2})\/(\d{2})\/(\d{4})$/, "$3-$2-$1");
}

export async function validateRows(
  tx: Tx,
  organizationId: string,
  rows: InputRow[],
) {
  const requested = (key: Field) =>
    rows.map((r) => norm(r.data[key])).filter(Boolean);
  const [types, rooms, carts, existing] = await Promise.all([
    tx.resourceType.findMany({
      where: { organizationId, name: { in: rows.map((r) => r.data.type) } },
      select: { id: true, active: true, mode: true, name: true },
    }),
    tx.room.findMany({
      where: { organizationId, code: { in: requested("room") } },
      include: { building: true },
    }),
    tx.deviceCart.findMany({
      where: { organizationId, code: { in: requested("cart") } },
      include: {
        _count: { select: { devicecart: true } },
        room: { include: { building: true } },
      },
    }),
    tx.device.findMany({
      where: {
        organizationId,
        OR: identifiers.map((key) => ({ [key]: { in: requested(key) } })),
      },
      select: { asset: true, serial: true, code: true },
    }),
  ]);
  const seen = new Map<string, number>();
  const assigned = new Map<string, number>();
  return rows.map(({ line, data: d }) => {
    const issues: string[] = [];
    const fail = (key: Field, message: string) =>
      issues.push(fields[key] + " · " + message);
    for (const key of columns) {
      const max = key === "description" || key === "notes" ? 2000 : 120;
      if (!d[key] && required.has(key)) fail(key, "obrigatório");
      if (d[key].length > max) fail(key, "máximo de " + max + " caracteres");
      if (formula.test(d[key]))
        fail(key, "fórmulas e prefixos ativos são proibidos");
    }
    for (const key of identifiers) {
      const value = norm(d[key]);
      if (!value) continue;
      const token = key + ":" + value;
      if (seen.has(token)) fail(key, "repetido na linha " + seen.get(token));
      else seen.set(token, line);
      if (existing.some((item) => item[key] === value))
        fail(key, "já cadastrado");
    }
    const type = types.find((t) => t.name === d.type);
    const room = rooms.find((r) => r.code === norm(d.room));
    const cart = carts.find((c) => c.code === norm(d.cart));
    if (d.type && (!type?.active || type.mode === "SPACE"))
      fail("type", "use o nome exato de um tipo de equipamento ativo");
    if (d.room && (!room?.active || !room.building.active))
      fail("room", "código inexistente ou inativo");
    if (
      (d.building || d.room) &&
      (!d.building || room?.building.code !== norm(d.building))
    )
      fail("building", "informe o código do bloco da sala");
    if (d.cart) {
      if (!cart || cart.status !== "AVAILABLE")
        fail("cart", "inexistente ou indisponível");
      else {
        const count = (assigned.get(cart.id) ?? cart._count.devicecart) + 1;
        assigned.set(cart.id, count);
        if (count > cart.capacity) fail("cart", "capacidade excedida");
        if (type?.mode !== "GROUPED" || type.id !== cart.typeId)
          fail("cart", "tipo incompatível");
        if (
          cart.room &&
          (!cart.room.active ||
            !cart.room.building.active ||
            (room && room.id !== cart.room.id))
        )
          fail("cart", "sala incompatível ou inativa");
      }
    }
    const acquiredOn = acquisitionDate(d.acquiredOn);
    const acquisitionValue = d.acquisitionValue.replace(",", ".") || null;
    if (acquiredOn && !z.iso.date().safeParse(acquiredOn).success)
      fail("acquiredOn", "use AAAA-MM-DD ou DD/MM/AAAA");
    if (acquisitionValue && !/^\d{1,12}(?:\.\d{1,2})?$/.test(acquisitionValue))
      fail("acquisitionValue", "valor inválido");
    const status = enumValue(deviceLabels, d.status);
    const condition = enumValue(conditions, d.condition);
    if (d.status && !status) fail("status", "opção desconhecida");
    if (d.condition && !condition) fail("condition", "opção desconhecida");
    const item: DeviceInput | null =
      !issues.length && type && condition && status
        ? {
            name: d.name,
            code: norm(d.code),
            typeId: type.id,
            manufacturer: d.manufacturer || null,
            model: d.model || null,
            asset: norm(d.asset) || null,
            serial: norm(d.serial) || null,
            acquiredOn,
            acquisitionValue,
            description: d.description || null,
            notes: d.notes || null,
            location: d.location || null,
            roomId: room?.id ?? cart?.roomId ?? null,
            cartId: cart?.id ?? null,
            condition,
            status,
          }
        : null;
    const references = item
      ? [item.typeId, item.roomId ?? null, item.cartId ?? null]
      : [];
    return {
      line,
      data: d,
      error: issues.join(" • ") || null,
      item,
      references,
    };
  });
}
