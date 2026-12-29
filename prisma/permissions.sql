-- Substitute the existing non-owner runtime role for edudevice_app.
GRANT USAGE ON SCHEMA public TO edudevice_app;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO edudevice_app;
REVOKE SELECT ON "_prisma_migrations" FROM edudevice_app;
GRANT INSERT, UPDATE ON "Organization","OrganizationDomain","OrganizationSettings","OrganizationMembership","GlobalSettings","AuthSession","Invitation","RateLimit" TO edudevice_app;
GRANT DELETE ON "OrganizationDomain","RateLimit" TO edudevice_app;
GRANT INSERT ON "AuditLog" TO edudevice_app;
GRANT UPDATE ("readAt","updatedAt") ON "Notification" TO edudevice_app;
GRANT INSERT ("id","email","name","updatedAt","createdAt","superAdmin","active","notifications","theme"), UPDATE ("googleId","name","image","lastLoginAt","acceptedAt","theme","notifications","updatedAt") ON "User" TO edudevice_app;

GRANT INSERT,UPDATE ON "Device","ResourceType","DeviceCart","Building","Room","ReservableSpace","Maintenance","InventoryImport" TO edudevice_app;
GRANT INSERT ON "DeviceMovement","DeviceStatusHistory","InventoryImportItem","DeviceIncident" TO edudevice_app;
