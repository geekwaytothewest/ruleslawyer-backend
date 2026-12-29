-- Restoring a dump over a database that already had this migration drops the
-- tables but leaves the enum behind. Fails, changing nothing, if it is in use.
DROP TYPE IF EXISTS "DrawType";

-- CreateEnum
CREATE TYPE "DrawType" AS ENUM ('PLAY_AND_WIN', 'DOOR_PRIZES');

-- AlterTable
ALTER TABLE "Draw" ADD COLUMN     "geekGuidesOnly" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "type" "DrawType" NOT NULL DEFAULT 'PLAY_AND_WIN';

-- AlterTable
ALTER TABLE "DrawWin" ALTER COLUMN "checkOutId" DROP NOT NULL;
