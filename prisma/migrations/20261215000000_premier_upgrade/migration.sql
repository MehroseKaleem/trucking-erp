-- DropForeignKey
ALTER TABLE "FuelPurchase" DROP CONSTRAINT "FuelPurchase_truckId_fkey";

-- DropForeignKey
ALTER TABLE "PayStatement" DROP CONSTRAINT "PayStatement_driverId_fkey";

-- AlterTable
ALTER TABLE "Company" ADD COLUMN     "dispatcherPayLagDays" INTEGER NOT NULL DEFAULT 3,
ADD COLUMN     "driverPayLagDays" INTEGER NOT NULL DEFAULT 10,
ADD COLUMN     "expiredPaperPolicy" TEXT NOT NULL DEFAULT 'WARN',
ADD COLUMN     "hosEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "maxPayBps" INTEGER NOT NULL DEFAULT 5000,
ADD COLUMN     "minPayBps" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "reminderDays" TEXT NOT NULL DEFAULT '60,30,14,7,0',
ADD COLUMN     "taskAssignments" JSONB;

-- AlterTable
ALTER TABLE "Dispatcher" ADD COLUMN     "address" TEXT,
ADD COLUMN     "emergencyName" TEXT,
ADD COLUMN     "emergencyPhone" TEXT,
ADD COLUMN     "employmentStatus" TEXT NOT NULL DEFAULT 'ACTIVE',
ADD COLUMN     "endDate" DATE,
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "paymentMethod" TEXT,
ADD COLUMN     "startDate" DATE,
ADD COLUMN     "taxId" TEXT;

-- AlterTable
ALTER TABLE "Document" ADD COLUMN     "contentHash" TEXT,
ADD COLUMN     "docNumber" TEXT;

-- AlterTable
ALTER TABLE "Driver" ADD COLUMN     "address" TEXT,
ADD COLUMN     "emergencyName" TEXT,
ADD COLUMN     "emergencyPhone" TEXT,
ADD COLUMN     "employmentStatus" TEXT NOT NULL DEFAULT 'ACTIVE',
ADD COLUMN     "endDate" DATE,
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "paymentMethod" TEXT,
ADD COLUMN     "taxId" TEXT,
ALTER COLUMN "taxClass" SET DEFAULT 'C1099';

-- AlterTable
ALTER TABLE "Expense" ADD COLUMN     "loadId" TEXT,
ADD COLUMN     "periodKey" TEXT,
ADD COLUMN     "source" TEXT,
ADD COLUMN     "sourceId" TEXT,
ADD COLUMN     "trailerId" TEXT,
ALTER COLUMN "category" SET DATA TYPE TEXT USING "category"::text;

-- AlterTable
ALTER TABLE "FuelPurchase" ADD COLUMN     "cardLast4" TEXT,
ADD COLUMN     "description" TEXT,
ADD COLUMN     "expenseId" TEXT,
ADD COLUMN     "importId" TEXT,
ADD COLUMN     "kind" TEXT NOT NULL DEFAULT 'FUEL',
ADD COLUMN     "trailerId" TEXT,
ALTER COLUMN "truckId" DROP NOT NULL,
ALTER COLUMN "state" DROP NOT NULL,
ALTER COLUMN "gallonsTenths" DROP NOT NULL,
ALTER COLUMN "pricePerGalMils" DROP NOT NULL,
ALTER COLUMN "odometer" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "factorFeeCents" INTEGER,
ADD COLUMN     "factoredAt" TIMESTAMP(3),
ADD COLUMN     "kind" TEXT NOT NULL DEFAULT 'BROKER',
ADD COLUMN     "recipient" TEXT;

-- AlterTable
ALTER TABLE "Load" ADD COLUMN     "cargoHeightIn" INTEGER,
ADD COLUMN     "cargoLengthIn" INTEGER,
ADD COLUMN     "cargoWidthIn" INTEGER,
ADD COLUMN     "extrasCents" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "holding" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "needsLiftgate" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "oldLoadNumbers" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "rateConAmountCents" INTEGER,
ALTER COLUMN "equipmentType" DROP DEFAULT,
ALTER COLUMN "equipmentType" SET DATA TYPE TEXT USING "equipmentType"::text,
ALTER COLUMN "equipmentType" SET DEFAULT 'DRY_VAN';

-- AlterTable
ALTER TABLE "MaintenanceRecord" ADD COLUMN     "engineHours" INTEGER,
ADD COLUMN     "expenseId" TEXT;

