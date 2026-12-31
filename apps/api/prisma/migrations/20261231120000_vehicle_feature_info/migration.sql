-- What goes with a car's features, set by the dealer kit: { "top": [keys to show first], "audio": "Bose", "wheels": 19 }.
ALTER TABLE "Vehicle" ADD COLUMN "featureInfo" JSONB NOT NULL DEFAULT '{}';
