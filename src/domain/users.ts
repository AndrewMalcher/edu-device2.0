import { z } from "zod";

// SUPER_ADMIN is granted independently of the membership and cannot be submitted.
export const assignableRoles = ["TEACHER", "IT_OPERATOR", "ADMIN"] as const;
export const memberStatuses = [
  "ACTIVE",
  "PENDING",
  "INACTIVE",
  "BLOCKED",
] as const;

const id = z.string().trim().min(1).max(80);
const organization = { organizationId: id };
const access = { role: z.enum(assignableRoles) };
const edit = { ...organization, membershipId: id };
export const accessChange = z.discriminatedUnion("operation", [
  z.object({
    ...organization,
    ...access,
    operation: z.literal("invite"),
    name: z
      .string()
      .trim()
      .min(2)
      .max(120)
      .regex(/^[^\p{Cc}]+$/u),
    email: z.string().trim().toLowerCase().max(254).email(),
  }),
  z.object({
    ...edit,
    ...access,
    operation: z.literal("edit"),
    status: z.enum(memberStatuses),
    version: z.iso.datetime(),
  }),
  z.object({ ...edit, operation: z.literal("resend") }),
]);

export const userFilters = z.object({
  q: z.string().trim().max(120).catch(""),
  tenant: id.catch(""),
  role: z.enum(assignableRoles).optional().catch(undefined),
  status: z.enum(memberStatuses).optional().catch(undefined),
  sort: z
    .enum([
      "name",
      "email",
      "organization",
      "role",
      "status",
      "lastLoginAt",
      "createdAt",
    ])
    .catch("name"),
  direction: z.enum(["asc", "desc"]).catch("asc"),
  p: z.coerce.number().int().positive().max(100000).catch(1),
});

export type UserFilters = z.infer<typeof userFilters>;
