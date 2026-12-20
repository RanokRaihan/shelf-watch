-- CreateTable
CREATE TABLE "PinResetRequest" (
    "userId" TEXT NOT NULL,
    "pinHash" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "newDeviceTokenHash" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PinResetRequest_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE UNIQUE INDEX "PinResetRequest_newDeviceTokenHash_key" ON "PinResetRequest"("newDeviceTokenHash");

-- AddForeignKey
ALTER TABLE "PinResetRequest" ADD CONSTRAINT "PinResetRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

