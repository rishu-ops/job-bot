-- AlterTable: the user's own placeholders for LinkedIn post phrases, e.g. {"level": ["junior", "fresher"]}
ALTER TABLE "profiles" ADD COLUMN "posts_vars" JSONB NOT NULL DEFAULT '{}';
