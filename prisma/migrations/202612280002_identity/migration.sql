BEGIN;
-- CreateEnum
CREATE TYPE "MembershipStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'PENDING', 'BLOCKED');

-- Preserve the old role values without dropping membership history.
ALTER TYPE "Role" RENAME VALUE 'PROFESSOR' TO 'TEACHER';
ALTER TYPE "Role" RENAME VALUE 'OPERATOR' TO 'IT_OPERATOR';
ALTER TYPE "Role" RENAME VALUE 'SUPERADMIN' TO 'SUPER_ADMIN';

-- DropForeignKey
ALTER TABLE "AuditLog" DROP CONSTRAINT "AuditLog_organizationId_fkey";

-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "address" TEXT,
ADD COLUMN     "cnpj" TEXT,
ADD COLUMN     "color" TEXT,
ADD COLUMN     "contactEmail" TEXT,
ADD COLUMN     "logoUrl" TEXT,
ADD COLUMN     "phone" TEXT,
ADD COLUMN     "shortName" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "acceptedAt" TIMESTAMPTZ(3),
ADD COLUMN     "googleId" TEXT,
ADD COLUMN     "image" TEXT,
ADD COLUMN     "lastLoginAt" TIMESTAMPTZ(3),
ADD COLUMN     "notifications" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "superAdmin" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "theme" TEXT NOT NULL DEFAULT 'system';

-- AlterTable
ALTER TABLE "OrganizationMembership" 
ADD COLUMN     "acceptedAt" TIMESTAMPTZ(3),
ADD COLUMN     "displayName" TEXT,
ADD COLUMN     "lastLoginAt" TIMESTAMPTZ(3),
ADD COLUMN     "status" "MembershipStatus" NOT NULL DEFAULT 'ACTIVE';

