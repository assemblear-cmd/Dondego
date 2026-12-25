-- CreateTable
CREATE TABLE "RateLimitBucket" (
    "id" TEXT NOT NULL,
    "tokens" DOUBLE PRECISION NOT NULL,
    "allowed" BOOLEAN NOT NULL,
    "updatedAtMs" BIGINT NOT NULL,

    CONSTRAINT "RateLimitBucket_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RateLimitBucket_updatedAtMs_idx" ON "RateLimitBucket"("updatedAtMs");

-- The site reaches this table as its owner; with row level security on and no
-- policies, no other role can read or write it.
ALTER TABLE "RateLimitBucket" ENABLE ROW LEVEL SECURITY;
