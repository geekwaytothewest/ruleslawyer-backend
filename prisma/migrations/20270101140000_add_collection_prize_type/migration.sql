-- AlterTable
ALTER TABLE "Collection" ADD COLUMN "prizeType" "DrawType";

-- Collections that allow winning are for Play and Win, unless they have already
-- been drawn: then they are for whatever was drawn.
UPDATE "Collection" AS c
SET "prizeType" = COALESCE(
  (
    SELECT d."type" FROM "Draw" AS d
    WHERE d."collectionId" = c."id" AND d."voidedAt" IS NULL
  ),
  'PLAY_AND_WIN'
)
WHERE c."allowWinning";
