-- Several search keys per provider (from different accounts), in the user's order, with auto-switch
DROP INDEX "api_keys_user_id_provider_key";
CREATE INDEX "api_keys_user_id_provider_idx" ON "api_keys"("user_id", "provider");

ALTER TABLE "api_keys" ADD COLUMN "label" TEXT NOT NULL DEFAULT '',
ADD COLUMN "enabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "priority" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "exhausted_until" TIMESTAMP(3),
ADD COLUMN "last_error" TEXT,
ADD COLUMN "last_error_at" TIMESTAMP(3);

-- Searches per key per day
CREATE TABLE "key_usage" (
    "key_id" INTEGER NOT NULL,
    "day" DATE NOT NULL,
    "requests" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "key_usage_pkey" PRIMARY KEY ("key_id","day")
);
ALTER TABLE "key_usage" ADD CONSTRAINT "key_usage_key_id_fkey" FOREIGN KEY ("key_id") REFERENCES "api_keys"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Until now a user had one key per provider, so its usage so far is that provider's usage
INSERT INTO "key_usage" ("key_id", "day", "requests")
SELECT k."id", a."day", a."requests"
FROM "api_keys" k JOIN "api_usage" a ON a."user_id" = k."user_id" AND a."provider" = k."provider"
WHERE k."provider" IN ('tavily', 'brave');

-- Tavily first, as the bot did before
UPDATE "api_keys" SET "priority" = CASE "provider" WHEN 'tavily' THEN 0 WHEN 'brave' THEN 1 ELSE 0 END;

-- Where to look for hiring posts (LinkedIn as before; X, Instagram, Telegram, Facebook when chosen)
ALTER TABLE "profiles" ADD COLUMN "posts_sites" TEXT[] DEFAULT ARRAY['linkedin']::TEXT[];
