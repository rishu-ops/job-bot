-- Remote jobs at companies abroad (jobbot/abroad.py)
ALTER TABLE "profiles" ADD COLUMN "abroad_remote" BOOLEAN NOT NULL DEFAULT false;

-- '' = a normal job; open / unclear / closed = abroad, and whether people in India can apply
ALTER TABLE "jobs" ADD COLUMN "abroad" TEXT NOT NULL DEFAULT '';

-- Jobs abroad get their own email and their own auto-send switch
ALTER TABLE "mail_settings" ADD COLUMN "abroad_subject" TEXT;
ALTER TABLE "mail_settings" ADD COLUMN "abroad_body" TEXT;
ALTER TABLE "mail_settings" ADD COLUMN "auto_send_abroad" BOOLEAN NOT NULL DEFAULT false;
