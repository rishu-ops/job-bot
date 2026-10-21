// Prisma CLI config. Env comes from the shared job-bot/.env (one level up).
import { config } from "dotenv";
import { defineConfig, env } from "prisma/config";

config({ path: "../.env" });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // Migrations need Neon's direct address; the pooled one breaks prepared statements and session settings
  datasource: { url: process.env.DATABASE_URL_UNPOOLED ?? env("DATABASE_URL") },
});
