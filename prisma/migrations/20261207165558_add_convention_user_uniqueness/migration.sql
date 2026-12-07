/*
  Warnings:

  - A unique constraint covering the columns `[conventionId,userId]` on the table `Attendee` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateIndex
CREATE UNIQUE INDEX "Attendee_conventionId_userId_key" ON "Attendee"("conventionId", "userId");
