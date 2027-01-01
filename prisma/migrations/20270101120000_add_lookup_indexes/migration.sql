-- CreateIndex
CREATE INDEX "Attendee_userId_idx" ON "Attendee"("userId");

-- CreateIndex
CREATE INDEX "Copy_gameId_idx" ON "Copy"("gameId");

-- CreateIndex
CREATE INDEX "CheckOut_copyId_checkOut_idx" ON "CheckOut"("copyId", "checkOut");

-- CreateIndex
CREATE INDEX "CheckOut_attendeeId_idx" ON "CheckOut"("attendeeId");

-- CreateIndex
CREATE INDEX "Player_attendeeId_idx" ON "Player"("attendeeId");