-- AlterTable
ALTER TABLE "PayStatement" ADD COLUMN     "dispatcherId" TEXT,
ADD COLUMN     "finalPayment" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "payDate" DATE,
ADD COLUMN     "payeeType" TEXT NOT NULL DEFAULT 'DRIVER',
ADD COLUMN     "teamMemberId" TEXT,
ALTER COLUMN "driverId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Stop" ALTER COLUMN "appointmentAt" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Trailer" ADD COLUMN     "reeferEngineHours" INTEGER,
ADD COLUMN     "reeferLastServiceHours" INTEGER,
ADD COLUMN     "reeferMake" TEXT,
ADD COLUMN     "reeferModel" TEXT,
ADD COLUMN     "reeferSerial" TEXT,
ADD COLUMN     "reeferServiceEveryHours" INTEGER,
ALTER COLUMN "type" DROP DEFAULT,
ALTER COLUMN "type" SET DATA TYPE TEXT USING "type"::text,
ALTER COLUMN "type" SET DEFAULT 'DRY_VAN';

-- AlterTable
ALTER TABLE "Truck" ADD COLUMN     "deckHeightIn" INTEGER,
ADD COLUMN     "insideHeightIn" INTEGER,
ADD COLUMN     "insideLengthIn" INTEGER,
ADD COLUMN     "insideWidthIn" INTEGER,
ADD COLUMN     "liftgateCapacityLbs" INTEGER,
ADD COLUMN     "liftgateDepthIn" INTEGER,
ADD COLUMN     "liftgateWidthIn" INTEGER,
ADD COLUMN     "maxPayloadLbs" INTEGER,
ADD COLUMN     "rearDoorHeightIn" INTEGER,
ADD COLUMN     "rearDoorWidthIn" INTEGER,
ADD COLUMN     "sideDoorHeightIn" INTEGER,
ADD COLUMN     "sideDoorWidthIn" INTEGER,
ADD COLUMN     "truckType" TEXT NOT NULL DEFAULT 'TRACTOR';

-- DropEnum
DROP TYPE "EquipmentType";

-- DropEnum
DROP TYPE "ExpenseCategory";

