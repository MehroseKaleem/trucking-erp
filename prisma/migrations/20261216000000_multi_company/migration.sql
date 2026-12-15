-- DropIndex
DROP INDEX "Dispatcher_email_key";

-- DropIndex
DROP INDEX "FuelImport_fingerprint_key";

-- DropIndex
DROP INDEX "InsurancePolicy_policyNumber_key";

-- DropIndex
DROP INDEX "Invoice_number_key";

-- DropIndex
DROP INDEX "ListItem_kind_code_key";

-- DropIndex
DROP INDEX "Load_loadNumber_key";

-- DropIndex
DROP INDEX "PayPeriod_weekStart_key";

-- DropIndex
DROP INDEX "PayStatement_number_key";

-- DropIndex
DROP INDEX "Trailer_unitNumber_key";

-- DropIndex
DROP INDEX "Trailer_vin_key";

-- DropIndex
DROP INDEX "Truck_unitNumber_key";

-- DropIndex
DROP INDEX "Truck_vin_key";

-- AlterTable
ALTER TABLE "Advance" ADD COLUMN     "companyId" TEXT;

-- AlterTable
ALTER TABLE "ApplicationLink" ADD COLUMN     "companyId" TEXT;

-- AlterTable
ALTER TABLE "AuditLog" ADD COLUMN     "companyId" TEXT;

-- AlterTable
ALTER TABLE "CheckResolution" ADD COLUMN     "companyId" TEXT;

-- AlterTable
ALTER TABLE "Customer" ADD COLUMN     "companyId" TEXT;

-- AlterTable
ALTER TABLE "Dispatcher" ADD COLUMN     "companyId" TEXT;

-- AlterTable
ALTER TABLE "Document" ADD COLUMN     "companyId" TEXT;

-- AlterTable
ALTER TABLE "Driver" ADD COLUMN     "companyId" TEXT;

-- AlterTable
ALTER TABLE "DriverApplication" ADD COLUMN     "companyId" TEXT;

-- AlterTable
ALTER TABLE "Expense" ADD COLUMN     "companyId" TEXT;

-- AlterTable
ALTER TABLE "FuelImport" ADD COLUMN     "companyId" TEXT;

-- AlterTable
ALTER TABLE "FuelPurchase" ADD COLUMN     "companyId" TEXT;

-- AlterTable
ALTER TABLE "HiringForm" ADD COLUMN     "companyId" TEXT;

-- AlterTable
ALTER TABLE "Incident" ADD COLUMN     "companyId" TEXT;

-- AlterTable
ALTER TABLE "InsurancePolicy" ADD COLUMN     "companyId" TEXT;

-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "companyId" TEXT;

-- AlterTable
ALTER TABLE "Letter" ADD COLUMN     "companyId" TEXT;

-- AlterTable
ALTER TABLE "LetterTemplate" ADD COLUMN     "companyId" TEXT;

-- AlterTable
ALTER TABLE "ListItem" ADD COLUMN     "companyId" TEXT;

-- AlterTable
ALTER TABLE "Load" ADD COLUMN     "companyId" TEXT,
ALTER COLUMN "oldLoadNumbers" DROP DEFAULT;

-- AlterTable
ALTER TABLE "MaintenanceRecord" ADD COLUMN     "companyId" TEXT;

-- AlterTable
ALTER TABLE "Owner" ADD COLUMN     "companyId" TEXT;

-- AlterTable
ALTER TABLE "OwnerShare" ADD COLUMN     "companyId" TEXT;

-- AlterTable
ALTER TABLE "PaperCheck" ADD COLUMN     "companyId" TEXT;

-- AlterTable
ALTER TABLE "PayPeriod" ADD COLUMN     "companyId" TEXT;

-- AlterTable
ALTER TABLE "PayStatement" ADD COLUMN     "companyId" TEXT;

-- AlterTable
ALTER TABLE "RecurringExpense" ADD COLUMN     "companyId" TEXT;

-- AlterTable
ALTER TABLE "Settlement" ADD COLUMN     "companyId" TEXT;

