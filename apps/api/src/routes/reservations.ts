import { Router } from "express";
import { prisma } from "../db";
import { sendAlert } from "../alerts";

const router = Router();

function makeRef(): string {
  return "SKH-" + Math.floor(10000 + Math.random() * 89999);
}

// POST /api/reservations: £99 hold on a vehicle. The car shows as reserved straight away.
router.post("/", async (req, res) => {
  const { name, email, phone, vehicleId } = req.body ?? {};
  if (!name || !email || !phone || !vehicleId) {
    return res.status(400).json({ error: "name, email, phone and vehicleId are required" });
  }
  try {
    const vehicle = await prisma.vehicle.findUnique({ where: { id: vehicleId } });
    if (!vehicle) return res.status(404).json({ error: "Vehicle not found" });
    if (vehicle.slug.startsWith("example-")) {
      return res.status(409).json({ error: "This is an example listing and can't be reserved" });
    }
    if (vehicle.status !== "AVAILABLE") {
      return res.status(409).json({ error: "Sorry, this car is no longer available to reserve" });
    }

    // Only one reservation can win: the car moves to RESERVED only if it is still available.
    const reservation = await prisma.$transaction(async (tx) => {
      const held = await tx.vehicle.updateMany({ where: { id: vehicleId, status: "AVAILABLE" }, data: { status: "RESERVED" } });
      if (held.count === 0) return null;
      return tx.reservation.create({ data: { ref: makeRef(), name, email, phone, vehicleId } });
    });
    if (!reservation) {
      return res.status(409).json({ error: "Sorry, this car is no longer available to reserve" });
    }
    res.status(201).json({ ref: reservation.ref, createdAt: reservation.createdAt });
    void sendAlert(
      `£99 reservation: ${vehicle.name}`,
      [
        ["Reference", reservation.ref],
        ["Car", `${vehicle.name} (£${vehicle.price.toLocaleString("en-GB")})`],
        ["Name", name],
        ["Phone", phone],
        ["Email", email],
      ],
      "The car is now marked Reserved on the website. Call them to confirm and take the deposit.",
      email,
    );
  } catch (err) {
    console.error("POST /api/reservations failed:", err);
    res.status(500).json({ error: "Could not create reservation" });
  }
});

export default router;
