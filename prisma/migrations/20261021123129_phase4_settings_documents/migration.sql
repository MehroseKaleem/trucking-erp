-- AlterTable
ALTER TABLE "Company" ADD COLUMN     "defaultPaymentTerms" INTEGER NOT NULL DEFAULT 30,
ADD COLUMN     "email" TEXT,
ADD COLUMN     "hosMaxHours" INTEGER NOT NULL DEFAULT 11,
ADD COLUMN     "hosPlanningMph" INTEGER NOT NULL DEFAULT 55;

-- AlterTable
ALTER TABLE "Document" ADD COLUMN     "fileName" TEXT,
ADD COLUMN     "fileSize" INTEGER,
ADD COLUMN     "mimeType" TEXT,
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "uploadedById" TEXT;
