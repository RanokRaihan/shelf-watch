-- CreateEnum
CREATE TYPE "TextMessageKind" AS ENUM ('PULL_TEXT', 'PHONE_CODE');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "verifiedPhone" TEXT;

-- AlterTable
ALTER TABLE "TextMessage" ADD COLUMN     "kind" "TextMessageKind" NOT NULL DEFAULT 'PULL_TEXT',
ALTER COLUMN "day" DROP NOT NULL;

-- CreateTable
CREATE TABLE "PhoneVerification" (
    "userId" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PhoneVerification_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "PullTextConsent" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "wording" TEXT NOT NULL,
    "agreedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PullTextConsent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PullTextConsent_userId_agreedAt_idx" ON "PullTextConsent"("userId", "agreedAt");

-- AddForeignKey
ALTER TABLE "PhoneVerification" ADD CONSTRAINT "PhoneVerification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PullTextConsent" ADD CONSTRAINT "PullTextConsent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Everyone starts off: only the person can turn on their own texts now.
UPDATE "User" SET "pullTexts" = false WHERE "pullTexts";
