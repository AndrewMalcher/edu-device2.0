import type {
  DeviceStatus,
  MaintenanceKind,
  MaintenanceStatus,
} from "@prisma/client";
import { DateTime } from "luxon";
import { z } from "zod";

export const maintenanceKinds = {
  PREVENTIVE: "Preventiva",
  CORRECTIVE: "Corretiva",
} satisfies Record<MaintenanceKind, string>;

export const maintenanceStatuses = {
  OPEN: "Aberta",
  SCHEDULED: "Agendada",
  IN_PROGRESS: "Em andamento",
  WAITING_PARTS: "Aguardando peças",
  COMPLETED: "Concluída",
  CANCELLED: "Cancelada",
} satisfies Record<MaintenanceStatus, string>;

export const inProgress: MaintenanceStatus[] = ["IN_PROGRESS", "WAITING_PARTS"];
export const unresolved: MaintenanceStatus[] = [
  "OPEN",
  "SCHEDULED",
  ...inProgress,
];
export const transitions: Record<MaintenanceStatus, MaintenanceStatus[]> = {
  OPEN: ["SCHEDULED", "IN_PROGRESS", "CANCELLED"],
  SCHEDULED: ["IN_PROGRESS", "SCHEDULED", "CANCELLED"],
  IN_PROGRESS: ["WAITING_PARTS", "COMPLETED", "CANCELLED"],
  WAITING_PARTS: ["IN_PROGRESS", "COMPLETED", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
};

const id = z.string().trim().min(1).max(80);
const timing = {
  plannedStartAt: z.string().max(16).optional(),
  dueAt: z.string().max(16).optional(),
};
const cost = z
  .string()
  .trim()
  .regex(/^(?:\d{1,12}(?:[.,]\d{1,2})?)?$/)
  .transform((x) => x.replace(",", ".") || undefined)
  .optional();
export const registration = z.object({
  deviceId: id,
  assigneeId: id,
  title: z.string().trim().min(2).max(120),
  kind: z.enum(["PREVENTIVE", "CORRECTIVE"]),
  reason: z.string().trim().min(2).max(3000),
  notes: z.string().trim().max(3000).optional(),
  provider: z.string().trim().max(160).optional(),
  cost,
  ...timing,
  blocking: z.literal("on").optional().transform(Boolean),
  status: z.enum(["OPEN", "SCHEDULED", "IN_PROGRESS"]),
});
export const update = z.object({
  id,
  version: z.string().datetime(),
  status: z.enum(maintenanceStatusesKeys()),
  solution: z.string().trim().max(3000).optional(),
  finalStatus: z.string().max(20).optional(),
  cost,
  ...timing,
});
function maintenanceStatusesKeys() {
  return Object.keys(maintenanceStatuses) as [
    MaintenanceStatus,
    ...MaintenanceStatus[],
  ];
}
export const maintenanceQuery = z.object({
  q: z.string().trim().max(100).catch(""),
  status: z.enum(maintenanceStatusesKeys()).optional().catch(undefined),
  kind: z.enum(["PREVENTIVE", "CORRECTIVE"]).optional().catch(undefined),
  deviceId: id.optional().catch(undefined),
  cartId: id.optional().catch(undefined),
  maintenanceId: id.optional().catch(undefined),
  create: z.literal("1").optional().catch(undefined),
  sort: z.enum(["recent", "due", "old", "title"]).catch("recent"),
  p: z.coerce.number().int().positive().max(100000).catch(1),
});
export type MaintenanceQuery = z.infer<typeof maintenanceQuery>;

// Persist local calendar entries as unambiguous instants, including across DST transitions.
export function localInstant(input: string | undefined, zone: string) {
  if (!input) return null;
  const format = "yyyy-MM-dd'T'HH:mm";
  const local = DateTime.fromFormat(input, format, { zone });
  if (
    !local.isValid ||
    local.toFormat(format) !== input ||
    local.getPossibleOffsets().length !== 1
  )
    throw new RangeError(
      "Informe uma data e hora válidas no fuso da instituição.",
    );
  return local.toJSDate();
}

export function schedule(
  input: { plannedStartAt?: string; dueAt?: string; status: MaintenanceStatus },
  zone: string,
  now: Date,
) {
  const plannedStartAt = localInstant(input.plannedStartAt, zone);
  const dueAt = localInstant(input.dueAt, zone);
  if (
    input.status === "SCHEDULED" &&
    (!plannedStartAt || !dueAt || plannedStartAt <= now)
  )
    throw new RangeError(
      "Informe início futuro e previsão de conclusão para agendar.",
    );
  if (input.status !== "SCHEDULED" && plannedStartAt)
    throw new RangeError(
      "A data prevista de início é exclusiva de manutenções agendadas.",
    );
  if (dueAt && dueAt <= (plannedStartAt ?? now))
    throw new RangeError(
      "A previsão de conclusão deve ser posterior ao início.",
    );
  return { plannedStartAt, dueAt };
}

export function closingOptions(
  current: DeviceStatus,
  releasing: boolean,
  otherBlocking: boolean,
  ready: boolean,
): DeviceStatus[] {
  // Never release a device that was reported lost, retired or blocked independently.
  if (otherBlocking) return [current];
  if (!releasing || current !== "MAINTENANCE") return [current];
  return ready ? ["AVAILABLE", "BLOCKED"] : ["BLOCKED"];
}
