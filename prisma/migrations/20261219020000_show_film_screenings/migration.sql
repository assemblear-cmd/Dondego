-- AlterTable
ALTER TABLE "Show" ADD COLUMN "filmKey" TEXT,
ADD COLUMN "screenings" JSONB;

-- CreateIndex
CREATE INDEX "Show_filmKey_idx" ON "Show"("filmKey");
