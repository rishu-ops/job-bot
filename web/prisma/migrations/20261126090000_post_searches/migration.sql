-- How each LinkedIn post search did (runs, posts found, new posts, new posts with an HR contact)
CREATE TABLE "post_searches" (
    "id" SERIAL NOT NULL,
    "user_id" TEXT NOT NULL,
    "query" TEXT NOT NULL,
    "runs" INTEGER NOT NULL DEFAULT 0,
    "found" INTEGER NOT NULL DEFAULT 0,
    "fresh" INTEGER NOT NULL DEFAULT 0,
    "contacts" INTEGER NOT NULL DEFAULT 0,
    "last_run_at" TIMESTAMP(3),

    CONSTRAINT "post_searches_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "post_searches_user_id_query_key" ON "post_searches"("user_id", "query");

ALTER TABLE "post_searches" ADD CONSTRAINT "post_searches_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