-- CreateTable
CREATE TABLE "TruckEquipment" (
    "id" TEXT NOT NULL,
    "truckId" TEXT NOT NULL,
    "item" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "TruckEquipment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TruckPair" (
    "id" TEXT NOT NULL,
    "truckAId" TEXT NOT NULL,
    "truckBId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TruckPair_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoadCharge" (
    "id" TEXT NOT NULL,
    "loadId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LoadCharge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayLine" (
    "id" TEXT NOT NULL,
    "statementId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "loadId" TEXT,
    "settlementId" TEXT,
    "advanceId" TEXT,
    "quantity" DECIMAL(10,2),
    "rateText" TEXT,
    "baseCents" INTEGER,
    "amountCents" INTEGER NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "PayLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamMember" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'CONTRACTOR',
    "phone" TEXT,
    "email" TEXT,
    "address" TEXT,
    "emergencyName" TEXT,
    "emergencyPhone" TEXT,
    "payType" TEXT NOT NULL DEFAULT 'MONTHLY',
    "payAmountCents" INTEGER NOT NULL DEFAULT 0,
    "payBps" INTEGER,
    "paymentMethod" TEXT,
    "taxId" TEXT,
    "startDate" DATE,
    "workerType" TEXT NOT NULL DEFAULT '1099',
    "notes" TEXT,
    "employmentStatus" TEXT NOT NULL DEFAULT 'ACTIVE',
    "endDate" DATE,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TeamMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Advance" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'ADVANCE',
    "payeeType" TEXT NOT NULL DEFAULT 'DRIVER',
    "driverId" TEXT,
    "dispatcherId" TEXT,
    "teamMemberId" TEXT,
    "date" DATE NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "method" TEXT NOT NULL,
    "reference" TEXT,
    "note" TEXT,
    "repayMode" TEXT NOT NULL DEFAULT 'ALL',
    "repayPerCents" INTEGER,
    "loadId" TEXT,
    "createdById" TEXT,
    "voided" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Advance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayPeriod" (
    "id" TEXT NOT NULL,
    "weekStart" DATE NOT NULL,
    "weekEnd" DATE NOT NULL,
    "payDate" DATE NOT NULL,
    "dispatcherPayDate" DATE NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PayPeriod_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Owner" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "address" TEXT,
    "taxId" TEXT,
    "notes" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Owner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OwnerShare" (
    "id" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "truckId" TEXT,
    "trailerId" TEXT,
    "ownerId" TEXT NOT NULL,
    "bps" INTEGER NOT NULL,
    "category" TEXT,
    "effectiveFrom" DATE NOT NULL,
    "effectiveTo" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OwnerShare_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InsurancePolicy" (
    "id" TEXT NOT NULL,
    "carrier" TEXT NOT NULL,
    "policyNumber" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "premiumCents" INTEGER NOT NULL,
    "premiumPeriod" TEXT NOT NULL DEFAULT 'MONTHLY',
    "splitMethod" TEXT NOT NULL DEFAULT 'EQUAL',
    "notes" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InsurancePolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PolicyUnit" (
    "id" TEXT NOT NULL,
    "policyId" TEXT NOT NULL,
    "truckId" TEXT,
    "trailerId" TEXT,
    "addedOn" DATE NOT NULL,
    "removedOn" DATE,
    "amountCents" INTEGER,
    "bps" INTEGER,

    CONSTRAINT "PolicyUnit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecurringExpense" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "payee" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "truckId" TEXT,
    "trailerId" TEXT,
    "dayOfMonth" INTEGER NOT NULL DEFAULT 1,
    "startMonth" TEXT NOT NULL,
    "endMonth" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RecurringExpense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FuelImport" (
    "id" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "periodStart" DATE,
    "periodEnd" DATE,
    "totalCents" INTEGER NOT NULL,
    "rowCount" INTEGER NOT NULL,
    "savedCount" INTEGER NOT NULL,
    "skippedCount" INTEGER NOT NULL,
    "documentId" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FuelImport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ListItem" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "system" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ListItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Task" (
    "id" TEXT NOT NULL,
    "sourceKey" TEXT NOT NULL,
    "dueKey" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "area" TEXT NOT NULL,
    "subjectType" TEXT,
    "subjectId" TEXT,
    "href" TEXT NOT NULL,
    "dueDate" DATE,
    "startDate" DATE NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "assigneeIds" TEXT[],
    "notes" TEXT,
    "closedAt" TIMESTAMP(3),
    "closedNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Task_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TaskReminder" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "emailed" BOOLEAN NOT NULL DEFAULT false,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TaskReminder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "href" TEXT,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CheckResolution" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "note" TEXT,
    "userId" TEXT,
    "userName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CheckResolution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaperCheck" (
    "id" TEXT NOT NULL,
    "documentId" TEXT,
    "recordType" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "fields" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "checkedById" TEXT,
    "checkedByName" TEXT,
    "checkedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaperCheck_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TimeOffRequest" (
    "id" TEXT NOT NULL,
    "personType" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "personName" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "reason" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "requestedById" TEXT,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TimeOffRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LetterTemplate" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LetterTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Letter" (
    "id" TEXT NOT NULL,
    "templateId" TEXT,
    "personType" TEXT,
    "personId" TEXT,
    "personName" TEXT,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Letter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DriverApplication" (
    "id" TEXT NOT NULL,
    "linkToken" TEXT,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "data" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'NEW',
    "driverId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DriverApplication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApplicationLink" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "note" TEXT,
    "expiresAt" TIMESTAMP(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApplicationLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HiringForm" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "fileData" BYTEA NOT NULL,
    "fileName" TEXT NOT NULL,
    "fields" JSONB NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HiringForm_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HiringSubmission" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "formId" TEXT NOT NULL,
    "values" JSONB NOT NULL,
    "signatureName" TEXT,
    "signedAt" TIMESTAMP(3),
    "signedPdf" BYTEA,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HiringSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TireRecord" (
    "id" TEXT NOT NULL,
    "truckId" TEXT NOT NULL,
    "axle" INTEGER NOT NULL,
    "side" TEXT NOT NULL,
    "position" TEXT NOT NULL,
    "dateChanged" DATE NOT NULL,
    "costCents" INTEGER NOT NULL DEFAULT 0,
    "odometer" INTEGER,
    "brand" TEXT,
    "model" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TireRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Incident" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "driverId" TEXT,
    "truckId" TEXT,
    "loadId" TEXT,
    "cause" TEXT NOT NULL,
    "scheduledAt" TIMESTAMP(3),
    "actualAt" TIMESTAMP(3),
    "minutesLate" INTEGER,
    "lateFeeCents" INTEGER NOT NULL DEFAULT 0,
    "cancellationCostCents" INTEGER NOT NULL DEFAULT 0,
    "lostRevenueCents" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "reportedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Incident_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TruckEquipment_truckId_item_key" ON "TruckEquipment"("truckId", "item");

-- CreateIndex
CREATE INDEX "PayLine_statementId_idx" ON "PayLine"("statementId");

-- CreateIndex
CREATE INDEX "PayLine_loadId_idx" ON "PayLine"("loadId");

-- CreateIndex
CREATE INDEX "PayLine_advanceId_idx" ON "PayLine"("advanceId");

-- CreateIndex
CREATE INDEX "Advance_driverId_idx" ON "Advance"("driverId");

-- CreateIndex
CREATE INDEX "Advance_dispatcherId_idx" ON "Advance"("dispatcherId");

-- CreateIndex
CREATE INDEX "Advance_teamMemberId_idx" ON "Advance"("teamMemberId");

-- CreateIndex
CREATE UNIQUE INDEX "PayPeriod_weekStart_key" ON "PayPeriod"("weekStart");

-- CreateIndex
CREATE INDEX "OwnerShare_truckId_idx" ON "OwnerShare"("truckId");

-- CreateIndex
CREATE INDEX "OwnerShare_trailerId_idx" ON "OwnerShare"("trailerId");

-- CreateIndex
CREATE UNIQUE INDEX "InsurancePolicy_policyNumber_key" ON "InsurancePolicy"("policyNumber");

-- CreateIndex
CREATE UNIQUE INDEX "FuelImport_fingerprint_key" ON "FuelImport"("fingerprint");

-- CreateIndex
CREATE UNIQUE INDEX "ListItem_kind_code_key" ON "ListItem"("kind", "code");

-- CreateIndex
CREATE INDEX "Task_status_idx" ON "Task"("status");

-- CreateIndex
CREATE UNIQUE INDEX "Task_sourceKey_dueKey_key" ON "Task"("sourceKey", "dueKey");

-- CreateIndex
CREATE UNIQUE INDEX "TaskReminder_taskId_label_key" ON "TaskReminder"("taskId", "label");

-- CreateIndex
CREATE INDEX "Notification_userId_readAt_idx" ON "Notification"("userId", "readAt");

-- CreateIndex
CREATE UNIQUE INDEX "CheckResolution_key_key" ON "CheckResolution"("key");

-- CreateIndex
CREATE UNIQUE INDEX "PaperCheck_recordType_recordId_documentId_key" ON "PaperCheck"("recordType", "recordId", "documentId");

-- CreateIndex
CREATE UNIQUE INDEX "ApplicationLink_token_key" ON "ApplicationLink"("token");

-- CreateIndex
CREATE UNIQUE INDEX "HiringSubmission_applicationId_formId_key" ON "HiringSubmission"("applicationId", "formId");

-- CreateIndex
CREATE INDEX "Document_entityType_entityId_idx" ON "Document"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "Document_contentHash_idx" ON "Document"("contentHash");

-- CreateIndex
CREATE UNIQUE INDEX "Expense_periodKey_key" ON "Expense"("periodKey");

-- CreateIndex
CREATE INDEX "Expense_source_sourceId_idx" ON "Expense"("source", "sourceId");

-- CreateIndex
CREATE UNIQUE INDEX "FuelPurchase_expenseId_key" ON "FuelPurchase"("expenseId");

-- CreateIndex
CREATE INDEX "FuelPurchase_trailerId_idx" ON "FuelPurchase"("trailerId");

-- CreateIndex
CREATE UNIQUE INDEX "MaintenanceRecord_expenseId_key" ON "MaintenanceRecord"("expenseId");

-- CreateIndex
CREATE INDEX "PayStatement_driverId_idx" ON "PayStatement"("driverId");

-- CreateIndex
CREATE INDEX "PayStatement_dispatcherId_idx" ON "PayStatement"("dispatcherId");

-- CreateIndex
CREATE INDEX "PayStatement_teamMemberId_idx" ON "PayStatement"("teamMemberId");

-- AddForeignKey
ALTER TABLE "TruckEquipment" ADD CONSTRAINT "TruckEquipment_truckId_fkey" FOREIGN KEY ("truckId") REFERENCES "Truck"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TruckPair" ADD CONSTRAINT "TruckPair_truckAId_fkey" FOREIGN KEY ("truckAId") REFERENCES "Truck"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TruckPair" ADD CONSTRAINT "TruckPair_truckBId_fkey" FOREIGN KEY ("truckBId") REFERENCES "Truck"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoadCharge" ADD CONSTRAINT "LoadCharge_loadId_fkey" FOREIGN KEY ("loadId") REFERENCES "Load"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayStatement" ADD CONSTRAINT "PayStatement_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayStatement" ADD CONSTRAINT "PayStatement_dispatcherId_fkey" FOREIGN KEY ("dispatcherId") REFERENCES "Dispatcher"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayStatement" ADD CONSTRAINT "PayStatement_teamMemberId_fkey" FOREIGN KEY ("teamMemberId") REFERENCES "TeamMember"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayLine" ADD CONSTRAINT "PayLine_statementId_fkey" FOREIGN KEY ("statementId") REFERENCES "PayStatement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayLine" ADD CONSTRAINT "PayLine_loadId_fkey" FOREIGN KEY ("loadId") REFERENCES "Load"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayLine" ADD CONSTRAINT "PayLine_advanceId_fkey" FOREIGN KEY ("advanceId") REFERENCES "Advance"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Advance" ADD CONSTRAINT "Advance_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Advance" ADD CONSTRAINT "Advance_dispatcherId_fkey" FOREIGN KEY ("dispatcherId") REFERENCES "Dispatcher"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Advance" ADD CONSTRAINT "Advance_teamMemberId_fkey" FOREIGN KEY ("teamMemberId") REFERENCES "TeamMember"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OwnerShare" ADD CONSTRAINT "OwnerShare_truckId_fkey" FOREIGN KEY ("truckId") REFERENCES "Truck"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OwnerShare" ADD CONSTRAINT "OwnerShare_trailerId_fkey" FOREIGN KEY ("trailerId") REFERENCES "Trailer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OwnerShare" ADD CONSTRAINT "OwnerShare_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "Owner"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PolicyUnit" ADD CONSTRAINT "PolicyUnit_policyId_fkey" FOREIGN KEY ("policyId") REFERENCES "InsurancePolicy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PolicyUnit" ADD CONSTRAINT "PolicyUnit_truckId_fkey" FOREIGN KEY ("truckId") REFERENCES "Truck"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PolicyUnit" ADD CONSTRAINT "PolicyUnit_trailerId_fkey" FOREIGN KEY ("trailerId") REFERENCES "Trailer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_trailerId_fkey" FOREIGN KEY ("trailerId") REFERENCES "Trailer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_loadId_fkey" FOREIGN KEY ("loadId") REFERENCES "Load"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FuelPurchase" ADD CONSTRAINT "FuelPurchase_truckId_fkey" FOREIGN KEY ("truckId") REFERENCES "Truck"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FuelPurchase" ADD CONSTRAINT "FuelPurchase_trailerId_fkey" FOREIGN KEY ("trailerId") REFERENCES "Trailer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskReminder" ADD CONSTRAINT "TaskReminder_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TireRecord" ADD CONSTRAINT "TireRecord_truckId_fkey" FOREIGN KEY ("truckId") REFERENCES "Truck"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Incident" ADD CONSTRAINT "Incident_loadId_fkey" FOREIGN KEY ("loadId") REFERENCES "Load"("id") ON DELETE SET NULL ON UPDATE CASCADE;



-- ═════════════════════════════ Data backfill ═════════════════════════════

-- Lists the office can change (Settings → Lists). System codes are used by the app's rules.
INSERT INTO "ListItem" ("id","kind","code","label","sortOrder","system","updatedAt") VALUES
 ('li_tt_1','TRUCK_TYPE','TRACTOR','Tractor',1,true,now()),
 ('li_tt_2','TRUCK_TYPE','BOX_TRUCK','Box Truck',2,true,now()),
 ('li_tt_3','TRUCK_TYPE','STRAIGHT_TRUCK','Straight Truck',3,true,now()),
 ('li_rt_1','TRAILER_TYPE','DRY_VAN','53'' Dry Van',1,true,now()),
 ('li_rt_2','TRAILER_TYPE','REEFER','53'' Reefer',2,true,now()),
 ('li_rt_3','TRAILER_TYPE','FLATBED','48'' Flatbed',3,false,now()),
 ('li_rt_4','TRAILER_TYPE','STEP_DECK','Step Deck',4,false,now()),
 ('li_rt_5','TRAILER_TYPE','CONESTOGA','Conestoga',5,false,now()),
 ('li_eq_1','EQUIPMENT_TYPE','DRY_VAN','53'' Dry Van',1,true,now()),
 ('li_eq_2','EQUIPMENT_TYPE','REEFER','53'' Reefer',2,true,now()),
 ('li_eq_3','EQUIPMENT_TYPE','FLATBED','48'' Flatbed',3,false,now()),
 ('li_eq_4','EQUIPMENT_TYPE','STEP_DECK','Step Deck',4,false,now()),
 ('li_eq_5','EQUIPMENT_TYPE','CONESTOGA','Conestoga',5,false,now()),
 ('li_eq_6','EQUIPMENT_TYPE','POWER_ONLY','Power Only',6,false,now()),
 ('li_eq_7','EQUIPMENT_TYPE','BOX_TRUCK','Box Truck',7,true,now()),
 ('li_eq_8','EQUIPMENT_TYPE','STRAIGHT_TRUCK','Straight Truck',8,true,now()),
 ('li_te_1','TRUCK_EQUIPMENT','LIFTGATE','Liftgate',1,true,now()),
 ('li_te_2','TRUCK_EQUIPMENT','PALLET_JACK','Pallet jack',2,false,now()),
 ('li_te_3','TRUCK_EQUIPMENT','LOAD_BARS_STRAPS','Load bars / straps',3,false,now()),
 ('li_te_4','TRUCK_EQUIPMENT','MOVING_BLANKETS','Moving blankets',4,false,now()),
 ('li_te_5','TRUCK_EQUIPMENT','E_TRACK','E-track',5,false,now()),
 ('li_te_6','TRUCK_EQUIPMENT','HAND_TRUCK','Hand truck / dolly',6,false,now()),
 ('li_te_7','TRUCK_EQUIPMENT','RAMP','Ramp',7,false,now()),
 ('li_te_8','TRUCK_EQUIPMENT','TARPS','Tarps',8,false,now()),
 ('li_te_9','TRUCK_EQUIPMENT','CHAINS','Chains',9,false,now()),
 ('li_te_10','TRUCK_EQUIPMENT','TEMP_CONTROL','Temperature control (reefer box)',10,false,now()),
 ('li_pt_1','PAY_TYPE','PERCENT_LOAD','Percent of the load',1,true,now()),
 ('li_pt_2','PAY_TYPE','MONTHLY','Fixed monthly amount',2,true,now()),
 ('li_pt_3','PAY_TYPE','WEEKLY','Fixed weekly amount',3,true,now()),
 ('li_pt_4','PAY_TYPE','HOURLY','Hourly',4,true,now()),
 ('li_ec_1','EXPENSE_CATEGORY','FUEL','Fuel',1,true,now()),
 ('li_ec_2','EXPENSE_CATEGORY','NON_FUEL','Non-fuel purchases (DEF, oil, store)',2,true,now()),
 ('li_ec_3','EXPENSE_CATEGORY','REEFER_FUEL','Reefer fuel',3,true,now()),
 ('li_ec_4','EXPENSE_CATEGORY','REPAIRS_MAINTENANCE','Repairs & Maintenance',4,true,now()),
 ('li_ec_5','EXPENSE_CATEGORY','TIRES','Tire replacement',5,true,now()),
 ('li_ec_6','EXPENSE_CATEGORY','TRUCK_PAYMENT','Truck payment',6,true,now()),
 ('li_ec_7','EXPENSE_CATEGORY','TRAILER_PAYMENT','Trailer payment',7,true,now()),
 ('li_ec_8','EXPENSE_CATEGORY','INSURANCE','Insurance',8,true,now()),
 ('li_ec_9','EXPENSE_CATEGORY','TOLLS','Tolls',9,true,now()),
 ('li_ec_10','EXPENSE_CATEGORY','PERMITS_LICENSES','Permits & licenses',10,true,now()),
 ('li_ec_11','EXPENSE_CATEGORY','REGISTRATION','Registration',11,true,now()),
 ('li_ec_12','EXPENSE_CATEGORY','IFTA','Fuel tax / IFTA',12,true,now()),
 ('li_ec_13','EXPENSE_CATEGORY','UCR','UCR',13,true,now()),
 ('li_ec_14','EXPENSE_CATEGORY','ELD_SOFTWARE','ELD / software',14,true,now()),
 ('li_ec_15','EXPENSE_CATEGORY','FACTORING_FEES','Factoring fees',15,true,now()),
 ('li_ec_16','EXPENSE_CATEGORY','DISPATCH_FEE','Dispatch fee',16,false,now()),
 ('li_ec_17','EXPENSE_CATEGORY','LUMPER','Lumper / reimbursements',17,true,now()),
 ('li_ec_18','EXPENSE_CATEGORY','PARKING','Parking',18,false,now()),
 ('li_ec_19','EXPENSE_CATEGORY','SCALE_FEE','Scale fee',19,false,now()),
 ('li_ec_20','EXPENSE_CATEGORY','ROADSIDE','Roadside assistance',20,false,now()),
 ('li_ec_21','EXPENSE_CATEGORY','TRUCK_WASH','Truck wash',21,false,now()),
 ('li_ec_22','EXPENSE_CATEGORY','OFFICE','Office',22,true,now()),
 ('li_ec_23','EXPENSE_CATEGORY','CONTRACTOR_PAY','Monthly contractor & office pay',23,true,now()),
 ('li_ec_24','EXPENSE_CATEGORY','OTHER_INCOME','Other income (enter as negative)',24,true,now()),
 ('li_ec_25','EXPENSE_CATEGORY','OTHER','Other',25,true,now()),
 ('li_dq_1','DQ_ITEM','MVR','MVR (motor vehicle record)',1,true,now()),
 ('li_dq_2','DQ_ITEM','DRUG_TEST','Pre-employment drug test',2,true,now()),
 ('li_dq_3','DQ_ITEM','CLEARINGHOUSE','Clearinghouse query',3,true,now()),
 ('li_dq_4','DQ_ITEM','ROAD_TEST','Road test',4,true,now()),
 ('li_dq_5','DQ_ITEM','W9','W-9 tax form',5,true,now())
ON CONFLICT DO NOTHING;

INSERT INTO "ListItem" ("id","kind","code","label","sortOrder","system","updatedAt")
SELECT 'li_dc_' || ord, 'DOC_CATEGORY', code, code, ord, true, now()
FROM unnest(ARRAY[
 'Operating Authority','Insurance','BOC-3','UCR','IFTA','IRP / Cab Card','Drug & Alcohol Program',
 'CDL','Medical Card','MVR','Drug Test','Clearinghouse','Road Test','W-9','Annual Review',
 'Registration','Annual Inspection','Lease Agreement',
 'ELD User Manual','ELD Data-Transfer Instructions','ELD Malfunction Instructions','Blank Paper Logs (8 days)',
 'State Permit','Oversize / Overweight Permit','Last DVIR','Hazmat',
 'Rate Confirmation','BOL','POD','Temperature Record','Fuel Statement','Factoring Statement','Broker Payment',
 'Settlement Attachment','Letter','Other'
]) WITH ORDINALITY AS t(code, ord)
ON CONFLICT DO NOTHING;

-- Every fuel receipt has its fuel expense: link a matching unlinked expense, else create one.
UPDATE "FuelPurchase" f SET "expenseId" = e.id
FROM "Expense" e
WHERE f."expenseId" IS NULL AND e.category = 'FUEL' AND e."date" = f."date" AND e."truckId" IS NOT DISTINCT FROM f."truckId"
  AND e."amountCents" = f."totalCents"
  AND NOT EXISTS (SELECT 1 FROM "FuelPurchase" f2 WHERE f2."expenseId" = e.id);
INSERT INTO "Expense" ("id","date","category","payee","description","truckId","method","amountCents","source","sourceId","updatedAt")
SELECT 'exf_' || f.id, f."date", 'FUEL', split_part(f.location, ',', 1), 'Diesel fuel (' || round(f."gallonsTenths"/10.0,1) || ' gal)',
       f."truckId", 'FUEL CARD', f."totalCents", 'FUEL', f.id, now()
FROM "FuelPurchase" f WHERE f."expenseId" IS NULL;
UPDATE "FuelPurchase" f SET "expenseId" = 'exf_' || f.id WHERE f."expenseId" IS NULL;
UPDATE "Expense" e SET source = 'FUEL', "sourceId" = f.id FROM "FuelPurchase" f WHERE f."expenseId" = e.id;

-- Every maintenance service has its repair expense.
UPDATE "MaintenanceRecord" m SET "expenseId" = e.id
FROM "Expense" e
WHERE m."expenseId" IS NULL AND m."costCents" > 0 AND e.category = 'REPAIRS_MAINTENANCE' AND e."date" = m."date"
  AND e."amountCents" = m."costCents" AND e."truckId" IS NOT DISTINCT FROM m."truckId"
  AND NOT EXISTS (SELECT 1 FROM "MaintenanceRecord" m2 WHERE m2."expenseId" = e.id);
INSERT INTO "Expense" ("id","date","category","payee","description","truckId","trailerId","method","amountCents","source","sourceId","updatedAt")
SELECT 'exm_' || m.id, m."date", 'REPAIRS_MAINTENANCE', m.vendor, m.type || ': ' || m.description, m."truckId", m."trailerId", 'CARD', m."costCents", 'MAINTENANCE', m.id, now()
FROM "MaintenanceRecord" m WHERE m."expenseId" IS NULL AND m."costCents" > 0;
UPDATE "MaintenanceRecord" m SET "expenseId" = 'exm_' || m.id WHERE m."expenseId" IS NULL AND m."costCents" > 0;
UPDATE "Expense" e SET source = 'MAINTENANCE', "sourceId" = m.id, "trailerId" = m."trailerId" FROM "MaintenanceRecord" m WHERE m."expenseId" = e.id;

-- Factoring fee expenses created by the app point at their invoice.
UPDATE "Invoice" SET "factorFeeCents" = round("amountCents" * (10000 - "factorAdvBps") / 10000.0) WHERE factored AND "factorAdvBps" IS NOT NULL;

-- City names with capital letters.
UPDATE "Stop" SET city = initcap(city) WHERE city = lower(city);

-- Fuel is a company cost: unpaid load pay no longer has the fuel advance taken out.
UPDATE "Settlement" SET "advanceCents" = 0, "netCents" = "grossCents" WHERE status = 'DUE' AND "advanceCents" <> 0;

-- Existing statements: write every amount as a pay line (the statement is the one place pay is decided).
UPDATE "PayStatement" s SET "payDate" = (s."paidAt" AT TIME ZONE 'America/Chicago')::date WHERE s."payDate" IS NULL AND s."paidAt" IS NOT NULL;
UPDATE "PayStatement" s SET "payDate" = s."periodEnd" + 10 WHERE s."payDate" IS NULL;
INSERT INTO "PayLine" ("id","statementId","kind","description","loadId","settlementId","rateText","baseCents","amountCents","sortOrder")
SELECT 'pl_s_' || st.id, st."statementId", CASE WHEN st."isAdjustment" THEN 'EXTRA' ELSE 'LOAD' END,
       COALESCE(l."loadNumber" || ' pay', 'Adjustment: ' || COALESCE(st.memo, '')), st."loadId", st.id,
       CASE WHEN st."payMethod" = 'PERCENT_GROSS' AND NOT st."isAdjustment" THEN (st."payRate"/100.0)::text || '%' ELSE NULL END,
       CASE WHEN NOT st."isAdjustment" THEN l."rateCents" ELSE NULL END,
       st."grossCents", 1
FROM "Settlement" st LEFT JOIN "Load" l ON l.id = st."loadId" WHERE st."statementId" IS NOT NULL;
INSERT INTO "PayLine" ("id","statementId","kind","description","amountCents","sortOrder")
SELECT 'pl_b_' || id, id, 'BONUS', 'Bonus', "bonusCents", 2 FROM "PayStatement" WHERE "bonusCents" <> 0
UNION ALL SELECT 'pl_r_' || id, id, 'REIMBURSEMENT', 'Reimbursement', "reimbursementCents", 3 FROM "PayStatement" WHERE "reimbursementCents" <> 0
UNION ALL SELECT 'pl_la_' || id, id, 'DEDUCTION', 'Fuel advance on loads', -"loadAdvanceCents", 4 FROM "PayStatement" WHERE "loadAdvanceCents" <> 0
UNION ALL SELECT 'pl_f_' || id, id, 'DEDUCTION', 'Fuel card', -"fuelCardCents", 5 FROM "PayStatement" WHERE "fuelCardCents" <> 0
UNION ALL SELECT 'pl_c_' || id, id, 'ADVANCE_REPAYMENT', 'Cash advance repayment', -"cashAdvanceCents", 6 FROM "PayStatement" WHERE "cashAdvanceCents" <> 0
UNION ALL SELECT 'pl_o_' || id, id, 'DEDUCTION', 'Insurance / escrow / other', -"otherDeductCents", 7 FROM "PayStatement" WHERE "otherDeductCents" <> 0;