-- AlterTable
ALTER TABLE "OrganizationSettings" 
ADD COLUMN     "autoJoin" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "AuditLog" ADD COLUMN     "actorUserId" TEXT,
ADD COLUMN     "after" JSONB,
ADD COLUMN     "before" JSONB,
ADD COLUMN     "result" TEXT NOT NULL DEFAULT 'SUCCESS',
ADD COLUMN     "targetId" TEXT,
ALTER COLUMN "organizationId" DROP NOT NULL,
ALTER COLUMN "actorId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "OrganizationDomain" (
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "id" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,

    CONSTRAINT "OrganizationDomain_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GlobalSettings" (
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "id" TEXT NOT NULL DEFAULT 'global',
    "defaultTimezone" TEXT NOT NULL,
    "defaultAdvanceDays" INTEGER NOT NULL,
    "defaultCancelMinutes" INTEGER NOT NULL,
    "defaultSimultaneousLimit" INTEGER NOT NULL,

    CONSTRAINT "GlobalSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Invitation" (
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "id" TEXT NOT NULL,
    "membershipId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "sentAt" TIMESTAMPTZ(3),
    "acceptedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Invitation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuthSession" (
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "revokedAt" TIMESTAMPTZ(3),

    CONSTRAINT "AuthSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RoleDefinition" (
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "key" "Role" NOT NULL,

    CONSTRAINT "RoleDefinition_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "Permission" (
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "key" TEXT NOT NULL,

    CONSTRAINT "Permission_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "RolePermission" (
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "role" "Role" NOT NULL,
    "permission" TEXT NOT NULL,

    CONSTRAINT "RolePermission_pkey" PRIMARY KEY ("role","permission")
);

-- CreateIndex
CREATE INDEX "OrganizationDomain_domain_idx" ON "OrganizationDomain"("domain");

-- CreateIndex
CREATE UNIQUE INDEX "OrganizationDomain_organizationId_domain_key" ON "OrganizationDomain"("organizationId", "domain");

-- CreateIndex
CREATE UNIQUE INDEX "Invitation_membershipId_key" ON "Invitation"("membershipId");

-- CreateIndex
CREATE UNIQUE INDEX "Invitation_organizationId_membershipId_key" ON "Invitation"("organizationId", "membershipId");

-- CreateIndex
CREATE INDEX "AuthSession_userId_idx" ON "AuthSession"("userId");

-- CreateIndex
CREATE INDEX "AuthSession_expiresAt_idx" ON "AuthSession"("expiresAt");

-- CreateIndex
CREATE INDEX "RolePermission_permission_idx" ON "RolePermission"("permission");

-- CreateIndex
CREATE UNIQUE INDEX "Organization_cnpj_key" ON "Organization"("cnpj");

-- CreateIndex
CREATE UNIQUE INDEX "User_googleId_key" ON "User"("googleId");

-- CreateIndex
CREATE INDEX "OrganizationMembership_organizationId_role_status_idx" ON "OrganizationMembership"("organizationId", "role", "status");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_actorUserId_idx" ON "AuditLog"("actorUserId");

-- Global authority is provisioned separately, never inferred from a legacy tenant assignment.
UPDATE "OrganizationMembership" SET "status"='INACTIVE' WHERE NOT "active";
UPDATE "OrganizationMembership" SET "role"='ADMIN' WHERE "role"='SUPER_ADMIN';
ALTER TABLE "OrganizationMembership" DROP COLUMN "active", ADD CONSTRAINT "tenant_roles" CHECK ("role" <> 'SUPER_ADMIN');
INSERT INTO "OrganizationDomain" ("id","domain","organizationId","updatedAt")
SELECT "id", lower(trim("domain")), "organizationId", now() FROM "OrganizationSettings" WHERE coalesce(trim("domain"),'') <> '';
ALTER TABLE "OrganizationSettings" DROP COLUMN "domain";
ALTER TABLE "Organization" ADD CHECK ("id" <> 'global'), ADD CHECK ("color" IS NULL OR "color" ~ '^#[0-9A-Fa-f]{6}$');
ALTER TABLE "GlobalSettings" ADD CHECK ("id" = 'global' AND "defaultAdvanceDays" >= 0 AND "defaultCancelMinutes" >= 0 AND "defaultSimultaneousLimit" > 0);
ALTER TABLE "AuditLog" ADD CHECK ("actorId" IS NULL OR "organizationId" IS NOT NULL);
ALTER TABLE "User" ADD CHECK ("theme" IN ('light','dark','system'));
UPDATE "User" SET "email"=lower(trim("email"));
ALTER TABLE "User" ADD CHECK ("email"=lower(trim("email")));
ALTER TABLE "OrganizationDomain" ADD CHECK ("domain"=lower(trim("domain")));
INSERT INTO "RoleDefinition" ("key","updatedAt") SELECT unnest(enum_range(NULL::"Role")), now();
INSERT INTO "Permission" ("key","updatedAt") VALUES
('admins.manage',now()),
('audit.read',now()),
('availability.read',now()),
('bookings.cancelOwn',now()),
('bookings.create',now()),
('bookings.editOwn',now()),
('bookings.manage',now()),
('bookings.own',now()),
('bookings.read',now()),
('buildings.manage',now()),
('carts.manage',now()),
('checkout.create',now()),
('dashboard.read',now()),
('global.audit',now()),
('global.read',now()),
('global.settings',now()),
('history.own',now()),
('incidents.create',now()),
('institutions.manage',now()),
('inventory.block',now()),
('inventory.manage',now()),
('inventory.read',now()),
('notifications.read',now()),
('operations.read',now()),
('profile.manage',now()),
('reports.read',now()),
('returns.create',now()),
('schedules.manage',now()),
('settings.manage',now()),
('terms.accept',now()),
('users.manage',now());
INSERT INTO "RolePermission" ("role","permission","updatedAt") VALUES
('SUPER_ADMIN','global.read',now()),
('SUPER_ADMIN','institutions.manage',now()),
('SUPER_ADMIN','admins.manage',now()),
('SUPER_ADMIN','users.manage',now()),
('SUPER_ADMIN','global.settings',now()),
('SUPER_ADMIN','global.audit',now()),
('SUPER_ADMIN','profile.manage',now()),
('SUPER_ADMIN','terms.accept',now()),
('ADMIN','dashboard.read',now()),
('ADMIN','users.manage',now()),
('ADMIN','inventory.manage',now()),
('ADMIN','carts.manage',now()),
('ADMIN','buildings.manage',now()),
('ADMIN','schedules.manage',now()),
('ADMIN','bookings.manage',now()),
('ADMIN','bookings.read',now()),
('ADMIN','reports.read',now()),
('ADMIN','settings.manage',now()),
('ADMIN','audit.read',now()),
('ADMIN','inventory.read',now()),
('ADMIN','profile.manage',now()),
('ADMIN','terms.accept',now()),
('ADMIN','notifications.read',now()),
('IT_OPERATOR','dashboard.read',now()),
('IT_OPERATOR','bookings.read',now()),
('IT_OPERATOR','inventory.read',now()),
('IT_OPERATOR','checkout.create',now()),
('IT_OPERATOR','returns.create',now()),
('IT_OPERATOR','incidents.create',now()),
('IT_OPERATOR','inventory.block',now()),
('IT_OPERATOR','operations.read',now()),
('IT_OPERATOR','profile.manage',now()),
('IT_OPERATOR','terms.accept',now()),
('IT_OPERATOR','notifications.read',now()),
('TEACHER','dashboard.read',now()),
('TEACHER','availability.read',now()),
('TEACHER','inventory.read',now()),
('TEACHER','bookings.create',now()),
('TEACHER','bookings.own',now()),
('TEACHER','bookings.editOwn',now()),
('TEACHER','bookings.cancelOwn',now()),
('TEACHER','history.own',now()),
('TEACHER','profile.manage',now()),
('TEACHER','terms.accept',now()),
('TEACHER','notifications.read',now());

-- AddForeignKey
ALTER TABLE "OrganizationMembership" ADD CONSTRAINT "OrganizationMembership_role_fkey" FOREIGN KEY ("role") REFERENCES "RoleDefinition"("key") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrganizationDomain" ADD CONSTRAINT "OrganizationDomain_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_organizationId_membershipId_fkey" FOREIGN KEY ("organizationId", "membershipId") REFERENCES "OrganizationMembership"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuthSession" ADD CONSTRAINT "AuthSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RolePermission" ADD CONSTRAINT "RolePermission_role_fkey" FOREIGN KEY ("role") REFERENCES "RoleDefinition"("key") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RolePermission" ADD CONSTRAINT "RolePermission_permission_fkey" FOREIGN KEY ("permission") REFERENCES "Permission"("key") ON DELETE RESTRICT ON UPDATE CASCADE;
-- Protect the history against inadvertent updates by application code.
CREATE FUNCTION prevent_audit_changes() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'AuditLog is append-only';
END;
$$;
CREATE TRIGGER immutable_audit BEFORE UPDATE OR DELETE ON "AuditLog"
FOR EACH ROW EXECUTE FUNCTION prevent_audit_changes();
COMMIT;

