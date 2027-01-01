-- CreateTable
CREATE TABLE "StoryDraft" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "account" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3),
    "imageUrl" TEXT NOT NULL,
    "plainImageUrl" TEXT NOT NULL,
    "linkUrl" TEXT NOT NULL,
    "linkText" TEXT NOT NULL,
    "linkTop" INTEGER NOT NULL,
    "rehearsal" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'waiting',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "leaseUntil" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "sharedAt" TIMESTAMP(3),
    "postedBy" TEXT,
    "error" TEXT,
    "screen" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StoryDraft_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoryPhone" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "StoryPhone_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StoryDraft_status_expiresAt_idx" ON "StoryDraft"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "StoryDraft_source_sourceId_idx" ON "StoryDraft"("source", "sourceId");

-- CreateIndex
CREATE INDEX "StoryDraft_createdAt_idx" ON "StoryDraft"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "StoryPhone_tokenHash_key" ON "StoryPhone"("tokenHash");


-- The site reaches these tables as their owner; with row level security on and
-- no policies, no other role can read or write them.
ALTER TABLE "StoryDraft" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "StoryPhone" ENABLE ROW LEVEL SECURITY;
