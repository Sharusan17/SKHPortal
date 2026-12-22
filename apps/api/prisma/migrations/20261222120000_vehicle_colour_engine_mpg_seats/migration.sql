-- More for the car page's Specification box, set by the dealer kit. Blank ones aren't shown.
ALTER TABLE "Vehicle" ADD COLUMN "colour" TEXT;
ALTER TABLE "Vehicle" ADD COLUMN "engineCc" INTEGER;
ALTER TABLE "Vehicle" ADD COLUMN "mpg" DOUBLE PRECISION;
ALTER TABLE "Vehicle" ADD COLUMN "seats" INTEGER;

-- The example listings (not for sale): colours from their photos, typical figures for each model.
UPDATE "Vehicle" SET "colour" = 'Grey', "engineCc" = 2993, "mpg" = 28.8, "seats" = 4 WHERE slug = 'example-bmw-m4-competition';
UPDATE "Vehicle" SET "colour" = 'Green', "engineCc" = 3996, "mpg" = 22.6, "seats" = 5 WHERE slug = 'example-audi-rs6-avant';
UPDATE "Vehicle" SET "colour" = 'Black', "engineCc" = 2993, "mpg" = 31, "seats" = 5 WHERE slug = 'example-range-rover-sport';
UPDATE "Vehicle" SET "colour" = 'Grey', "engineCc" = 4395, "mpg" = 21.1, "seats" = 5 WHERE slug = 'example-land-rover-defender-octa';
UPDATE "Vehicle" SET "colour" = 'Blue', "engineCc" = 1984, "mpg" = 36.2, "seats" = 5 WHERE slug = 'example-vw-golf-r';
UPDATE "Vehicle" SET "colour" = 'White', "engineCc" = 1984, "mpg" = 26.2, "seats" = 5 WHERE slug = 'example-porsche-macan';
