-- Remove the eight demo cars from the old seed. Real stock is now published from the admin
-- (Stock > car > Website), whose web addresses end in the car's number, so none match these.
DELETE FROM "Vehicle" WHERE slug IN (
  'ford-fiesta-1-0-ecoboost-zetec',
  'vw-golf-1-5-tsi-match',
  'bmw-320d-m-sport',
  'audi-a3-35-tfsi-s-line',
  'vauxhall-corsa-sri',
  'mercedes-a180-amg-line',
  'nissan-qashqai-acenta',
  'toyota-yaris-hybrid'
);
