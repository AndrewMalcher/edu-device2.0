import { PrismaClient } from "@prisma/client";
const cache = globalThis as typeof globalThis & { edu?: PrismaClient };
export const db = cache.edu ?? new PrismaClient();
if (process.env.NODE_ENV !== "production") cache.edu = db;
