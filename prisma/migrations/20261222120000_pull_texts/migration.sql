-- CreateEnum
CREATE TYPE "TextMessageStatus" AS ENUM ('PENDING', 'SENT', 'FAILED', 'SKIPPED_LIMIT', 'OPTED_OUT');

-- AlterTable
ALTER TABLE "Store" ADD COLUMN     "pullTextMinute" INTEGER;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "pullTexts" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "TextMessage" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "status" "TextMessageStatus" NOT NULL,
    "segments" INTEGER NOT NULL DEFAULT 0,
    "twilioSid" TEXT,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TextMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TextMessage_createdAt_idx" ON "TextMessage"("createdAt");

-- CreateIndex
CREATE INDEX "TextMessage_storeId_createdAt_idx" ON "TextMessage"("storeId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "TextMessage_userId_day_key" ON "TextMessage"("userId", "day");

-- AddForeignKey
ALTER TABLE "TextMessage" ADD CONSTRAINT "TextMessage_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TextMessage" ADD CONSTRAINT "TextMessage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

