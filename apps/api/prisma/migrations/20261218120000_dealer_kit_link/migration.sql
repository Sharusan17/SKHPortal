-- Dealer kit and website linked: old price for "Price reduced", page views per car, and
-- website settings (hours, contact details, announcement) edited from the dealer kit.
ALTER TABLE "Vehicle" ADD COLUMN "wasPrice" INTEGER;
ALTER TABLE "Vehicle" ADD COLUMN "views" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "SiteSetting" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SiteSetting_pkey" PRIMARY KEY ("key")
);

-- Cars already reserved online but still shown as available are marked reserved.
UPDATE "Vehicle" v SET "status" = 'RESERVED'
WHERE v."status" = 'AVAILABLE'
  AND EXISTS (SELECT 1 FROM "Reservation" r WHERE r."vehicleId" = v."id" AND r."status" IN ('pending', 'confirmed'));
