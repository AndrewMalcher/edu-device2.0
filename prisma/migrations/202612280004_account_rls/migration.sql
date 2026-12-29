BEGIN;
-- The global directory is shared. A tenant may read its own members. Invites
-- need an exact-address lookup to associate an account without changing it.
ALTER TABLE "User" ENABLE ROW LEVEL SECURITY;
CREATE POLICY directory_visibility ON "User" FOR SELECT USING (
  current_setting('edudevice.scope',true) = 'global'
  OR (
    nullif(current_setting('edudevice.scope',true),'') IS NOT NULL
    AND (
      email = current_setting('edudevice.invitee',true)
      OR EXISTS (
        SELECT 1 FROM "OrganizationMembership" m
        WHERE m."userId" = "User".id
          AND m."organizationId" = current_setting('edudevice.scope',true)
      )
    )
  )
);
-- Prisma sends explicit column defaults. Global admins can only be provisioned
-- outside the runtime role. Column grants also prohibit updates to superAdmin.
CREATE POLICY account_creation ON "User" FOR INSERT WITH CHECK (
  NOT "superAdmin" AND "googleId" IS NULL AND (
    current_setting('edudevice.scope',true) = 'global'
    OR email = current_setting('edudevice.invitee',true)
  )
);
CREATE POLICY account_update ON "User" FOR UPDATE USING (
  current_setting('edudevice.scope',true) = 'global'
  OR id = current_setting('edudevice.actor',true)
);
COMMIT;
