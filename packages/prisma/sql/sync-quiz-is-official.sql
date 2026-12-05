-- Keep "Quiz"."isOfficial" (author is a superadmin) in step with role
-- changes. Installed by migration 20261205000001_public_quiz_library; a fresh
-- install is baselined with `db push` (which runs no migration SQL), so
-- scripts/deploy.mjs applies this file there. Keep the two identical.
CREATE OR REPLACE FUNCTION "sync_quiz_is_official"() RETURNS trigger AS $$
BEGIN
  UPDATE "Quiz"
  SET "isOfficial" = (NEW."role" = 'superadmin')
  WHERE "userId" = NEW."id"
    AND "isOfficial" IS DISTINCT FROM (NEW."role" = 'superadmin');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "users_role_sync_quiz_is_official" ON "users";
CREATE TRIGGER "users_role_sync_quiz_is_official"
AFTER UPDATE OF "role" ON "users"
FOR EACH ROW
WHEN (OLD."role" IS DISTINCT FROM NEW."role")
EXECUTE FUNCTION "sync_quiz_is_official"();
