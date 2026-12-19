-- Number plate (shown only when the dealer switches it on for the car) and the
-- "Features & comfort" list for the car page, both set by the dealer kit.
ALTER TABLE "Vehicle" ADD COLUMN "reg" TEXT;
ALTER TABLE "Vehicle" ADD COLUMN "features" TEXT[] DEFAULT ARRAY[]::TEXT[];
