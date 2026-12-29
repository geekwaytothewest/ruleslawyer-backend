-- Fails if an attendee has already won more than one copy in a collection.
-- To find any before deploying:
--   SELECT "collectionId", "winnerId", count(*) FROM "Copy"
--   WHERE "winnerId" IS NOT NULL GROUP BY 1, 2 HAVING count(*) > 1;

-- CreateIndex
CREATE UNIQUE INDEX "Copy_collectionId_winnerId_key" ON "Copy"("collectionId", "winnerId");
