import "dotenv/config"; import {inventorySeed} from "./inventory-seed"
import { DateTime } from "luxon";
import { PrismaClient } from "@prisma/client";
const db = new PrismaClient({ datasourceUrl: process.env.DIRECT_URL });
async function run() {
  const url = new URL(process.env.DIRECT_URL!);
  if (
    process.env.NODE_ENV === "production" ||
    url.hostname !== "127.0.0.1" ||
    !/^\/edudevice(_e2e_[a-f0-9]{16})?$/.test(url.pathname) ||
    process.env.ALLOW_LOCAL_SEED !== "1"
  )
    throw Error("Seed exclusivo para o banco local");
  await inventorySeed(db);const organizationId = "escola-local",
    timezone = "America/Manaus";
  if (await db.organization.findUnique({ where: { id: organizationId } }))
    return;
  await db.$transaction(
    async (tx) => {
      await tx.organization.create({
        data: {
          id: organizationId,
          name: "Colégio Horizonte",
          organizationsettings: {
            create: {
              timezone,
              advanceDays: 30,
              cancelMinutes: 60,
              simultaneousLimit: 2,
            },
          },
        },
      });
      const people = [];
      for (const [i, name] of [
        "André Oliveira",
        "Mariana Costa",
        "Rafael Lima",
        "Camila Rocha",
        "Bruno Alves",
        "Ana Martins",
      ].entries()) {
        const user = await tx.user.create({
          data: { name, email: (i || "admin") + "@edu.test" },
        });
        people.push(
          await tx.organizationMembership.create({
            data: {
              organizationId,
              userId: user.id,
              role: i ? "TEACHER" : "ADMIN",
            },
          }),
        );
      }
      const building = await tx.building.create({
        data: { organizationId, code:"A",name: "Bloco A" },
      });
      const rooms = [],
        types = [];
      for (const [i, name] of [
        "Chromebook",
        "iPad",
        "Projetor",
        "Notebook",
      ].entries()) {
        rooms.push(
          await tx.room.create({
            data: {
              organizationId,
              buildingId: building.id,
              name: "Sala " + (101 + i), code: "A-"+(101+i),
            },
          }),
        );
        const type = await tx.resourceType.create({
          data: { organizationId, name },
        });
        types.push(type);
        await tx.device.createMany({
          data: Array.from({ length: [60, 40, 12, 28][i] }, (_, j) => ({
            organizationId,
            typeId: type.id,
            name:name+" "+(j+1),condition:"GOOD" as const,code: "ED-" + i + String(j + 1).padStart(3, "0"),
            status: j < 2 ? ("MAINTENANCE" as const) : ("AVAILABLE" as const),
          })),
        });
      }
      const today = DateTime.now().setZone(timezone).startOf("day");
      for (let day = -59; day <= 7; day++) {
        const date = today.plus({ days: day });
        const count = [4, 7, 5, 9, 7, 10, 6, 8, 4, 6, 9, 11, 7][
          (day + 65) % 13
        ];
        for (let i = 0; i < count; i++) {
          const start = date.plus({ hours: 8 + i }),
            end = start.plus({ minutes: 50 });
          const schedule = await tx.schedule.create({
            data: {
              organizationId,
              weekday: start.weekday,
              startMinute: start.hour * 60,
              durationMinutes: 50,
              shift: start.hour < 12 ? "Manhã" : "Tarde",
            },
          });
          const k = (day + 60 + i) % 4;
          const b = await tx.booking.create({
            data: {
              organizationId,
              teacherId: people[1 + ((day + 60 + i) % 5)].id,
              roomId: rooms[i % 4].id,
              scheduleId: schedule.id,
              start: start.toJSDate(),
              end: end.toJSDate(),
              subject: ["Matemática", "História", "Ciências", "Geografia"][
                i % 4
              ],
              purpose: "Aula prática",
              status:
                end.toMillis() < Date.now()
                  ? "COMPLETED"
                  : i % 3
                    ? "CONFIRMED"
                    : "PENDING",
            },
          });
          await tx.bookingItem.create({
            data: {
              organizationId,
              bookingId: b.id,
              typeId: types[k].id,
              quantity: [24, 18, 1, 12][k],
            },
          });
        }
      }
      await tx.notification.create({
        data: {
          organizationId,
          recipientId: people[0].id,
          message: "Seu acesso administrativo foi ativado.",
        },
      });
    },
    { timeout: 60000 },
  );
}
run().finally(() => db.$disconnect());
