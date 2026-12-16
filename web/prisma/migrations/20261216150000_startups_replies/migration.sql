-- Startups that hire remotely (jobbot/startups.py): their job board, and the email on their own website
CREATE TABLE "startups" (
    "id" SERIAL NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "website" TEXT NOT NULL,
    "one_liner" TEXT NOT NULL DEFAULT '',
    "description" TEXT NOT NULL DEFAULT '',
    "tags" TEXT[],
    "regions" TEXT[],
    "team_size" INTEGER NOT NULL DEFAULT 0,
    "batch" TEXT NOT NULL DEFAULT '',
    "ats" TEXT NOT NULL DEFAULT '',
    "board" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL DEFAULT '',
    "email_page" TEXT NOT NULL DEFAULT '',
    "open_jobs" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "listed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "checked_at" TIMESTAMP(3),
    CONSTRAINT "startups_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "startups_slug_key" ON "startups"("slug");

-- Startups suggested to a user to write to. The user sends each email themselves.
CREATE TABLE "user_startups" (
    "id" SERIAL NOT NULL,
    "user_id" TEXT NOT NULL,
    "startup_id" INTEGER NOT NULL,
    "score" INTEGER NOT NULL,
    "reason" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'suggested',
    "emailed_at" TIMESTAMP(3),
    "emailed_to" TEXT,
    "replied_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "user_startups_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "user_startups_user_id_startup_id_key" ON "user_startups"("user_id", "startup_id");
ALTER TABLE "user_startups" ADD CONSTRAINT "user_startups_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_startups" ADD CONSTRAINT "user_startups_startup_id_fkey" FOREIGN KEY ("startup_id") REFERENCES "startups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- When a company answered an email, to compare the sources
ALTER TABLE "user_jobs" ADD COLUMN "replied_at" TIMESTAMP(3);

ALTER TABLE "mail_settings" ADD COLUMN "founder_subject" TEXT;
ALTER TABLE "mail_settings" ADD COLUMN "founder_body" TEXT;
