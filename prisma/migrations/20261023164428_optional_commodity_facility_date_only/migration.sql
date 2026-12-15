-- AlterTable
ALTER TABLE "Load" ALTER COLUMN "commodity" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Stop" ADD COLUMN     "hasTime" BOOLEAN NOT NULL DEFAULT true,
ALTER COLUMN "facilityName" DROP NOT NULL;
