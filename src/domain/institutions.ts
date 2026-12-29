import { z } from "zod";

// Receita Federal, Manual de Cálculo do DV do CNPJ Alfanumérico.
// https://www.gov.br/receitafederal/pt-br/centrais-de-conteudo/publicacoes/documentos-tecnicos/cnpj/manual-dv-cnpj.pdf
function validCnpj(value: string) {
  if (!/^[A-Z0-9]{12}\d{2}$/.test(value) || /^(\d)\1+$/.test(value))
    return false;
  for (const length of [12, 13]) {
    let sum = 0;
    for (let i = 0; i < length; i++) {
      const weight = 2 + ((length - 1 - i) % 8);
      sum += (value.charCodeAt(i) - 48) * weight;
    }
    const remainder = sum % 11;
    if (Number(value[length]) !== (remainder < 2 ? 0 : 11 - remainder))
      return false;
  }
  return true;
}

export const cnpj = z
  .string()
  .trim()
  .max(18)
  .transform((input) => input.toUpperCase().replace(/[./-]/g, ""))
  .refine(
    validCnpj,
    "Confira os caracteres e os dígitos verificadores do CNPJ.",
  );

export const timezone = z
  .string()
  .trim()
  .max(80)
  .refine((zone) => {
    if (zone !== "UTC" && !zone.includes("/")) return false;
    try {
      new Intl.DateTimeFormat("pt-BR", { timeZone: zone });
      return true;
    } catch {
      return false;
    }
  }, "Informe um fuso horário IANA válido.");

const domain = z
  .string()
  .max(253)
  .regex(
    /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/,
    "Use domínios completos, sem @, endereços de e-mail ou curingas.",
  );
export const domainList = z
  .string()
  .max(4096)
  .transform((raw) => [
    ...new Set(
      raw
        .trim()
        .toLowerCase()
        .split(/[\s,;]+/)
        .filter(Boolean),
    ),
  ])
  .pipe(z.array(domain).max(50));

export const logo = z
  .string()
  .trim()
  .max(1024)
  .refine((raw) => {
    if (raw === "") return true;
    try {
      const url = new URL(raw);
      return url.protocol === "https:" && !url.username && !url.password;
    } catch {
      return false;
    }
  }, "Informe um endereço HTTPS público para o logotipo.")
  .transform((url) => url || null);

const publicMail = new Set([
  "gmail.com",
  "googlemail.com",
  "hotmail.com",
  "hotmail.com.br",
  "live.com",
  "outlook.com",
  "outlook.com.br",
  "yahoo.com",
  "yahoo.com.br",
  "icloud.com",
  "uol.com.br",
  "bol.com.br",
  "terra.com.br",
  "proton.me",
  "protonmail.com",
]);
const email = z
  .string()
  .trim()
  .toLowerCase()
  .email("Confira o e-mail.")
  .max(254);
const name = z.string().trim().min(2).max(150);
const checked = z.literal("on").optional().transform(Boolean);

export const institutionSchema = z
  .object({
    name,
    shortName: z.string().trim().min(1).max(40),
    cnpj,
    contactEmail: email,
    phone: z
      .string()
      .trim()
      .max(25)
      .regex(/^\+?[\d ().-]+$/)
      .refine(
        (value) => /^\d{8,15}$/.test(value.replace(/\D/g, "")),
        "Confira o telefone com DDD.",
      ),
    address: z.string().trim().min(3).max(300),
    logoUrl: logo,
    color: z.string().regex(/^#[a-fA-F\d]{6}$/),
    timezone,
    domains: domainList,
    autoJoin: checked,
    verified: checked,
  })
  .superRefine((data, ctx) => {
    if (!data.autoJoin) return;
    if (!data.domains.length || data.domains.some((d) => publicMail.has(d)))
      ctx.addIssue({
        code: "custom",
        message:
          "O vínculo automático exige domínios institucionais exclusivos.",
      });
    if (!data.verified)
      ctx.addIssue({
        code: "custom",
        message:
          "Confirme a titularidade dos domínios para habilitar o vínculo automático.",
      });
  });

export const initialAdminSchema = z.object({
  adminName: name,
  adminEmail: email,
});

export const defaults = {
  defaultTimezone: "America/Sao_Paulo",
  defaultAdvanceDays: 30,
  defaultCancelMinutes: 60,
  defaultSimultaneousLimit: 1,
};

const integer = (min: number, max: number) =>
  z
    .string()
    .regex(/^\d+$/)
    .transform(Number)
    .pipe(z.number().int().min(min).max(max));
export const globalSchema = z.object({
  defaultTimezone: timezone,
  defaultAdvanceDays: integer(0, 3650),
  defaultCancelMinutes: integer(0, 525600),
  defaultSimultaneousLimit: integer(1, 10000),
});
