import { Router } from "express";
import { notify } from "../alerts";
import { siteOf, type Site } from "../businesses";
import { push } from "../push";

const router = Router();

function makeRef(key: string): string {
  return `${key.toUpperCase()}-` + Math.floor(10000 + Math.random() * 89999);
}

const tell = (site: Site, r: { id: string; ref: string; amount: number }, name: string, car: string) =>
  void push(site, "reservations", {
    title: `New reservation: ${car}`, body: `${name}, £${r.amount}, ref ${r.ref}`, tag: `reservation:${r.id}`, url: "/admin/inbox",
  });

// POST /api/reservations: £99 hold on a vehicle. The car shows as reserved straight away.
router.post("/", async (req, res) => {
  const site = siteOf(res);
  const { prisma } = site;
  const { name, email, phone, vehicleId } = req.body ?? {};
  if (!name || !email || !phone || !vehicleId) {
    return res.status(400).json({ error: "name, email, phone and vehicleId are required" });
  }
  try {
    const vehicle = await prisma.vehicle.findUnique({ where: { id: vehicleId } });
    if (!vehicle) return res.status(404).json({ error: "Vehicle not found" });
    if (vehicle.status !== "AVAILABLE") {
      return res.status(409).json({ error: "Sorry, this car is no longer available to reserve" });
    }

    // Example listings can be reserved to try the site out (it lands in the inbox like any other),
    // but the car stays available, so the demo can be repeated and no one sees it stuck on Reserved.
    if (vehicle.slug.startsWith("example-")) {
      const demo = await prisma.reservation.create({ data: { ref: makeRef(site.business.key), name, email, phone, vehicleId } });
      res.status(201).json({ ref: demo.ref, createdAt: demo.createdAt });
      return tell(site, demo, name, vehicle.name);
    }

    // Only one reservation can win: the car moves to RESERVED only if it is still available.
    const reservation = await prisma.$transaction(async (tx) => {
      const held = await tx.vehicle.updateMany({ where: { id: vehicleId, status: "AVAILABLE" }, data: { status: "RESERVED" } });
      if (held.count === 0) return null;
      return tx.reservation.create({ data: { ref: makeRef(site.business.key), name, email, phone, vehicleId } });
    });
    if (!reservation) {
      return res.status(409).json({ error: "Sorry, this car is no longer available to reserve" });
    }
    res.status(201).json({ ref: reservation.ref, createdAt: reservation.createdAt });
    tell(site, reservation, name, vehicle.name);
    const carLine = `${vehicle.name} (£${vehicle.price.toLocaleString("en-GB")})`;
    void notify(site, {
      type: "reservation",
      subject: `£99 reservation: ${vehicle.name}`,
      rows: [
        ["Reference", reservation.ref],
        ["Car", carLine],
        ["Name", name],
        ["Phone", phone],
        ["Email", email],
      ],
      message: "The car is now marked Reserved on the website. Call them to confirm and take the deposit.",
      customer: { name, email },
      customerRows: [["Reference", reservation.ref], ["Car", carLine]],
    });
  } catch (err) {
    console.error("POST /api/reservations failed:", err);
    res.status(500).json({ error: "Could not create reservation" });
  }
});

export default router;
