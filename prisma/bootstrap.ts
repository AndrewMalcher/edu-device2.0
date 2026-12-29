import "dotenv/config";
import {
  bootstrapInput,
  BootstrapError,
  provisionFirstAdmin,
} from "../src/application/bootstrap";
import { PrismaClient } from "@prisma/client";
const db = new PrismaClient({ datasourceUrl: process.env.DIRECT_URL });

async function run() {
  const account = bootstrapInput(process.env);
  await db.$transaction((tx) => provisionFirstAdmin(tx, account), {
    isolationLevel: "ReadCommitted",
  });
  console.log(
    "Superadministrador cadastrado. Remova as variáveis de cadastro inicial e entre com Google.",
  );
}

run()
  .catch((error: unknown) => {
    console.error(
      error instanceof BootstrapError
        ? error.message
        : "Não foi possível concluir o cadastro. Confira o banco de dados e as migrações.",
    );
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
