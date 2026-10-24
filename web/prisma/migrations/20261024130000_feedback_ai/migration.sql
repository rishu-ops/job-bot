-- Feedback on a match (thumbs up / down with a reason), and what the smarter scoring found
ALTER TABLE "user_jobs" ADD COLUMN "feedback" TEXT,
ADD COLUMN "feedback_reason" TEXT,
ADD COLUMN "feedback_at" TIMESTAMP(3),
ADD COLUMN "similarity" DOUBLE PRECISION,
ADD COLUMN "ai_score" INTEGER,
ADD COLUMN "ai_verdict" JSONB;

-- The model an AI key uses, picked from what the key can reach when it's saved
ALTER TABLE "api_keys" ADD COLUMN "model" TEXT;
