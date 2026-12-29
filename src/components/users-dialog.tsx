"use client";

import { useHydrated } from "./use-hydrated";
import { Dialog } from "radix-ui";
import { Pencil, UserPlus, X } from "lucide-react";
import { Button } from "./ui/button";

export function UsersDialog({
  title,
  description,
  edit = false,
  children,
}: {
  title: string;
  description: string;
  edit?: boolean;
  children: React.ReactNode;
}) {
  const ready = useHydrated();
  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>
        {edit ? (
          <Button
            disabled={!ready}
            variant="outline"
            className="px-3 py-2 text-xs"
            aria-label={"Editar acesso de " + description}
          >
            <Pencil size={14} />
            Editar
          </Button>
        ) : (
          <Button disabled={!ready}>
            <UserPlus size={17} />
            {title}
          </Button>
        )}
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/35 z-30" />
        <Dialog.Content className="card fixed z-40 top-1/2 left-1/2 -translate-1/2 w-[min(92vw,460px)] max-h-[90dvh] overflow-auto">
          <Dialog.Title className="pr-10">{title}</Dialog.Title>
          <Dialog.Description className="mb-5 wrap-anywhere">
            {description}
          </Dialog.Description>
          <Dialog.Close asChild>
            <Button
              disabled={!ready}
              variant="icon"
              className="absolute top-4 right-4"
              aria-label="Fechar"
            >
              <X size={17} />
            </Button>
          </Dialog.Close>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
