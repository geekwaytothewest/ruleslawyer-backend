-- AlterTable
ALTER TABLE "UserConventionPermissions" ADD COLUMN     "librarian" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "UserOrganizationPermissions" ADD COLUMN     "librarian" BOOLEAN NOT NULL DEFAULT false;

-- The librarian role takes over the access that came with being a geek guide,
-- so everyone who has that access now keeps it.
UPDATE "UserConventionPermissions" SET "librarian" = true WHERE "geekGuide";
UPDATE "UserOrganizationPermissions" SET "librarian" = true WHERE "geekGuide";
