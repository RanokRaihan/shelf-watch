-- AlterEnum
ALTER TYPE "PullAction" ADD VALUE 'DELETED';

-- AlterEnum
ALTER TYPE "PullStatus" ADD VALUE 'DELETED';

-- AlterEnum
BEGIN;
CREATE TYPE "Role_new" AS ENUM ('MANAGER', 'ASSOCIATE');
ALTER TABLE "public"."User" ALTER COLUMN "role" DROP DEFAULT;
ALTER TABLE "User" ALTER COLUMN "role" TYPE "Role_new" USING ("role"::text::"Role_new");
ALTER TYPE "Role" RENAME TO "Role_old";
ALTER TYPE "Role_new" RENAME TO "Role";
DROP TYPE "public"."Role_old";
ALTER TABLE "User" ALTER COLUMN "role" SET DEFAULT 'ASSOCIATE';
COMMIT;

-- AlterTable
ALTER TABLE "PullItem" ADD COLUMN     "pulledQuantity" INTEGER;
