const transitions = {
  reserved: ["dispatched", "cancelled"],
  dispatched: ["received"],
  received: [],
  cancelled: [],
};

const timestamp = (value) =>
  value instanceof Date ? value.getTime() : typeof value === "string" ? Date.parse(value) : NaN;

function publicInspection(value) {
  if (!value) return null;

  const time = timestamp(value.at);

  if (!Number.isFinite(time)) return null;

  if (!["satisfactory", "damaged", "mixed", "not_assessed"].includes(value.condition)) return null;

  return {
    condition: value.condition,
    notes: value.notes || "",
    at: new Date(time).toISOString(),
    verification: "participant_declared",
  };
}

function traceOrder(listing, order) {
  const events = [];
  const issues = [];
  let previous = null;
  const listedAt = timestamp(listing.createdAt);
  const delistedAt = timestamp(listing.delistedAt);
  if (Number.isFinite(listedAt) && Number.isFinite(delistedAt) && delistedAt < listedAt)
    issues.push("Listing removal precedes creation");
  let previousTime = Number.isFinite(listedAt) ? listedAt : -Infinity;

  for (const event of order.events || []) {
    const time = timestamp(event.at);

    if (!Number.isFinite(time)) {
      issues.push("Invalid event timestamp");
      continue;
    }

    if (time < previousTime) {
      issues.push("Events are not chronological");
    }

    if (previous === null ? event.status !== "reserved" : !transitions[previous]?.includes(event.status)) {
      issues.push("Invalid fulfillment transition");
    }

    const delta = event.inventoryDeltaKg;
    if (
      delta != null &&
      !(
        (event.status === "reserved" && delta === -order.quantityKg) ||
        (event.status === "cancelled" && delta === order.quantityKg)
      )
    )
      issues.push("Inventory change does not match the order event");

    events.push({
      status: event.status,
      at: new Date(time).toISOString(),
      ...(Number.isFinite(delta) ? { inventory_delta_kg: delta } : {}),
    });

    previous = event.status;
    previousTime = time;
  }

  if (previous !== order.status) {
    issues.push("Recorded status does not match event history");
  }

  const quantity = order.quantityKg;

  if (!Number.isFinite(quantity) || quantity <= 0) {
    issues.push("Invalid order quantity");
  }

  const harvestTime = timestamp(listing.harvestDate);

  return {
    status: issues.length ? "inconsistent" : "available",
    simulation: true,
    batch_reference: String(listing._id),
    order_reference: String(order._id),
    crop: listing.cropName,
    listed_at: Number.isFinite(listedAt) ? new Date(listedAt).toISOString() : null,
    delisted_at: Number.isFinite(delistedAt) ? new Date(delistedAt).toISOString() : null,
    quantity_kg: Number.isFinite(quantity) && quantity > 0 ? quantity : null,
    harvest_date: Number.isFinite(harvestTime) ? new Date(harvestTime).toISOString() : null,
    quality: {
      grade: listing.qualityGrade || null,
      verification: "seller_declared",
      seller_inspection: publicInspection(order.sellerInspection),
      buyer_inspection: publicInspection(order.buyerInspection),
    },
    fulfillment_status: order.status,
    events: events.sort((a, b) => a.at.localeCompare(b.at)),
    issues,
    limitations: [
      "This is an account-confirmed simulated fulfillment record.",
      "Quality grade is seller-declared, not laboratory-certified.",
      "Inspection records are participant declarations, not independent measurements.",
      "Dispatch and receipt are not independently verified.",
      "A listing reference does not certify physical crop origin.",
    ],
  };
}

module.exports = { traceOrder };
