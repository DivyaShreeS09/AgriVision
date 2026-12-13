const DAY = 86400000;

function analyzeActivity(listings, now = new Date()) {
  const cutoff = now.getTime() - 30 * DAY;
  const crops = new Map();

  for (const listing of listings) {
    if (listing.unit !== "kg") continue;

    const crop = String(listing.cropName || "")
      .normalize("NFKC").trim().toLowerCase();

    if (!crop) continue;

    if (!crops.has(crop)) {
      crops.set(crop, {
        crop,
        available_kg: 0,
        reserved_kg: 0,
        dispatched_kg: 0,
        received_kg: 0,
        cancelled_kg: 0,
        orders: 0
      });
    }

    const row = crops.get(crop);

    if (
      listing.status === "available" &&
      Number.isFinite(listing.quantity) &&
      listing.quantity >= 0
    ) {
      row.available_kg += listing.quantity;
    }

    for (const order of listing.orders || []) {
      if (!Number.isFinite(order.quantityKg) ||
          order.quantityKg <= 0) continue;

      const reservation = order.events?.find(
        event => event.status === "reserved"
      );

      const time = new Date(reservation?.at).getTime();

      if (!Number.isFinite(time) ||
          time < cutoff ||
          time > now.getTime()) continue;

      const key = {
        reserved: "reserved_kg",
        dispatched: "dispatched_kg",
        received: "received_kg",
        cancelled: "cancelled_kg"
      }[order.status];

      if (!key) continue;

      row[key] += order.quantityKg;
      row.orders++;
    }
  }

  const results = [...crops.values()].map(row => ({
    ...row,
    non_cancelled_kg:
      row.reserved_kg +
      row.dispatched_kg +
      row.received_kg,
    cancellation_share:
      row.orders > 0 &&
      row.cancelled_kg +
      row.reserved_kg +
      row.dispatched_kg +
      row.received_kg > 0
        ? row.cancelled_kg / (
            row.cancelled_kg +
            row.reserved_kg +
            row.dispatched_kg +
            row.received_kg
          )
        : null
  }));

  return {
    status: results.length ? "available" : "unavailable",
    simulation: true,
    generated_at: now.toISOString(),
    period_days: 30,
    crops: results.sort(
      (a,b) => a.crop.localeCompare(b.crop)
    ),
    regional_demand: {
      status: "unavailable",
      reason: "Verified regional trading quantities are required."
    },
    limitations: [
      "Activity describes simulated AgriSphere orders only.",
      "Available inventory is a current snapshot.",
      "Order quantities are grouped by current fulfillment status.",
      "Only reservations created in the last 30 days are included.",
      "Cancellation share is measured by quantity, not order count.",
      "These records do not establish regional demand or revenue."
    ]
  };
}

module.exports = { analyzeActivity };
