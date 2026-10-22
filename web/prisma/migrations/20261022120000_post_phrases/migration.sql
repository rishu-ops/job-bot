-- AlterTable
ALTER TABLE "profiles" ADD COLUMN     "posts_cursor" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "posts_phrases" TEXT[] DEFAULT ARRAY[]::TEXT[],
ALTER COLUMN "posts_every_hours" SET DEFAULT 12;
