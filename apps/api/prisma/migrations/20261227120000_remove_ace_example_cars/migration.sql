-- Removes five of the six example cars from ACE's website and keeps the Range Rover Sport. Every business's
-- section runs this file, but only ACE's is called "ace_site". Copies of an example end in -1, -2 and so on.
-- Deleting a car deletes the reservations made on it, so those are first copied to the enquiries, where the
-- customer's details stay in the Website Inbox. Enquiries about these cars stay too, without the car.
DO $$
DECLARE
  gone CONSTANT text := '^example-(bmw-m4-competition|audi-rs6-avant|land-rover-defender-octa|vw-golf-r|porsche-macan)(-[0-9]+)?$';
BEGIN
  IF current_schema() = 'ace_site' THEN
    LOCK TABLE "Reservation" IN SHARE ROW EXCLUSIVE MODE; -- none can arrive between the copy and the delete

    INSERT INTO "Enquiry" (id, "createdAt", name, email, phone, division, message, status)
    SELECT 'reservation-' || r.id, r."createdAt", r.name, r.email, r.phone, 'general',
           '£' || r.amount || ' reservation on ' || v.name || ' (ref ' || r.ref || ', ' || r.status
             || '). This was one of the website''s example cars, since removed.',
           CASE r.status WHEN 'confirmed' THEN 'replied' WHEN 'cancelled' THEN 'lost' ELSE 'new' END
    FROM "Reservation" r JOIN "Vehicle" v ON v.id = r."vehicleId"
    WHERE v.slug ~ gone
    ON CONFLICT (id) DO NOTHING;

    DELETE FROM "Vehicle" WHERE slug ~ gone;
  END IF;
END $$;
