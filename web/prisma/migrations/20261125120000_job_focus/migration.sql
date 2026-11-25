-- What the user wants found: "contact" = only jobs with an HR email or phone, "all" = every match
ALTER TABLE "profiles" ADD COLUMN "job_focus" TEXT NOT NULL DEFAULT 'all';
