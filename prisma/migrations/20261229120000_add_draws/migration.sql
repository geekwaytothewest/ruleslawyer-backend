-- CreateTable
CREATE TABLE "Draw" (
    "id" SERIAL NOT NULL,
    "collectionId" INTEGER NOT NULL,
    "conventionId" INTEGER NOT NULL,
    "drawnAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "drawnById" INTEGER NOT NULL,
    "minDuration" DOUBLE PRECISION,
    "maxDuration" DOUBLE PRECISION,
    "certifiedAt" TIMESTAMP(3),
    "certifiedById" INTEGER,
    "voidedAt" TIMESTAMP(3),
    "voidReason" TEXT,

    CONSTRAINT "Draw_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DrawWin" (
    "id" SERIAL NOT NULL,
    "drawId" INTEGER NOT NULL,
    "copyId" INTEGER NOT NULL,
    "attendeeId" INTEGER NOT NULL,
    "checkOutId" INTEGER NOT NULL,

    CONSTRAINT "DrawWin_pkey" PRIMARY KEY ("id")
);

-- One draw that is not voided per collection. Written by hand: the Prisma
-- schema has no equivalent for this partial index.
CREATE UNIQUE INDEX "Draw_collectionId_active_key" ON "Draw"("collectionId") WHERE "voidedAt" IS NULL;

-- CreateIndex
CREATE INDEX "Draw_collectionId_idx" ON "Draw"("collectionId");

-- CreateIndex
CREATE UNIQUE INDEX "DrawWin_drawId_copyId_key" ON "DrawWin"("drawId", "copyId");

-- CreateIndex
CREATE UNIQUE INDEX "DrawWin_drawId_attendeeId_key" ON "DrawWin"("drawId", "attendeeId");

-- AddForeignKey
ALTER TABLE "Draw" ADD CONSTRAINT "Draw_collectionId_fkey" FOREIGN KEY ("collectionId") REFERENCES "Collection"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Draw" ADD CONSTRAINT "Draw_conventionId_fkey" FOREIGN KEY ("conventionId") REFERENCES "Convention"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Draw" ADD CONSTRAINT "Draw_drawnById_fkey" FOREIGN KEY ("drawnById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Draw" ADD CONSTRAINT "Draw_certifiedById_fkey" FOREIGN KEY ("certifiedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DrawWin" ADD CONSTRAINT "DrawWin_drawId_fkey" FOREIGN KEY ("drawId") REFERENCES "Draw"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DrawWin" ADD CONSTRAINT "DrawWin_copyId_fkey" FOREIGN KEY ("copyId") REFERENCES "Copy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DrawWin" ADD CONSTRAINT "DrawWin_attendeeId_fkey" FOREIGN KEY ("attendeeId") REFERENCES "Attendee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DrawWin" ADD CONSTRAINT "DrawWin_checkOutId_fkey" FOREIGN KEY ("checkOutId") REFERENCES "CheckOut"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
