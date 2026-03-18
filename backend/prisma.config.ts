import path from "node:path";

/** @type {import('prisma').PrismaConfig} */
export default {
  earlyAccess: true,
  schema: path.join("prisma", "schema.prisma"),
};
