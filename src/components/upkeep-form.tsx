"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { DeviceStatus, MaintenanceStatus } from "@prisma/client";
import type { ActionResult } from "@/application/secure";
import { maintenanceStatuses, transitions } from "@/domain/upkeep";
import { deviceLabels } from "@/application/dashboard";
import { ActionForm } from "./action-form";

export function UpkeepForm({
  children,
  action,
  base,
  financial,
  zone,
  current,
  allowed = [],
  dueAt,
  plannedStartAt,
  cost,
}: {
  children: React.ReactNode;
  action: (data: FormData) => Promise<ActionResult>;
  base: string;
  financial: boolean;
  zone: string;
  current?: MaintenanceStatus;
  allowed?: DeviceStatus[];
  dueAt?: string;
  plannedStartAt?: string;
  cost?: string;
}) {
  const router = useRouter();
  const [status, setStatus] = useState<MaintenanceStatus | "">(
    current ? "" : "OPEN",
  );
  const options: MaintenanceStatus[] = current
    ? transitions[current]
    : ["OPEN", "SCHEDULED", "IN_PROGRESS"];
  const closing = status === "COMPLETED" || status === "CANCELLED";
  async function send(form: FormData) {
    const result = await action(form);
    if (result.ok && !current) router.replace(base);
    return result;
  }
  return (
    <ActionForm
      action={send}
      className="grid sm:grid-cols-2 gap-4 mt-4"
      confirm={
        closing
          ? "Confirmar o encerramento da manutenção e o status do equipamento?"
          : undefined
      }
      submit={current ? "Salvar andamento" : "Registrar manutenção"}
    >
      {children}
      <label>
        Status
        <select
          required
          className="field"
          name="status"
          value={status}
          onChange={(e) => setStatus(e.target.value as MaintenanceStatus)}
        >
          {current && <option value="">Selecione o novo status</option>}
          {options.map((option) => (
            <option key={option} value={option}>
              {option === "SCHEDULED" && option === current
                ? "Reagendar"
                : maintenanceStatuses[option]}
            </option>
          ))}
        </select>
      </label>
      {status === "SCHEDULED" && (
        <label>
          Início previsto
          <input
            type="datetime-local"
            name="plannedStartAt"
            className="field"
            defaultValue={plannedStartAt}
            required
          />
        </label>
      )}
      {(!current || status === "SCHEDULED") && (
        <label>
          Previsão de conclusão
          <input
            type="datetime-local"
            name="dueAt"
            className="field"
            defaultValue={dueAt}
            required={status === "SCHEDULED"}
          />
          <small>Horários de {zone}.</small>
        </label>
      )}
      {closing && (
        <>
          <label>
            Status do equipamento ao encerrar
            <select
              className="field"
              required
              name="finalStatus"
              defaultValue=""
            >
              <option value="">Confirme o status</option>
              {allowed.map((s) => (
                <option key={s} value={s}>
                  {deviceLabels[s]}
                </option>
              ))}
            </select>
            {allowed.length === 1 && (
              <small>
                O equipamento deve permanecer{" "}
                {deviceLabels[allowed[0]].toLowerCase()}.
              </small>
            )}
          </label>
          <label className="col-span-full">
            {status === "COMPLETED"
              ? "Solução aplicada"
              : "Motivo do cancelamento"}
            <textarea
              className="field"
              name="solution"
              minLength={2}
              maxLength={3000}
              required
            />
          </label>
        </>
      )}
      {financial && (!current || closing) && (
        <label>
          Custo em reais (opcional)
          <input
            name="cost"
            type="number"
            min="0"
            step="0.01"
            max="999999999999.99"
            className="field"
            defaultValue={cost}
          />
        </label>
      )}
      <div className="col-span-full" />
    </ActionForm>
  );
}
