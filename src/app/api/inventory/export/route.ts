import { sessionId } from "@/application/session";
import { denied, execute } from "@/application/secure";
import { exportData, transferScope } from "@/application/transfer";
import { writeFile } from "@/domain/transfer-files";
import type { Cells } from "@/domain/transfer";

export async function GET(request: Request) {
  const sid = await sessionId();
  if (!sid) {
    await denied(null, "Tentativa de exportação sem sessão", "Inventário");
    return new Response("Entre novamente.", { status: 401 });
  }
  const params = new URL(request.url).searchParams;
  const org = params.get("org");
  const format = params.get("format");
  const template = params.get("template") === "1";
  if (!org || org.length > 80 || (format !== "csv" && format !== "xlsx"))
    return new Response("Solicitação inválida.", { status: 400 });
  let records: Cells[] = [];
  const result = await execute(
    sid,
    org,
    "inventory.transfer",
    async (tx, ctx) => {
      transferScope(ctx);
      if (!template)
        records = await exportData(tx, ctx, Object.fromEntries(params), format);
    },
  );
  if (!result.ok) return new Response(result.message, { status: 403 });
  const name = (template ? "modelo" : "inventario") + "-edudevice." + format;
  return new Response(new Uint8Array(writeFile(format, records)), {
    headers: {
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": 'attachment; filename="' + name + '"',
      "Content-Type":
        format === "csv"
          ? "text/csv; charset=utf-8"
          : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    },
  });
}