-- AlterTable
ALTER TABLE "Task" ADD COLUMN     "companyId" TEXT;

-- AlterTable
ALTER TABLE "TeamMember" ADD COLUMN     "companyId" TEXT;

-- AlterTable
ALTER TABLE "TimeOffRequest" ADD COLUMN     "companyId" TEXT;

-- AlterTable
ALTER TABLE "TireRecord" ADD COLUMN     "companyId" TEXT;

-- AlterTable
ALTER TABLE "Trailer" ADD COLUMN     "companyId" TEXT;

-- AlterTable
ALTER TABLE "Truck" ADD COLUMN     "companyId" TEXT;

-- AlterTable
ALTER TABLE "TruckPair" ADD COLUMN     "companyId" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "companyId" TEXT;

-- CreateIndex
CREATE INDEX "Advance_companyId_idx" ON "Advance"("companyId");

-- CreateIndex
CREATE INDEX "ApplicationLink_companyId_idx" ON "ApplicationLink"("companyId");

-- CreateIndex
CREATE INDEX "AuditLog_companyId_idx" ON "AuditLog"("companyId");

-- CreateIndex
CREATE INDEX "CheckResolution_companyId_idx" ON "CheckResolution"("companyId");

-- CreateIndex
CREATE INDEX "Customer_companyId_idx" ON "Customer"("companyId");

-- CreateIndex
CREATE INDEX "Dispatcher_companyId_idx" ON "Dispatcher"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "Dispatcher_companyId_email_key" ON "Dispatcher"("companyId", "email");

-- CreateIndex
CREATE INDEX "Document_companyId_idx" ON "Document"("companyId");

-- CreateIndex
CREATE INDEX "Driver_companyId_idx" ON "Driver"("companyId");

-- CreateIndex
CREATE INDEX "DriverApplication_companyId_idx" ON "DriverApplication"("companyId");

-- CreateIndex
CREATE INDEX "Expense_companyId_idx" ON "Expense"("companyId");

-- CreateIndex
CREATE INDEX "FuelImport_companyId_idx" ON "FuelImport"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "FuelImport_companyId_fingerprint_key" ON "FuelImport"("companyId", "fingerprint");

-- CreateIndex
CREATE INDEX "FuelPurchase_companyId_idx" ON "FuelPurchase"("companyId");

-- CreateIndex
CREATE INDEX "HiringForm_companyId_idx" ON "HiringForm"("companyId");

-- CreateIndex
CREATE INDEX "Incident_companyId_idx" ON "Incident"("companyId");

-- CreateIndex
CREATE INDEX "InsurancePolicy_companyId_idx" ON "InsurancePolicy"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "InsurancePolicy_companyId_policyNumber_key" ON "InsurancePolicy"("companyId", "policyNumber");

-- CreateIndex
CREATE INDEX "Invoice_companyId_idx" ON "Invoice"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_companyId_number_key" ON "Invoice"("companyId", "number");

-- CreateIndex
CREATE INDEX "Letter_companyId_idx" ON "Letter"("companyId");

-- CreateIndex
CREATE INDEX "LetterTemplate_companyId_idx" ON "LetterTemplate"("companyId");

-- CreateIndex
CREATE INDEX "ListItem_companyId_idx" ON "ListItem"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "ListItem_companyId_kind_code_key" ON "ListItem"("companyId", "kind", "code");

-- CreateIndex
CREATE INDEX "Load_companyId_idx" ON "Load"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "Load_companyId_loadNumber_key" ON "Load"("companyId", "loadNumber");

-- CreateIndex
CREATE INDEX "MaintenanceRecord_companyId_idx" ON "MaintenanceRecord"("companyId");

-- CreateIndex
CREATE INDEX "Owner_companyId_idx" ON "Owner"("companyId");

-- CreateIndex
CREATE INDEX "OwnerShare_companyId_idx" ON "OwnerShare"("companyId");

-- CreateIndex
CREATE INDEX "PaperCheck_companyId_idx" ON "PaperCheck"("companyId");

