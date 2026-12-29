"use client";
import { Dialog } from "radix-ui";
import { ChevronRight, X, CheckCheck } from "lucide-react";
import { Button } from "./ui/button";
import { toast } from "sonner";
export function Details({ data }: { data: Record<string, string> }) {
  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>
        <Button variant="icon" aria-label="Detalhes da reserva">
          <ChevronRight size={17} />
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/35 z-30" />
        <Dialog.Content className="card fixed z-40 top-1/2 left-1/2 -translate-1/2 w-[min(92vw,440px)] max-h-[90vh] overflow-auto">
          <Dialog.Title>Detalhes da reserva</Dialog.Title>
          <Dialog.Description>{data.Período}</Dialog.Description>
          <Dialog.Close asChild>
            <Button
              variant="icon"
              className="absolute top-4 right-4"
              aria-label="Fechar"
            >
              <X size={18} />
            </Button>
          </Dialog.Close>
          {Object.entries(data)
            .slice(1)
            .map(([k, v]) => (
              <div key={k} className="mt-4 wrap-anywhere">
                <small>{k}</small>
                {v}
              </div>
            ))}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export function Read({ action }: { action: () => Promise<void> }) {
  return (
    <form
      action={async () => {
        try {
          await action();
          toast.success("Notificações lidas");
        } catch {
          toast.error("Erro ao atualizar");
        }
      }}
    >
      <Button>
        <CheckCheck size={17} />
        Marcar como lidas
      </Button>
    </form>
  );
}
