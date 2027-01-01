-- CreateIndex
CREATE INDEX "CheckOut_checkIn_checkOut_idx" ON "CheckOut"("checkIn", "checkOut");

-- CreateIndex
CREATE INDEX "DrawWin_attendeeId_idx" ON "DrawWin"("attendeeId");

-- CreateIndex
CREATE INDEX "UserConventionPermissions_conventionId_idx" ON "UserConventionPermissions"("conventionId");
