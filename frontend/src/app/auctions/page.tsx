"use client";
import { useLanguage } from "@/components/providers/Language";
import { useState, useEffect } from "react";
import type { FormEvent } from "react";
import { io } from "socket.io-client";
import { useApi } from "@/hooks/useApi";
import { backendApi, errorMessage } from "@/services/api";
import { useSession } from "@/components/providers/Session";
import type { Farm, Auction } from "@/services/types";
import {
  Workspace,
  Panel,
  Message,
  fieldClass,
  actionClass,
  quietActionClass,
} from "@/components/ui/Workspace";
export default function Auctions() {
  const { t, text } = useLanguage();
  const auctions = useApi<Auction[]>("/auctions/all"),
    farms = useApi<Farm[]>("/farms"),
    profile = useSession();
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [connected, setConnected] = useState(false);
  const ids =
    auctions.data
      ?.filter((a) => a.status === "active")
      .map((a) => a._id)
      .join(",") || "";
  const reload = auctions.reload;
  useEffect(() => {
    const hosted = window.location.protocol === "https:";
    const s = io(
      process.env.NEXT_PUBLIC_SOCKET_URL ||
        (hosted
          ? window.location.origin
          : window.location.protocol + "//" + window.location.hostname + ":5000"),
      { withCredentials: true, ...(hosted ? { transports: ["polling"] } : {}) },
    );
    s.on("connect", () => {
      setConnected(true);
      for (const id of ids.split(",").filter(Boolean)) s.emit("joinRoom", { type: "auction", id });
    });
    s.on("newBid", reload);
    s.on("disconnect", () => setConnected(false));
    s.on("connect_error", () => setConnected(false));
    return () => {
      s.disconnect();
    };
  }, [ids, reload]);
  const [status, setStatus] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const statusName = (value: string) =>
    value === "active"
      ? text("Open for bids", "ஏலம் நடைபெறுகிறது")
      : value === "upcoming"
        ? text("Upcoming", "வரவிருக்கும் ஏலங்கள்")
        : value === "completed"
          ? text("Completed", "முடிந்தது")
          : value === "cancelled"
            ? text("Cancelled", "ரத்து செய்யப்பட்டது")
            : value;
  const when = (value: string) =>
    new Date(value).toLocaleString(text("en-IN", "ta-IN"), { dateStyle: "medium", timeStyle: "short" });
  const rows = auctions.data?.filter((row) => !status || row.status === status);
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const f = new FormData(e.currentTarget);
    try {
      await backendApi.post("/auctions/create", {
        farmId: f.get("farmId"),
        cropName: f.get("cropName"),
        quantity: Number(f.get("quantity")),
        startingBid: Number(f.get("startingBid")),
        startTime: new Date(String(f.get("startTime"))).toISOString(),
        endTime: new Date(String(f.get("endTime"))).toISOString(),
      });
      auctions.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  async function bid(e: FormEvent<HTMLFormElement>, id: string) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const f = new FormData(e.currentTarget);
    try {
      await backendApi.post("/auctions/" + id + "/bid", { bidAmount: Number(f.get("bid")) });
      auctions.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Workspace title={t("auctions")} description={t("auctionIntro")}>
      <Message error={error || auctions.error || profile.error} loading={auctions.loading} />
      <div role="status" className="vision-status">
        <i aria-hidden="true" data-on={connected} />
        <span>
          {connected
            ? text("Bids update by themselves", "ஏலத் தொகைகள் தாமாகப் புதுப்பிக்கப்படும்")
            : text("Press Refresh to see new bids", "புதிய ஏலத் தொகைகளைப் பார்க்கப் புதுப்பிக்கவும்")}
        </span>
        <button
          className={quietActionClass + " ml-auto"}
          onClick={() => {
            setNow(Date.now());
            auctions.reload();
          }}
        >
          {t("refreshAuctions")}
        </button>
      </div>
      <div className="vision-commerce" data-with-form={profile.data?.role === "farmer"}>
        <section className="min-w-0 space-y-4">
          <div className="vision-lot-bar">
            <h2 className="vision-display">{text("Auction lots", "ஏலச் சரக்குகள்")}</h2>
            <dl>
              {["active", "upcoming"].map((value) => (
                <div key={value}>
                  <dt>{statusName(value)}</dt>
                  <dd>{auctions.data?.filter((row) => row.status === value).length ?? "—"}</dd>
                </div>
              ))}
            </dl>
            <label className="vision-inline-field">
              <span>{text("Auction status", "ஏல நிலை")}</span>
              <select
                className={fieldClass}
                value={status}
                onChange={(event) => setStatus(event.target.value)}
              >
                <option value="">{text("All lots", "அனைத்துச் சரக்குகளும்")}</option>
                <option value="active">{text("Open for bids", "ஏலம் நடைபெறுகிறது")}</option>
                <option value="upcoming">{text("Upcoming", "வரவிருக்கும் ஏலங்கள்")}</option>
                {[...new Set(auctions.data?.map((item) => item.status))]
                  .filter((item) => !["active", "upcoming"].includes(item))
                  .map((item) => (
                    <option key={item} value={item}>
                      {statusName(item)}
                    </option>
                  ))}
              </select>
            </label>
          </div>
          <div className="vision-commerce-list vision-lots">
            <Message empty={rows?.length === 0} />
            {rows?.map((a) => (
              <section className="vision-lot" key={a._id}>
                <div className="vision-lot-identity">
                  <header>
                    <h2>{a.cropName}</h2>
                    <span
                      className="vision-tag"
                      data-tone={
                        a.status === "active" ? "live" : a.status === "upcoming" ? "soon" : undefined
                      }
                    >
                      {statusName(a.status)}
                    </span>
                  </header>
                  <p className="text-muted-foreground">
                    {a.quantity.toLocaleString("en-IN")} kg · {text("Seller", "விற்பனையாளர்")}:{" "}
                    {a.farmerId?.name}
                  </p>
                </div>
                <div className="vision-lot-price">
                  <p>
                    {a.highestBidderId
                      ? text("Highest simulated lot bid", "அதிகபட்ச மாதிரி ஏலத் தொகை")
                      : text("Starting price for the lot", "தொகுப்பின் தொடக்க விலை")}
                  </p>
                  <p className="agri-number">
                    ₹{a.currentHighestBid.toLocaleString("en-IN")}
                    <span className="block text-sm font-normal">
                      {text("about", "சுமார்")} ₹
                      {(a.currentHighestBid / a.quantity).toLocaleString("en-IN", {
                        maximumFractionDigits: 2,
                      })}
                      {text(" / kg", " / கிலோ")}
                    </span>
                  </p>
                </div>
                <div className="vision-lot-window">
                  {a.status === "active" && (
                    <div aria-hidden="true">
                      <i
                        style={{
                          width:
                            Math.min(
                              100,
                              Math.max(
                                0,
                                (100 * (now - Date.parse(a.startTime))) /
                                  (Date.parse(a.endTime) - Date.parse(a.startTime) || 1),
                              ),
                            ) + "%",
                        }}
                      />
                    </div>
                  )}
                  <dl>
                    <div>
                      <dt>{text("Starts", "தொடக்கம்")}</dt>
                      <dd>{when(a.startTime)}</dd>
                    </div>
                    <div>
                      <dt>{text("Ends", "முடிவு")}</dt>
                      <dd>{when(a.endTime)}</dd>
                    </div>
                  </dl>
                </div>
                <div data-writes="" className="vision-lot-act">
                  {profile.data?.role === "trader" && a.status === "active" && (
                    <form onSubmit={(e) => void bid(e, a._id)} className="grid gap-3">
                      <label>
                        {t("lotBid")}
                        <input
                          name="bid"
                          type="number"
                          min={a.currentHighestBid + 0.01}
                          step="0.01"
                          required
                          className={fieldClass}
                        />
                      </label>
                      <button disabled={busy} className={actionClass}>
                        {t("bid")}
                      </button>
                    </form>
                  )}
                  {profile.data?.id === a.farmerId?._id && ["active", "upcoming"].includes(a.status) && (
                    <button
                      className={quietActionClass}
                      disabled={busy}
                      onClick={async () => {
                        if (
                          !window.confirm(
                            text(
                              `Cancel the auction for ${a.cropName}? This cannot be undone.`,
                              `${a.cropName} ஏலத்தை ரத்து செய்யவா? இதை மாற்ற முடியாது.`,
                            ),
                          )
                        )
                          return;
                        try {
                          await backendApi.post("/auctions/" + a._id + "/cancel", {});
                          auctions.reload();
                        } catch (err) {
                          setError(errorMessage(err));
                        }
                      }}
                    >
                      {t("cancelAuction")}
                    </button>
                  )}
                  {a.archivedAt ? (
                    <p className="text-sm text-muted-foreground">
                      {text("Archived. Hidden from other people.", "காப்பகத்தில் உள்ளது. மற்றவர்களுக்குத் தெரியாது.")}
                    </p>
                  ) : (
                    profile.data?.id === a.farmerId?._id &&
                    a.status === "completed" && (
                      <button
                        className={quietActionClass}
                        disabled={busy}
                        onClick={async () => {
                          try {
                            await backendApi.post("/auctions/" + a._id + "/archive", {});
                            auctions.reload();
                          } catch (err) {
                            setError(errorMessage(err));
                          }
                        }}
                      >
                        {text("Archive auction", "ஏலத்தைக் காப்பகப்படுத்தவும்")}
                      </button>
                    )
                  )}
                </div>
              </section>
            ))}
          </div>
        </section>
        {profile.data?.role === "farmer" && (
          <Panel treatment="form" writes>
            <h2 className="vision-display">{t("scheduleAuction")}</h2>
            <form onSubmit={create} className="grid sm:grid-cols-2 gap-4">
              <label>
                {t("farm")}
                <select name="farmId" required className={fieldClass}>
                  <option value="">{t("chooseFarm")}</option>
                  {farms.data?.map((f) => (
                    <option key={f._id} value={f._id}>
                      {f.farmName}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("crop")}
                <input name="cropName" required maxLength={200} className={fieldClass} />
              </label>
              <label>
                {t("quantity")}
                <input
                  name="quantity"
                  type="number"
                  min="0.001"
                  step="0.001"
                  required
                  className={fieldClass}
                />
              </label>
              <label>
                {t("lotPrice")}
                <input
                  name="startingBid"
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  className={fieldClass}
                />
              </label>
              <label>
                {t("startTime")}
                <input name="startTime" type="datetime-local" required className={fieldClass} />
              </label>
              <label>
                {t("endTime")}
                <input name="endTime" type="datetime-local" required className={fieldClass} />
              </label>
              <button className={actionClass} disabled={busy || !farms.data?.length}>
                {t("scheduleSimulation")}
              </button>
            </form>
          </Panel>
        )}
      </div>
    </Workspace>
  );
}
