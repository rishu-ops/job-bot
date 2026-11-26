-- Which kind of run: "search" or "digest", so the late GitHub schedule (a backup) can skip a run already done
ALTER TABLE "runs" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'search';
