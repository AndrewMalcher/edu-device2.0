BEGIN;
-- CreateEnum
CREATE TYPE "Conservation" AS ENUM ('NEW', 'EXCELLENT', 'GOOD', 'FAIR', 'POOR', 'DAMAGED');

-- CreateEnum
CREATE TYPE "ControlMode" AS ENUM ('INDIVIDUAL', 'GROUPED', 'SPACE');

-- CreateEnum
CREATE TYPE "MaintenanceStatus" AS ENUM ('OPEN', 'SCHEDULED', 'IN_PROGRESS', 'WAITING_PARTS', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "MaintenanceKind" AS ENUM ('PREVENTIVE', 'CORRECTIVE');

-- AlterEnum
ALTER TYPE "DeviceStatus" ADD VALUE 'LOST';

-- AlterTable
ALTER TABLE "ResourceType" ADD COLUMN     "active" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "color" TEXT NOT NULL DEFAULT '#2563eb',
ADD COLUMN     "description" TEXT,
ADD COLUMN     "icon" TEXT NOT NULL DEFAULT 'Monitor',
ADD COLUMN     "mode" "ControlMode" NOT NULL DEFAULT 'INDIVIDUAL',
ADD COLUMN     "reservable" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "DeviceCart" ADD COLUMN     "capacity" INTEGER,
ADD COLUMN     "code" TEXT,
ADD COLUMN     "description" TEXT,
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "roomId" TEXT,
ADD COLUMN     "status" "DeviceStatus" NOT NULL DEFAULT 'AVAILABLE',
ADD COLUMN     "typeId" TEXT;

-- AlterTable
ALTER TABLE "Device" RENAME COLUMN "condition" TO "legacyCondition";
ALTER TABLE "Device" ADD COLUMN     "acquiredOn" DATE,
ADD COLUMN     "acquisitionValue" DECIMAL(14,2),
ADD COLUMN     "description" TEXT,
ADD COLUMN     "name" TEXT,
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "roomId" TEXT,
ADD COLUMN     "condition" "Conservation";

-- AlterTable
ALTER TABLE "Building" ADD COLUMN     "active" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "code" TEXT,
ADD COLUMN     "description" TEXT;

-- AlterTable
ALTER TABLE "Room" ADD COLUMN     "active" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "capacity" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "code" TEXT,
ADD COLUMN     "description" TEXT,
ADD COLUMN     "floor" TEXT,
ADD COLUMN     "kind" TEXT DEFAULT 'Sala';

-- AlterTable
ALTER TABLE "Maintenance" ADD COLUMN     "assigneeId" TEXT,
ADD COLUMN     "blocking" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "cartId" TEXT,
ADD COLUMN     "cost" DECIMAL(14,2),
ADD COLUMN     "dueAt" TIMESTAMPTZ(3),
ADD COLUMN     "kind" "MaintenanceKind" NOT NULL DEFAULT 'CORRECTIVE',
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "plannedStartAt" TIMESTAMPTZ(3),
ADD COLUMN     "provider" TEXT,
ADD COLUMN     "solution" TEXT,
ADD COLUMN     "startedAt" TIMESTAMPTZ(3),
ADD COLUMN     "status" "MaintenanceStatus" NOT NULL DEFAULT 'OPEN',
ADD COLUMN     "title" TEXT;

-- Preserve legacy names and identifiers. Empty or mixed legacy carts need manual classification.
UPDATE "Device" SET name=code, code=upper(btrim(code)),asset=nullif(upper(btrim(asset)),''),serial=nullif(upper(btrim(serial)),''),
condition=(CASE lower(trim("legacyCondition")) WHEN 'novo' THEN 'NEW' WHEN 'excelente' THEN 'EXCELLENT' WHEN 'bom' THEN 'GOOD' WHEN 'regular' THEN 'FAIR' WHEN 'ruim' THEN 'POOR' WHEN 'danificado' THEN 'DAMAGED' END)::"Conservation";
UPDATE "Device" SET notes='Conservação anterior: '||"legacyCondition" WHERE "legacyCondition" IS NOT NULL AND condition IS NULL;
ALTER TABLE "Device" DROP COLUMN "legacyCondition",ALTER COLUMN name SET NOT NULL, ADD CHECK ("acquisitionValue" >= 0);
UPDATE "Building" SET code=upper(id);
UPDATE "Room" SET code=upper(id);
ALTER TABLE "Building" ALTER COLUMN code SET NOT NULL;
ALTER TABLE "Room" ALTER COLUMN code SET NOT NULL, ADD CHECK(capacity>=0);
UPDATE "Maintenance" SET title=left(reason,120);
UPDATE "Maintenance" SET status='COMPLETED' WHERE "finishedAt" IS NOT NULL;
ALTER TABLE "Maintenance" ALTER COLUMN title SET NOT NULL,ADD CHECK(cost>=0);
UPDATE "DeviceCart" c SET code=upper(c.id),capacity=(SELECT count(*) FROM "Device" d WHERE d."cartId"=c.id),
"typeId"=(SELECT DISTINCT d."typeId" FROM "Device" d WHERE d."cartId"=c.id);
ALTER TABLE "DeviceCart" ALTER COLUMN "typeId" SET NOT NULL,ALTER COLUMN code SET NOT NULL,ALTER COLUMN capacity SET NOT NULL,ADD CHECK(capacity>0);
UPDATE "ResourceType" SET mode='GROUPED' WHERE id IN (SELECT "typeId" FROM "DeviceCart");

-- CreateTable
CREATE TABLE "ReservableSpace" (
    "typeId" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "organizationId" TEXT NOT NULL,

    CONSTRAINT "ReservableSpace_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeviceMovement" (
    "toCartId" TEXT,
    "fromCartId" TEXT,
    "toRoomId" TEXT,
    "fromRoomId" TEXT,
    "actorId" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "fromLocation" TEXT,
    "toLocation" TEXT,
    "reason" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "organizationId" TEXT NOT NULL,

    CONSTRAINT "DeviceMovement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeviceStatusHistory" (
    "actorId" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "previous" "DeviceStatus",
    "status" "DeviceStatus" NOT NULL,
    "reason" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "organizationId" TEXT NOT NULL,

    CONSTRAINT "DeviceStatusHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryImport" (
    "actorId" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "organizationId" TEXT NOT NULL,

    CONSTRAINT "InventoryImport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryImportItem" (
    "deviceId" TEXT,
    "importId" TEXT NOT NULL,
    "line" INTEGER NOT NULL,
    "data" JSONB NOT NULL,
    "error" TEXT,
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "organizationId" TEXT NOT NULL,

    CONSTRAINT "InventoryImportItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeviceIncident" (
    "actorId" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "organizationId" TEXT NOT NULL,

    CONSTRAINT "DeviceIncident_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ReservableSpace_organizationId_typeId_idx" ON "ReservableSpace"("organizationId", "typeId");

-- CreateIndex
CREATE INDEX "ReservableSpace_organizationId_roomId_idx" ON "ReservableSpace"("organizationId", "roomId");

-- CreateIndex
CREATE INDEX "ReservableSpace_organizationId_createdAt_idx" ON "ReservableSpace"("organizationId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ReservableSpace_organizationId_roomId_key" ON "ReservableSpace"("organizationId", "roomId");

-- CreateIndex
CREATE UNIQUE INDEX "ReservableSpace_organizationId_id_key" ON "ReservableSpace"("organizationId", "id");

-- CreateIndex
CREATE INDEX "DeviceMovement_organizationId_toCartId_idx" ON "DeviceMovement"("organizationId", "toCartId");

-- CreateIndex
CREATE INDEX "DeviceMovement_organizationId_fromCartId_idx" ON "DeviceMovement"("organizationId", "fromCartId");

-- CreateIndex
CREATE INDEX "DeviceMovement_organizationId_toRoomId_idx" ON "DeviceMovement"("organizationId", "toRoomId");

-- CreateIndex
CREATE INDEX "DeviceMovement_organizationId_fromRoomId_idx" ON "DeviceMovement"("organizationId", "fromRoomId");

-- CreateIndex
CREATE INDEX "DeviceMovement_organizationId_actorId_idx" ON "DeviceMovement"("organizationId", "actorId");

-- CreateIndex
CREATE INDEX "DeviceMovement_organizationId_deviceId_idx" ON "DeviceMovement"("organizationId", "deviceId");

-- CreateIndex
CREATE INDEX "DeviceMovement_organizationId_createdAt_idx" ON "DeviceMovement"("organizationId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "DeviceMovement_organizationId_id_key" ON "DeviceMovement"("organizationId", "id");

-- CreateIndex
CREATE INDEX "DeviceStatusHistory_organizationId_actorId_idx" ON "DeviceStatusHistory"("organizationId", "actorId");

-- CreateIndex
CREATE INDEX "DeviceStatusHistory_organizationId_deviceId_idx" ON "DeviceStatusHistory"("organizationId", "deviceId");

-- CreateIndex
CREATE INDEX "DeviceStatusHistory_organizationId_createdAt_idx" ON "DeviceStatusHistory"("organizationId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "DeviceStatusHistory_organizationId_id_key" ON "DeviceStatusHistory"("organizationId", "id");

-- CreateIndex
CREATE INDEX "InventoryImport_organizationId_actorId_idx" ON "InventoryImport"("organizationId", "actorId");

-- CreateIndex
CREATE INDEX "InventoryImport_organizationId_createdAt_idx" ON "InventoryImport"("organizationId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "InventoryImport_organizationId_id_key" ON "InventoryImport"("organizationId", "id");

-- CreateIndex
CREATE INDEX "InventoryImportItem_organizationId_deviceId_idx" ON "InventoryImportItem"("organizationId", "deviceId");

-- CreateIndex
CREATE INDEX "InventoryImportItem_organizationId_importId_idx" ON "InventoryImportItem"("organizationId", "importId");

-- CreateIndex
CREATE INDEX "InventoryImportItem_organizationId_createdAt_idx" ON "InventoryImportItem"("organizationId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "InventoryImportItem_organizationId_importId_line_key" ON "InventoryImportItem"("organizationId", "importId", "line");

-- CreateIndex
CREATE UNIQUE INDEX "InventoryImportItem_organizationId_id_key" ON "InventoryImportItem"("organizationId", "id");

-- CreateIndex
CREATE INDEX "DeviceIncident_organizationId_actorId_idx" ON "DeviceIncident"("organizationId", "actorId");

-- CreateIndex
CREATE INDEX "DeviceIncident_organizationId_deviceId_idx" ON "DeviceIncident"("organizationId", "deviceId");

-- CreateIndex
CREATE INDEX "DeviceIncident_organizationId_createdAt_idx" ON "DeviceIncident"("organizationId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "DeviceIncident_organizationId_id_key" ON "DeviceIncident"("organizationId", "id");

-- CreateIndex
CREATE INDEX "DeviceCart_organizationId_roomId_idx" ON "DeviceCart"("organizationId", "roomId");

-- CreateIndex
CREATE INDEX "DeviceCart_organizationId_typeId_idx" ON "DeviceCart"("organizationId", "typeId");

-- CreateIndex
CREATE UNIQUE INDEX "DeviceCart_organizationId_code_key" ON "DeviceCart"("organizationId", "code");

-- CreateIndex
CREATE INDEX "Device_organizationId_roomId_idx" ON "Device"("organizationId", "roomId");

-- CreateIndex
CREATE UNIQUE INDEX "Device_organizationId_asset_key" ON "Device"("organizationId", "asset");

-- CreateIndex
CREATE UNIQUE INDEX "Device_organizationId_serial_key" ON "Device"("organizationId", "serial");

-- CreateIndex
CREATE UNIQUE INDEX "Building_organizationId_code_key" ON "Building"("organizationId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "Room_organizationId_code_key" ON "Room"("organizationId", "code");

-- CreateIndex
CREATE INDEX "Maintenance_organizationId_cartId_idx" ON "Maintenance"("organizationId", "cartId");

-- CreateIndex
CREATE INDEX "Maintenance_organizationId_assigneeId_idx" ON "Maintenance"("organizationId", "assigneeId");

-- CreateIndex
CREATE INDEX "Maintenance_organizationId_status_dueAt_idx" ON "Maintenance"("organizationId", "status", "dueAt");

-- AddForeignKey
ALTER TABLE "DeviceCart" ADD CONSTRAINT "DeviceCart_organizationId_roomId_fkey" FOREIGN KEY ("organizationId", "roomId") REFERENCES "Room"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DeviceCart" ADD CONSTRAINT "DeviceCart_organizationId_typeId_fkey" FOREIGN KEY ("organizationId", "typeId") REFERENCES "ResourceType"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Device" ADD CONSTRAINT "Device_organizationId_roomId_fkey" FOREIGN KEY ("organizationId", "roomId") REFERENCES "Room"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Maintenance" ADD CONSTRAINT "Maintenance_organizationId_cartId_fkey" FOREIGN KEY ("organizationId", "cartId") REFERENCES "DeviceCart"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Maintenance" ADD CONSTRAINT "Maintenance_organizationId_assigneeId_fkey" FOREIGN KEY ("organizationId", "assigneeId") REFERENCES "OrganizationMembership"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ReservableSpace" ADD CONSTRAINT "ReservableSpace_organizationId_typeId_fkey" FOREIGN KEY ("organizationId", "typeId") REFERENCES "ResourceType"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ReservableSpace" ADD CONSTRAINT "ReservableSpace_organizationId_roomId_fkey" FOREIGN KEY ("organizationId", "roomId") REFERENCES "Room"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ReservableSpace" ADD CONSTRAINT "ReservableSpace_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeviceMovement" ADD CONSTRAINT "DeviceMovement_organizationId_toCartId_fkey" FOREIGN KEY ("organizationId", "toCartId") REFERENCES "DeviceCart"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DeviceMovement" ADD CONSTRAINT "DeviceMovement_organizationId_fromCartId_fkey" FOREIGN KEY ("organizationId", "fromCartId") REFERENCES "DeviceCart"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DeviceMovement" ADD CONSTRAINT "DeviceMovement_organizationId_toRoomId_fkey" FOREIGN KEY ("organizationId", "toRoomId") REFERENCES "Room"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DeviceMovement" ADD CONSTRAINT "DeviceMovement_organizationId_fromRoomId_fkey" FOREIGN KEY ("organizationId", "fromRoomId") REFERENCES "Room"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DeviceMovement" ADD CONSTRAINT "DeviceMovement_organizationId_actorId_fkey" FOREIGN KEY ("organizationId", "actorId") REFERENCES "OrganizationMembership"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DeviceMovement" ADD CONSTRAINT "DeviceMovement_organizationId_deviceId_fkey" FOREIGN KEY ("organizationId", "deviceId") REFERENCES "Device"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DeviceMovement" ADD CONSTRAINT "DeviceMovement_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeviceStatusHistory" ADD CONSTRAINT "DeviceStatusHistory_organizationId_actorId_fkey" FOREIGN KEY ("organizationId", "actorId") REFERENCES "OrganizationMembership"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DeviceStatusHistory" ADD CONSTRAINT "DeviceStatusHistory_organizationId_deviceId_fkey" FOREIGN KEY ("organizationId", "deviceId") REFERENCES "Device"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DeviceStatusHistory" ADD CONSTRAINT "DeviceStatusHistory_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryImport" ADD CONSTRAINT "InventoryImport_organizationId_actorId_fkey" FOREIGN KEY ("organizationId", "actorId") REFERENCES "OrganizationMembership"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "InventoryImport" ADD CONSTRAINT "InventoryImport_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryImportItem" ADD CONSTRAINT "InventoryImportItem_organizationId_deviceId_fkey" FOREIGN KEY ("organizationId", "deviceId") REFERENCES "Device"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "InventoryImportItem" ADD CONSTRAINT "InventoryImportItem_organizationId_importId_fkey" FOREIGN KEY ("organizationId", "importId") REFERENCES "InventoryImport"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "InventoryImportItem" ADD CONSTRAINT "InventoryImportItem_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeviceIncident" ADD CONSTRAINT "DeviceIncident_organizationId_actorId_fkey" FOREIGN KEY ("organizationId", "actorId") REFERENCES "OrganizationMembership"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DeviceIncident" ADD CONSTRAINT "DeviceIncident_organizationId_deviceId_fkey" FOREIGN KEY ("organizationId", "deviceId") REFERENCES "Device"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DeviceIncident" ADD CONSTRAINT "DeviceIncident_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ReservableSpace" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "ReservableSpace" USING ("organizationId"=nullif(current_setting('edudevice.scope',true),''));
ALTER TABLE "DeviceMovement" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "DeviceMovement" USING ("organizationId"=nullif(current_setting('edudevice.scope',true),''));
ALTER TABLE "DeviceStatusHistory" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "DeviceStatusHistory" USING ("organizationId"=nullif(current_setting('edudevice.scope',true),''));
ALTER TABLE "InventoryImport" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "InventoryImport" USING ("organizationId"=nullif(current_setting('edudevice.scope',true),''));
ALTER TABLE "InventoryImportItem" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "InventoryImportItem" USING ("organizationId"=nullif(current_setting('edudevice.scope',true),''));
ALTER TABLE "DeviceIncident" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "DeviceIncident" USING ("organizationId"=nullif(current_setting('edudevice.scope',true),''));
CREATE TRIGGER immutable_history BEFORE UPDATE OR DELETE ON "DeviceMovement" FOR EACH ROW EXECUTE FUNCTION prevent_audit_changes();
CREATE TRIGGER immutable_history BEFORE UPDATE OR DELETE ON "DeviceStatusHistory" FOR EACH ROW EXECUTE FUNCTION prevent_audit_changes();
CREATE TRIGGER immutable_history BEFORE UPDATE OR DELETE ON "DeviceIncident" FOR EACH ROW EXECUTE FUNCTION prevent_audit_changes();
CREATE TRIGGER immutable_history BEFORE UPDATE OR DELETE ON "InventoryImportItem" FOR EACH ROW EXECUTE FUNCTION prevent_audit_changes();
ALTER TABLE "Device" ADD CHECK (code=upper(btrim(code)) AND code<>'' AND asset=upper(btrim(asset)) AND serial=upper(btrim(serial)));
ALTER TABLE "InventoryImport" ADD CHECK(status IN ('PREVIEW','INVALID','COMPLETED'));
-- Lock the parent before counting. Edits to capacity and membership serialize on the same row.
CREATE FUNCTION check_assignment() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE cart "DeviceCart"%ROWTYPE;
BEGIN
 IF NEW."cartId" IS NULL THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND NEW."cartId" IS NOT DISTINCT FROM OLD."cartId" AND OLD."typeId"=NEW."typeId" THEN RETURN NEW; END IF;
 SELECT * INTO cart FROM "DeviceCart" WHERE "organizationId"=NEW."organizationId" AND id=NEW."cartId" FOR UPDATE;
 IF NOT FOUND OR cart.status<>'AVAILABLE' OR cart."typeId"<>NEW."typeId" THEN RAISE EXCEPTION 'Carrinho incompatível'; END IF;
 IF (SELECT count(*) FROM "Device" WHERE "organizationId"=NEW."organizationId" AND "cartId"=cart.id AND id<>NEW.id)>=cart.capacity THEN RAISE EXCEPTION 'Capacidade excedida'; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER check_device_cart BEFORE INSERT OR UPDATE OF "cartId","typeId" ON "Device" FOR EACH ROW EXECUTE FUNCTION check_assignment();
CREATE FUNCTION check_cart_size() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (SELECT count(*) FROM "Device" WHERE "organizationId"=NEW."organizationId" AND "cartId"=NEW.id)>NEW.capacity OR EXISTS(SELECT 1 FROM "Device" WHERE "organizationId"=NEW."organizationId" AND "cartId"=NEW.id AND "typeId"<>NEW."typeId") THEN RAISE EXCEPTION 'Carrinho incompatível'; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER check_cart_size BEFORE UPDATE OF capacity,"typeId" ON "DeviceCart" FOR EACH ROW EXECUTE FUNCTION check_cart_size();
INSERT INTO "Permission" (key,"updatedAt") VALUES ('inventory.transfer',now()),('inventory.financial',now()),('catalog.manage',now()),('maintenance.manage',now()),('inventory.move',now()),('inventory.status',now());
DELETE FROM "RolePermission" WHERE role='TEACHER' AND permission='inventory.read';
INSERT INTO "RolePermission" (role,permission,"updatedAt") VALUES
('ADMIN','inventory.transfer',now()),
('ADMIN','inventory.financial',now()),
('ADMIN','catalog.manage',now()),
('ADMIN','maintenance.manage',now()),
('ADMIN','inventory.move',now()),
('ADMIN','inventory.status',now()),
('ADMIN','incidents.create',now()),
('IT_OPERATOR','maintenance.manage',now()),
('IT_OPERATOR','inventory.move',now()),
('IT_OPERATOR','inventory.status',now());
COMMIT;
