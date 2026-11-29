-- CreateEnum
CREATE TYPE "EditRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'DISMISSED');

-- CreateTable
CREATE TABLE "ProductEditRequest" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "gtin" TEXT NOT NULL,
    "requestedById" TEXT NOT NULL,
    "proposedName" TEXT,
    "note" TEXT,
    "status" "EditRequestStatus" NOT NULL DEFAULT 'PENDING',
    "resolvedById" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductEditRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProductEditRequest_storeId_status_idx" ON "ProductEditRequest"("storeId", "status");

-- AddForeignKey
ALTER TABLE "ProductEditRequest" ADD CONSTRAINT "ProductEditRequest_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductEditRequest" ADD CONSTRAINT "ProductEditRequest_gtin_fkey" FOREIGN KEY ("gtin") REFERENCES "Product"("gtin") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductEditRequest" ADD CONSTRAINT "ProductEditRequest_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductEditRequest" ADD CONSTRAINT "ProductEditRequest_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

