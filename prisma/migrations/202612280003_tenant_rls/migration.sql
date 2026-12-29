BEGIN;
-- Without a transaction-local scope ordinary application roles see no tenant data.
-- Only the identity and platform control tables participate in global operations.
ALTER TABLE "Organization" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Organization" USING (
  "id" = nullif(current_setting('edudevice.scope',true),'')
  OR current_setting('edudevice.scope',true) = 'global'
);

ALTER TABLE "OrganizationDomain" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "OrganizationDomain" USING (
  "organizationId" = nullif(current_setting('edudevice.scope',true),'')
  OR current_setting('edudevice.scope',true) = 'global'
);

ALTER TABLE "OrganizationSettings" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "OrganizationSettings" USING (
  "organizationId" = nullif(current_setting('edudevice.scope',true),'')
  OR current_setting('edudevice.scope',true) = 'global'
);

ALTER TABLE "OrganizationMembership" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "OrganizationMembership" USING (
  "organizationId" = nullif(current_setting('edudevice.scope',true),'')
  OR current_setting('edudevice.scope',true) = 'global'
);

ALTER TABLE "AuditLog" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "AuditLog" USING (
  "organizationId" = nullif(current_setting('edudevice.scope',true),'')
  OR current_setting('edudevice.scope',true) = 'global'
);

ALTER TABLE "Invitation" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Invitation" USING (
  "organizationId" = nullif(current_setting('edudevice.scope',true),'')
  OR current_setting('edudevice.scope',true) = 'global'
);

ALTER TABLE "ResourceType" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "ResourceType" USING (
  "organizationId" = nullif(current_setting('edudevice.scope',true),'')
);

ALTER TABLE "DeviceCart" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "DeviceCart" USING (
  "organizationId" = nullif(current_setting('edudevice.scope',true),'')
);

ALTER TABLE "Device" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Device" USING (
  "organizationId" = nullif(current_setting('edudevice.scope',true),'')
);

ALTER TABLE "Building" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Building" USING (
  "organizationId" = nullif(current_setting('edudevice.scope',true),'')
);

ALTER TABLE "Room" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Room" USING (
  "organizationId" = nullif(current_setting('edudevice.scope',true),'')
);

ALTER TABLE "Schedule" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Schedule" USING (
  "organizationId" = nullif(current_setting('edudevice.scope',true),'')
);

ALTER TABLE "ClosedDay" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "ClosedDay" USING (
  "organizationId" = nullif(current_setting('edudevice.scope',true),'')
);

ALTER TABLE "Booking" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Booking" USING (
  "organizationId" = nullif(current_setting('edudevice.scope',true),'')
);

ALTER TABLE "BookingItem" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "BookingItem" USING (
  "organizationId" = nullif(current_setting('edudevice.scope',true),'')
);

ALTER TABLE "Checkout" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Checkout" USING (
  "organizationId" = nullif(current_setting('edudevice.scope',true),'')
);

ALTER TABLE "DeviceUsage" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "DeviceUsage" USING (
  "organizationId" = nullif(current_setting('edudevice.scope',true),'')
);

ALTER TABLE "Maintenance" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Maintenance" USING (
  "organizationId" = nullif(current_setting('edudevice.scope',true),'')
);

ALTER TABLE "Notification" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Notification" USING (
  "organizationId" = nullif(current_setting('edudevice.scope',true),'')
);
COMMIT;
