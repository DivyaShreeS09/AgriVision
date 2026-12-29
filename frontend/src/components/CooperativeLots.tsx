"use client";
import { cropInTamil } from "@/services/crops";
import { useRef, useState, useSyncExternalStore } from "react";
import { qrcodegen } from "@/vendor/qrcodegen";
import { useApi } from "@/hooks/useApi";
import { backendApi, errorMessage } from "@/services/api";
import { orderStage } from "@/services/orders";
import { useLanguage } from "./providers/Language";
import { actionClass, quietActionClass, fieldClass } from "./ui/Workspace";
type Inspection = { condition: string; at: string };
type Link = {
  id: string;
  orderId: string;
  status: string;
  sharingActive: boolean;
  crop: string;
  grade: string;
  quantityKg: number;
  orderStatus: string;
  canAccept: boolean;
  canRevoke: boolean;
  sellerInspection?: Inspection;
  buyerInspection?: Inspection;
  consentHistory: { status: string; at: string }[];
  orderEvents: { status: string; at: string }[];
};
type Lot = {
  _id: string;
  name: string;
  crop: string;
  revision: number;
  totalKg: number;
  canOrganize: boolean;
  links: Link[];
  transport?: {
    scheduledAt: string;
    fromDistrict: string;
    toDistrict: string;
    vehicleReference: string;
    notes: string;
  };
  events: { id: string; kind: string; at: string }[];
};
const subscribe = () => () => {};
function TraceQr({ id }: { id: string }) {
  const { text } = useLanguage(),
    origin = useSyncExternalStore(
      subscribe,
      () => window.location.origin,
      () => "",
    ),
    href = origin ? origin + "/action-rooms?lot=" + id : "";
  if (!href) return null;
  const qr = qrcodegen.QrCode.encodeText(href, qrcodegen.QrCode.Ecc.MEDIUM),
    paths = [];
  for (let y = 0; y < qr.size; y++)
    for (let x = 0; x < qr.size; x++) if (qr.getModule(x, y)) paths.push(`M${x + 4},${y + 4}h1v1h-1z`);
  return (
    <figure className="my-3">
      <svg
        role="img"
        aria-label={text("QR code for authenticated lot trace", "அங்கீகரிக்கப்பட்ட தொகுப்புத் தடத்திற்கான QR குறியீடு")}
        width="180"
        height="180"
        viewBox={`0 0 ${qr.size + 8} ${qr.size + 8}`}
        shapeRendering="crispEdges"
      >
        <title>{text("Protected lot trace", "பாதுகாக்கப்பட்ட தொகுப்புத் தடம்")}</title>
        <rect width="100%" height="100%" fill="white" />
        <path d={paths.join("")} fill="black" />
      </svg>
      <figcaption>
        <a className="underline break-all" href={href}>
          {text("Open protected trace", "பாதுகாக்கப்பட்ட தடத்தைத் திறக்கவும்")}
        </a>
        <p>
          {text(
            "The QR contains only a link. Login and room membership are required; it does not expose trade prices or personal details.",
            "QR இணைப்பை மட்டும் கொண்டுள்ளது. உள்நுழைவும் அறை உறுப்புரிமையும் தேவை; வணிக விலைகளோ தனிப்பட்ட விவரங்களோ வெளியிடப்படாது.",
          )}
        </p>
      </figcaption>
    </figure>
  );
}
const linkStage: Record<string, [string, string]> = {
  pending: ["Waiting for the buyer", "வாங்குபவருக்காகக் காத்திருக்கிறது"],
  accepted: ["Shared in this room", "இந்த அறையில் பகிரப்பட்டது"],
  revoked: ["No longer shared", "பகிர்வு நிறுத்தப்பட்டது"],
};
export default function CooperativeLots({ roomId }: { roomId?: string }) {
  const { text, language } = useLanguage(),
    [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    pending = useRef<Record<string, string>>({});
  const statusLabel = (value: string) =>
    ({
      pending: text("Awaiting buyer consent", "வாங்குபவரின் ஒப்புதல் தேவை"),
      accepted: text("Sharing agreed", "பகிர ஒப்புதல்"),
      revoked: text("Sharing withdrawn", "பகிர்வு நிறுத்தப்பட்டது"),
      reserved: text("Order reserved", "ஆர்டர் ஒதுக்கப்பட்டது"),
      dispatched: text("Dispatched", "அனுப்பப்பட்டது"),
      received: text("Received", "பெறப்பட்டது"),
      cancelled: text("Cancelled", "ரத்தானது"),
      seller_proposal: text("Seller proposed sharing", "விற்பனையாளர் பகிர முன்மொழிந்தார்"),
      buyer_consent: text("Buyer consent recorded", "வாங்குபவரின் ஒப்புதல் பதிவானது"),
      consent_revoked: text("Sharing consent withdrawn", "பகிர்வு ஒப்புதல் நிறுத்தப்பட்டது"),
    })[value] || value;
  const stamp = (value: string) =>
    Number.isFinite(Date.parse(value))
      ? new Intl.DateTimeFormat(language === "ta" ? "ta-IN" : "en-IN", {
          timeZone: "Asia/Kolkata",
          dateStyle: "medium",
          timeStyle: "short",
        }).format(new Date(value)) + " IST"
      : text("Date not available", "தேதி கிடைக்கவில்லை");
  const sharedId = useSyncExternalStore(
      subscribe,
      () => new URLSearchParams(window.location.search).get("lot") || "",
      () => "",
    ),
    validShared = /^[a-f0-9]{24}$/.test(sharedId);
  const list = useApi<Lot[]>(open && roomId ? "/cooperative-lots?roomId=" + roomId : null),
    shared = useApi<Lot>(!roomId && validShared ? "/cooperative-lots/" + sharedId : null);
  const profile = useApi<{ id: string }>(open && roomId ? "/users/me" : null),
    orders = useApi<
      {
        _id: string;
        farmerId: string;
        cropName: string;
        order: { _id: string; quantityKg: number; status: string };
      }[]
    >(open && roomId ? "/marketplace/orders" : null);
  const token = (key: string) => pending.current[key] || (pending.current[key] = crypto.randomUUID());
  const lots = roomId ? list.data || [] : shared.data ? [shared.data] : [];
  async function mutate(key: string, path: string, body: unknown, put = false) {
    setBusy(true);
    setError("");
    try {
      await (put ? backendApi.put(path, body) : backendApi.post(path, body));
      delete pending.current[key];
      list.reload();
      shared.reload();
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  if (!roomId && !validShared) return null;
  return (
    <details
      className="vision-panel p-5"
      open={!roomId || undefined}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary className="cursor-pointer font-semibold">
        {text("Cooperative lots and transport planning", "கூட்டுறவு தொகுப்புகளும் போக்குவரத்துத் திட்டமிடலும்")}
      </summary>
      <p>
        {text(
          "Educational simulation. Aggregate existing reserved orders only after both trade parties consent. This does not reserve stock again or make a real commercial transaction.",
          "கல்விக்கான ஒத்திகை. இரு வணிகப் பங்காளிகளும் ஒப்புக்கொண்ட பிறகே ஏற்கெனவே ஒதுக்கிய ஆர்டர்களை ஒருங்கிணைக்கவும். இது சரக்கை மீண்டும் ஒதுக்கவோ உண்மையான வணிகம் செய்யவோ இல்லை.",
        )}
      </p>
      <p>
        {text(
          "Grades and inspection conditions are participant statements, not certification. Account contact fields and prices are excluded; keep personal details out of free-text logistics notes.",
          "தரமும் ஆய்வு நிலையும் பங்கேற்பாளர் கருத்துகள் மட்டுமே; சான்றிதழ் அல்ல. கணக்குத் தொடர்பு விவரங்களும் விலைகளும் விலக்கப்பட்டுள்ளன; போக்குவரத்துக் குறிப்புகளில் தனிப்பட்ட விவரம் சேர்க்க வேண்டாம்.",
        )}
      </p>
      {(error || list.error || shared.error) && <p role="alert">{error || list.error || shared.error}</p>}
      <button
        type="button"
        className={quietActionClass}
        onClick={() => {
          list.reload();
          shared.reload();
        }}
      >
        {text("Refresh lot trace", "தொகுப்புத் தடத்தைப் புதுப்பிக்கவும்")}
      </button>
      {roomId && (
        <form
          data-writes=""
          className="my-3 grid gap-2"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = event.currentTarget,
              f = new FormData(form);
            if (
              await mutate("create", "/cooperative-lots", {
                requestId: token("create"),
                roomId,
                name: f.get("name"),
                crop: f.get("crop"),
              })
            )
              form.reset();
          }}
        >
          <label>
            {text("Lot name", "தொகுப்புப் பெயர்")}
            <input name="name" required maxLength={120} className={fieldClass} />
          </label>
          <label>
            {text("Lot crop", "தொகுப்பின் பயிர்")}
            <input name="crop" required maxLength={120} className={fieldClass} />
          </label>
          <button disabled={busy} className={actionClass}>
            {text("Create a planning lot", "திட்டத் தொகுப்பை உருவாக்கவும்")}
          </button>
        </form>
      )}
      {lots.map((lot) => (
        <article className="my-5" key={lot._id}>
          <h4 className="font-semibold">
            {lot.name} · {text(lot.crop, cropInTamil(lot.crop))}
          </h4>
          <p>
            {text("Mutually consented, uncancelled quantity", "இருவரும் ஒப்புக்கொண்ட, ரத்தாகாத அளவு")}:{" "}
            {lot.totalKg} kg
          </p>
          <TraceQr id={lot._id} />
          {roomId &&
            !!orders.data?.some(
              (o) =>
                o.farmerId === profile.data?.id &&
                o.order.status !== "cancelled" &&
                !lot.links.some((link) => link.orderId === o.order._id),
            ) && (
              <form
                data-writes=""
                className="grid gap-2"
                onSubmit={async (event) => {
                  event.preventDefault();
                  const f = new FormData(event.currentTarget),
                    [listingId, orderId] = String(f.get("order")).split("~");
                  await mutate("link" + lot._id, `/cooperative-lots/${lot._id}/links`, {
                    requestId: token("link" + lot._id),
                    listingId,
                    orderId,
                    consent: f.get("consent") === "on",
                  });
                }}
              >
                <label>
                  {text("My reserved producer order", "ஒதுக்கப்பட்ட எனது உற்பத்தியாளர் ஆர்டர்")}
                  <select
                    aria-label={text("My reserved producer order", "ஒதுக்கப்பட்ட எனது உற்பத்தியாளர் ஆர்டர்")}
                    name="order"
                    required
                    className={fieldClass}
                  >
                    {orders.data
                      ?.filter(
                        (o) =>
                          o.farmerId === profile.data?.id &&
                          o.order.status !== "cancelled" &&
                          !lot.links.some((link) => link.orderId === o.order._id),
                      )
                      .map((o) => (
                        <option value={o._id + "~" + o.order._id} key={o.order._id}>
                          {o.cropName} · {o.order.quantityKg} kg · {statusLabel(o.order.status)}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  <input type="checkbox" name="consent" required />
                  {text(
                    "Share quantity, grade, inspection and logistical history in this room after buyer consent. No price or contact details are shared.",
                    "வாங்குபவரின் ஒப்புதலுக்குப் பின் அளவு, தரம், ஆய்வு, போக்குவரத்து வரலாற்றை இந்த அறையில் பகிரவும். விலையோ தொடர்பு விவரமோ பகிரப்படாது.",
                  )}
                </label>
                <button disabled={busy} className={actionClass}>
                  {text("Propose contribution", "பங்களிப்பை முன்மொழியவும்")}
                </button>
              </form>
            )}
          <ul>
            {lot.links.map((link) => (
              <li key={link.id} className="my-3">
                {text(link.crop, cropInTamil(link.crop))} · {link.grade} · {link.quantityKg} kg ·{" "}
                {text(...(linkStage[link.status] ?? [link.status, link.status]))} ·{" "}
                {text(...(orderStage[link.orderStatus] ?? [link.orderStatus, link.orderStatus]))}
                {link.canAccept && (
                  <button
                    data-writes=""
                    disabled={busy}
                    className={actionClass}
                    onClick={() =>
                      void mutate(
                        "accept" + link.id,
                        `/cooperative-lots/${lot._id}/links/${link.id}/accept`,
                        {},
                      )
                    }
                  >
                    {text("Consent to room trace sharing", "அறையில் தட விவரங்களைப் பகிர ஒப்புக்கொள்கிறேன்")}
                  </button>
                )}
                {link.canRevoke && (
                  <button
                    data-writes=""
                    disabled={busy}
                    className={quietActionClass}
                    onClick={() =>
                      void mutate(
                        "revoke" + link.id,
                        `/cooperative-lots/${lot._id}/links/${link.id}/revoke`,
                        {},
                      )
                    }
                  >
                    {text("Withdraw sharing", "பகிர்வை நிறுத்தவும்")}
                  </button>
                )}
                {link.status === "accepted" && !link.sharingActive && (
                  <p role="status">
                    {text(
                      "Sharing is paused because a trade party is no longer in this room. The contribution is excluded from group totals.",
                      "வணிகப் பங்காளி இந்த அறையில் இல்லாததால் பகிர்வு நிறுத்தப்பட்டுள்ளது. இந்தப் பங்களிப்பு குழுவின் மொத்தத்தில் சேர்க்கப்படவில்லை.",
                    )}
                  </p>
                )}
                <dl>
                  {(["sellerInspection", "buyerInspection"] as const).map((side) => {
                    const inspection = link[side],
                      condition = inspection
                        ? {
                            satisfactory: text("Satisfactory", "திருப்திகரமானது"),
                            damaged: text("Damaged", "சேதமடைந்தது"),
                            mixed: text("Mixed condition", "கலவையான நிலை"),
                            not_assessed: text("Not assessed", "மதிப்பிடப்படவில்லை"),
                          }[inspection.condition] || text("Unknown condition", "தெரியாத நிலை")
                        : text("Not recorded", "பதிவாகவில்லை");
                    return (
                      <div key={side}>
                        <dt className="font-semibold">
                          {side === "sellerInspection"
                            ? text("Seller inspection statement", "விற்பனையாளர் ஆய்வுக் கருத்து")
                            : text("Buyer inspection statement", "வாங்குபவர் ஆய்வுக் கருத்து")}
                        </dt>
                        <dd>
                          {condition}
                          {inspection?.at ? " · " + stamp(inspection.at) : ""}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
                <ol>
                  {[...link.consentHistory, ...link.orderEvents]
                    .sort((a, b) => a.at.localeCompare(b.at))
                    .map((e, i) => (
                      <li key={i}>
                        {stamp(e.at)} · {statusLabel(e.status)}
                      </li>
                    ))}
                </ol>
              </li>
            ))}
          </ul>
          {lot.canOrganize && (
            <form
              data-writes=""
              className="grid gap-2"
              onSubmit={async (event) => {
                event.preventDefault();
                const f = new FormData(event.currentTarget);
                await mutate(
                  "transport" + lot._id,
                  `/cooperative-lots/${lot._id}/transport`,
                  {
                    revision: lot.revision,
                    scheduledAt: new Date(String(f.get("date"))).toISOString(),
                    fromDistrict: f.get("from"),
                    toDistrict: f.get("to"),
                    vehicleReference: f.get("vehicle"),
                    notes: f.get("notes"),
                  },
                  true,
                );
              }}
            >
              <label>
                {text(
                  "Planned transport time (your local time)",
                  "திட்டமிட்ட போக்குவரத்து நேரம் (உங்கள் உள்ளூர் நேரம்)",
                )}
                <input name="date" type="datetime-local" required className={fieldClass} />
              </label>
              <label>
                {text("Origin district", "தொடக்க மாவட்டம்")}
                <input name="from" required maxLength={120} className={fieldClass} />
              </label>
              <label>
                {text("Destination district", "சேரும் மாவட்டம்")}
                <input name="to" required maxLength={120} className={fieldClass} />
              </label>
              <label>
                {text(
                  "Vehicle reference (optional, no personal contact details)",
                  "வாகனக் குறிப்பு (விருப்பம், தனிப்பட்ட தொடர்பு விவரம் வேண்டாம்)",
                )}
                <input name="vehicle" maxLength={60} className={fieldClass} />
              </label>
              <label>
                {text("Transport planning note", "போக்குவரத்துத் திட்டக் குறிப்பு")}
                <textarea name="notes" maxLength={500} className={fieldClass} />
              </label>
              <button disabled={busy} className={actionClass}>
                {text("Save simulated transport plan", "ஒத்திகைப் போக்குவரத்துத் திட்டத்தைச் சேமிக்கவும்")}
              </button>
            </form>
          )}
          {lot.transport && (
            <p>
              {text("User-entered plan, not carrier tracking", "பயனர் திட்டம்; வாகன நிறுவனக் கண்காணிப்பு அல்ல")}:{" "}
              {stamp(lot.transport.scheduledAt)} · {lot.transport.fromDistrict} → {lot.transport.toDistrict} ·{" "}
              {lot.transport.vehicleReference}
            </p>
          )}
        </article>
      ))}
    </details>
  );
}
