-- AlterTable
ALTER TABLE "user_jobs" ADD COLUMN     "emailed_at" TIMESTAMP(3),
ADD COLUMN     "emailed_to" TEXT;

-- CreateTable
CREATE TABLE "resume_files" (
    "user_id" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "uploaded_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "resume_files_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "mail_settings" (
    "user_id" TEXT NOT NULL,
    "from_name" TEXT NOT NULL DEFAULT '',
    "from_email" TEXT,
    "smtp_host" TEXT NOT NULL DEFAULT 'smtp.gmail.com',
    "smtp_port" INTEGER NOT NULL DEFAULT 465,
    "password_encrypted" TEXT,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "auto_send" BOOLEAN NOT NULL DEFAULT false,
    "auto_min_score" INTEGER NOT NULL DEFAULT 75,
    "daily_limit" INTEGER NOT NULL DEFAULT 10,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mail_settings_pkey" PRIMARY KEY ("user_id")
);

-- AddForeignKey
ALTER TABLE "resume_files" ADD CONSTRAINT "resume_files_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mail_settings" ADD CONSTRAINT "mail_settings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

