"use client";
import { maxBytes } from "@/domain/transfer";

export function Upload() {
  return (
    <label className="block min-w-0">
      Planilha de equipamentos
      <input
        name="file"
        className="field file:mr-3 file:text-blue-600 file:font-medium file:cursor-pointer"
        type="file"
        accept=".csv,.xlsx"
        required
        onChange={(e) => {
          const input = e.currentTarget;
          const file = input.files?.[0];
          input.setCustomValidity(
            file && file.size > maxBytes
              ? "O arquivo deve ter até 768 KiB."
              : "",
          );
          if (file) input.reportValidity();
        }}
      />
    </label>
  );
}
