-- Removes the six example cars from SKH's website. ACE keeps its own: every business's section runs this
-- file, but only SKH's is called "public".
-- Deleting a car deletes the reservations made on it, so those are first copied to the enquiries, where the
-- customer's details stay in the Website Inbox. Enquiries about these cars stay too, without the car.
DO $$
BEGIN
  IF current_schema() = 'public' THEN
    LOCK TABLE "Reservation" IN SHARE ROW EXCLUSIVE MODE; -- none can arrive between the copy and the delete

    INSERT INTO "Enquiry" (id, "createdAt", name, email, phone, division, message, status)
    SELECT 'reservation-' || r.id, r."createdAt", r.name, r.email, r.phone, 'general',
           '£' || r.amount || ' reservation on ' || v.name || ' (ref ' || r.ref || ', ' || r.status
             || '). This was one of the website''s example cars, since removed.',
           CASE r.status WHEN 'confirmed' THEN 'replied' WHEN 'cancelled' THEN 'lost' ELSE 'new' END
    FROM "Reservation" r JOIN "Vehicle" v ON v.id = r."vehicleId"
    WHERE v.slug LIKE 'example-%'
    ON CONFLICT (id) DO NOTHING;

    DELETE FROM "Vehicle" WHERE slug LIKE 'example-%';
  END IF;
END $$;