-- CreateIndex
CREATE INDEX "PayPeriod_companyId_idx" ON "PayPeriod"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "PayPeriod_companyId_weekStart_key" ON "PayPeriod"("companyId", "weekStart");

-- CreateIndex
CREATE INDEX "PayStatement_companyId_idx" ON "PayStatement"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "PayStatement_companyId_number_key" ON "PayStatement"("companyId", "number");

-- CreateIndex
CREATE INDEX "RecurringExpense_companyId_idx" ON "RecurringExpense"("companyId");

-- CreateIndex
CREATE INDEX "Settlement_companyId_idx" ON "Settlement"("companyId");

-- CreateIndex
CREATE INDEX "Task_companyId_idx" ON "Task"("companyId");

-- CreateIndex
CREATE INDEX "TeamMember_companyId_idx" ON "TeamMember"("companyId");

-- CreateIndex
CREATE INDEX "TimeOffRequest_companyId_idx" ON "TimeOffRequest"("companyId");

-- CreateIndex
CREATE INDEX "TireRecord_companyId_idx" ON "TireRecord"("companyId");

-- CreateIndex
CREATE INDEX "Trailer_companyId_idx" ON "Trailer"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "Trailer_companyId_unitNumber_key" ON "Trailer"("companyId", "unitNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Trailer_companyId_vin_key" ON "Trailer"("companyId", "vin");

-- CreateIndex
CREATE INDEX "Truck_companyId_idx" ON "Truck"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "Truck_companyId_unitNumber_key" ON "Truck"("companyId", "unitNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Truck_companyId_vin_key" ON "Truck"("companyId", "vin");

-- CreateIndex
CREATE INDEX "TruckPair_companyId_idx" ON "TruckPair"("companyId");

-- CreateIndex
CREATE INDEX "User_companyId_idx" ON "User"("companyId");

-- Every existing record belongs to the company already in the system.
UPDATE "User" SET "companyId" = (SELECT id FROM "Company" ORDER BY "createdAt" LIMIT 1) WHERE "companyId" IS NULL;
UPDATE "AuditLog" SET "companyId" = (SELECT id FROM "Company" ORDER BY "createdAt" LIMIT 1) WHERE "companyId" IS NULL;
UPDATE "Dispatcher" SET "companyId" = (SELECT id FROM "Company" ORDER BY "createdAt" LIMIT 1) WHERE "companyId" IS NULL;
UPDATE "Driver" SET "companyId" = (SELECT id FROM "Company" ORDER BY "createdAt" LIMIT 1) WHERE "companyId" IS NULL;
UPDATE "Truck" SET "companyId" = (SELECT id FROM "Company" ORDER BY "createdAt" LIMIT 1) WHERE "companyId" IS NULL;
UPDATE "TruckPair" SET "companyId" = (SELECT id FROM "Company" ORDER BY "createdAt" LIMIT 1) WHERE "companyId" IS NULL;
UPDATE "Trailer" SET "companyId" = (SELECT id FROM "Company" ORDER BY "createdAt" LIMIT 1) WHERE "companyId" IS NULL;
UPDATE "Customer" SET "companyId" = (SELECT id FROM "Company" ORDER BY "createdAt" LIMIT 1) WHERE "companyId" IS NULL;
UPDATE "Load" SET "companyId" = (SELECT id FROM "Company" ORDER BY "createdAt" LIMIT 1) WHERE "companyId" IS NULL;
UPDATE "Settlement" SET "companyId" = (SELECT id FROM "Company" ORDER BY "createdAt" LIMIT 1) WHERE "companyId" IS NULL;
UPDATE "PayStatement" SET "companyId" = (SELECT id FROM "Company" ORDER BY "createdAt" LIMIT 1) WHERE "companyId" IS NULL;
UPDATE "TeamMember" SET "companyId" = (SELECT id FROM "Company" ORDER BY "createdAt" LIMIT 1) WHERE "companyId" IS NULL;
UPDATE "Advance" SET "companyId" = (SELECT id FROM "Company" ORDER BY "createdAt" LIMIT 1) WHERE "companyId" IS NULL;
UPDATE "PayPeriod" SET "companyId" = (SELECT id FROM "Company" ORDER BY "createdAt" LIMIT 1) WHERE "companyId" IS NULL;
UPDATE "Owner" SET "companyId" = (SELECT id FROM "Company" ORDER BY "createdAt" LIMIT 1) WHERE "companyId" IS NULL;
UPDATE "OwnerShare" SET "companyId" = (SELECT id FROM "Company" ORDER BY "createdAt" LIMIT 1) WHERE "companyId" IS NULL;
UPDATE "InsurancePolicy" SET "companyId" = (SELECT id FROM "Company" ORDER BY "createdAt" LIMIT 1) WHERE "companyId" IS NULL;
UPDATE "Invoice" SET "companyId" = (SELECT id FROM "Company" ORDER BY "createdAt" LIMIT 1) WHERE "companyId" IS NULL;
UPDATE "Expense" SET "companyId" = (SELECT id FROM "Company" ORDER BY "createdAt" LIMIT 1) WHERE "companyId" IS NULL;
UPDATE "RecurringExpense" SET "companyId" = (SELECT id FROM "Company" ORDER BY "createdAt" LIMIT 1) WHERE "companyId" IS NULL;
UPDATE "FuelPurchase" SET "companyId" = (SELECT id FROM "Company" ORDER BY "createdAt" LIMIT 1) WHERE "companyId" IS NULL;
UPDATE "FuelImport" SET "companyId" = (SELECT id FROM "Company" ORDER BY "createdAt" LIMIT 1) WHERE "companyId" IS NULL;
UPDATE "MaintenanceRecord" SET "companyId" = (SELECT id FROM "Company" ORDER BY "createdAt" LIMIT 1) WHERE "companyId" IS NULL;
UPDATE "Document" SET "companyId" = (SELECT id FROM "Company" ORDER BY "createdAt" LIMIT 1) WHERE "companyId" IS NULL;
UPDATE "ListItem" SET "companyId" = (SELECT id FROM "Company" ORDER BY "createdAt" LIMIT 1) WHERE "companyId" IS NULL;
UPDATE "Task" SET "companyId" = (SELECT id FROM "Company" ORDER BY "createdAt" LIMIT 1) WHERE "companyId" IS NULL;
UPDATE "CheckResolution" SET "companyId" = (SELECT id FROM "Company" ORDER BY "createdAt" LIMIT 1) WHERE "companyId" IS NULL;
UPDATE "PaperCheck" SET "companyId" = (SELECT id FROM "Company" ORDER BY "createdAt" LIMIT 1) WHERE "companyId" IS NULL;
UPDATE "TimeOffRequest" SET "companyId" = (SELECT id FROM "Company" ORDER BY "createdAt" LIMIT 1) WHERE "companyId" IS NULL;
UPDATE "LetterTemplate" SET "companyId" = (SELECT id FROM "Company" ORDER BY "createdAt" LIMIT 1) WHERE "companyId" IS NULL;
UPDATE "Letter" SET "companyId" = (SELECT id FROM "Company" ORDER BY "createdAt" LIMIT 1) WHERE "companyId" IS NULL;
UPDATE "DriverApplication" SET "companyId" = (SELECT id FROM "Company" ORDER BY "createdAt" LIMIT 1) WHERE "companyId" IS NULL;
UPDATE "ApplicationLink" SET "companyId" = (SELECT id FROM "Company" ORDER BY "createdAt" LIMIT 1) WHERE "companyId" IS NULL;
UPDATE "HiringForm" SET "companyId" = (SELECT id FROM "Company" ORDER BY "createdAt" LIMIT 1) WHERE "companyId" IS NULL;
UPDATE "TireRecord" SET "companyId" = (SELECT id FROM "Company" ORDER BY "createdAt" LIMIT 1) WHERE "companyId" IS NULL;
UPDATE "Incident" SET "companyId" = (SELECT id FROM "Company" ORDER BY "createdAt" LIMIT 1) WHERE "companyId" IS NULL;
