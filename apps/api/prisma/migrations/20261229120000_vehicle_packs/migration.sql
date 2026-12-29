-- "Main packs" on the car page (trim and packs), set by the dealer kit: [{ "name", "includes": [...] }].
ALTER TABLE "Vehicle" ADD COLUMN "packs" JSONB NOT NULL DEFAULT '[]';
