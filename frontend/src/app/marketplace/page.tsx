"use client";
import WorkspaceLinks from "@/components/ui/WorkspaceLinks";
import { orderStage } from "@/services/orders";
import { useLanguage } from "@/components/providers/Language";
import { BuyerMatches, BuyerPreference } from "@/components/BuyerMatching";
import CommodityIntel from "@/components/CommodityIntel";
import CurrentPrices from "@/components/CurrentPrices";
import PaddyArrivals from "@/components/PaddyArrivals";
import MarketplaceIntelligence from "@/components/MarketplaceIntelligence";
import SupplyChainTrace from "@/components/SupplyChainTrace";
import { useState } from "react";
import type { FormEvent } from "react";
import { useApi } from "@/hooks/useApi";
import { backendApi, errorMessage } from "@/services/api";
import { useSession } from "@/components/providers/Session";
import type { Farm, Listing } from "@/services/types";
import {
  Workspace,
  Panel,
  Message,
  fieldClass,
  actionClass,
  quietActionClass,
} from "@/components/ui/Workspace";
type OrderRow = {
  cropName: string;
  farmerId: string;
  order: {
    _id: string;
    buyerId: string;
    quantityKg: number;
    totalPaise: number;
    status: string;
    events: { status: string; at: string }[];
  };
};
export default function Marketplace() {
  const { language, text, t } = useLanguage();
  const timelineDate = new Intl.DateTimeFormat(language === "ta" ? "ta-IN" : "en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  });
  const listings = useApi<Listing[]>("/marketplace/all"),
    farms = useApi<Farm[]>("/farms"),
    profile = useSession();
  const orders = useApi<OrderRow[]>("/marketplace/orders");
  const [activityRevision, setActivityRevision] = useState(0);
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const form = e.currentTarget,
      f = new FormData(form);
    try {
      await backendApi.post("/marketplace/create", {
        farmId: f.get("farmId"),
        cropName: f.get("cropName"),
        quantity: Number(f.get("quantity")),
        pricePerUnit: Number(f.get("pricePerUnit")),
        qualityGrade: f.get("qualityGrade"),
        ...(f.get("harvestDate")
          ? { harvestDate: new Date(String(f.get("harvestDate"))).toISOString() }
          : {}),
      });
      listings.reload();
      setActivityRevision((v) => v + 1);
      form.reset();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  async function reserve(event: FormEvent<HTMLFormElement>, listingId: string) {
    event.preventDefault();
    const form = event.currentTarget;
    const quantityToBuy = Number(new FormData(form).get("reserve"));
    const previous = form.dataset.quantity;
    if (previous !== String(quantityToBuy) || !form.dataset.requestId) {
      form.dataset.quantity = String(quantityToBuy);
      form.dataset.requestId = crypto.randomUUID();
    }
    setBusy(true);
    setError("");
    try {
      await backendApi.post("/marketplace/buy", {
        listingId,
        quantityToBuy,
        requestId: form.dataset.requestId,
      });
      delete form.dataset.requestId;
      form.reset();
      listings.reload();
      orders.reload();
      setActivityRevision((v) => v + 1);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  async function advance(id: string, status: string) {
    setBusy(true);
    setError("");
    try {
      await backendApi.patch("/marketplace/orders/" + id, { status });
      orders.reload();
      setActivityRevision((v) => v + 1);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  async function cancelReservation(id: string) {
    setBusy(true);
    setError("");
    try {
      await backendApi.post("/marketplace/orders/" + id + "/cancel");
      orders.reload();
      listings.reload();
      setActivityRevision((v) => v + 1);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  async function delist(id: string) {
    setBusy(true);
    setError("");
    try {
      await backendApi.post("/marketplace/" + id + "/delist");
      listings.reload();
      setActivityRevision((v) => v + 1);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Workspace
      title={text("Marketplace", "சந்தை")}
      description={text(
        "Compare reported prices, browse seller listings and track simulated orders.",
        "அறிக்கையிடப்பட்ட விலைகளை ஒப்பிட்டு, விற்பனையாளர் பட்டியல்களையும் மாதிரி ஆர்டர்களையும் பாருங்கள்.",
      )}
    >
      <Message error={error || listings.error || profile.error} loading={listings.loading} />
      <WorkspaceLinks
        label={text("Market sections", "சந்தை")}
        links={[
          ["current-prices", text("Latest prices", "சமீபத்திய விலை")],
          ["market-prices", text("Reported prices", "விலை")],
          ["paddy-arrivals", text("Historical market reports", "சந்தை வரலாறு")],
          ["market-listings", text("Available lots", "சரக்கு")],
          ["market-orders", text("Simulated orders", "மாதிரி ஆர்டர்கள்")],
          ...(profile.data?.role === "farmer" && !profile.data.demo
            ? [["market-create", t("createListing")] as [string, string]]
            : []),
        ]}
      />

      <CurrentPrices farms={farms.data} />
      <div id="market-prices">
        <CommodityIntel />
      </div>
      <PaddyArrivals />
      {profile.data?.role === "farmer" && <MarketplaceIntelligence key={activityRevision} />}
      {profile.data?.role === "trader" && <BuyerPreference />}
      <div className="vision-commerce" data-with-form={profile.data?.role === "farmer"}>
        <section id="market-listings" className="vision-block min-w-0">
          <header>
            <h2>{text("Available lots", "கிடைக்கும் சரக்குகள்")}</h2>
          </header>
          <div className="pt-4">
            <div className="vision-commerce-list">
              <Message empty={listings.data?.length === 0} />
              {listings.data?.map((l) => (
                <section className="vision-lot" key={l._id}>
                  <header>
                    <h2 className="break-words">{l.cropName}</h2>
                    <span className="vision-tag">
                      {l.quantity.toLocaleString("en-IN")} {l.unit || "(legacy quantity unit unverified)"}
                    </span>
                  </header>
                  <p className="text-muted-foreground">
                    {l.farmerId?.name} / {l.farmId?.farmName}
                  </p>
                  <div className="vision-lot-price">
                    <p>{text("Seller-declared listing price", "விற்பனையாளர் குறிப்பிட்ட விலை")}</p>
                    <p className="agri-number">
                      ₹{l.pricePerUnit.toLocaleString("en-IN")}
                      <span className="ml-1 text-sm font-normal">
                        {l.unit ? "/ kg" : text("per legacy unit", "பழைய அலகுக்கு")}
                      </span>
                    </p>
                  </div>
                  {profile.data?.role === "trader" && l.unit === "kg" && l.quantity >= 1 && (
                    <form
                      data-writes=""
                      className="space-y-3"
                      onSubmit={(event) => void reserve(event, l._id)}
                    >
                      <label>
                        {t("reserveKg")}
                        <input
                          className={fieldClass}
                          name="reserve"
                          type="number"
                          min={1}
                          max={Math.floor(l.quantity)}
                          step={1}
                          required
                        />
                      </label>
                      <button className={actionClass} disabled={busy}>
                        {t("reserveOrder")}
                      </button>
                    </form>
                  )}
                  {profile.data?.id === l.farmerId?._id && (
                    <button
                      data-writes=""
                      className={quietActionClass}
                      disabled={busy}
                      onClick={() => void delist(l._id)}
                    >
                      {t("delist")}
                    </button>
                  )}
                  {profile.data?.id === l.farmerId?._id && <BuyerMatches listingId={l._id} />}
                </section>
              ))}
            </div>
          </div>
        </section>
        {profile.data?.role === "farmer" && (
          <Panel id="market-create" treatment="form" writes>
            <h2 className="vision-display">{t("createListing")}</h2>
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
                  type="number"
                  name="quantity"
                  min="1"
                  max="1000000000"
                  step="1"
                  required
                  className={fieldClass}
                />
              </label>
              <label>
                {t("listingPrice")}
                <input
                  type="number"
                  name="pricePerUnit"
                  min="0.01"
                  max="1000000000"
                  step="0.01"
                  required
                  className={fieldClass}
                />
              </label>
              <label>
                {t("harvestOptional")}
                <input
                  type="date"
                  name="harvestDate"
                  max={new Date().toISOString().slice(0, 10)}
                  className={fieldClass}
                />
              </label>
              <label>
                {t("sellerGrade")}
                <select name="qualityGrade" className={fieldClass}>
                  <option>A</option>
                  <option>B</option>
                  <option>C</option>
                </select>
              </label>
              <button className={actionClass} disabled={busy || !farms.data?.length}>
                {t("createListingSubmit")}
              </button>
            </form>
          </Panel>
        )}
      </div>
      <div id="market-orders">
        <Panel treatment="record">
          <h2 className="text-xl font-semibold">{text("My simulated orders", "என் மாதிரி ஆர்டர்கள்")}</h2>
          <Message error={orders.error} loading={orders.loading} empty={orders.data?.length === 0} />
          {orders.data?.map(({ cropName, farmerId, order }) => (
            <article key={order._id} className="space-y-2 border-t border-border pt-4">
              <h3 className="font-semibold">
                {cropName} · {order.quantityKg.toLocaleString("en-IN")} kg · ₹
                {(order.totalPaise / 100).toLocaleString("en-IN")}
              </h3>
              <ol className="border-s-2 border-primary/40 ps-4 text-sm">
                {order.events.map((event) => (
                  <li
                    className="relative py-1 before:absolute before:-start-[22px] before:top-3 before:size-2 before:rounded-full before:bg-primary"
                    key={event.status}
                  >
                    {text(...(orderStage[event.status] ?? [event.status, event.status]))} ·{" "}
                    <time dateTime={event.at}>{timelineDate.format(new Date(event.at))} IST</time>
                  </li>
                ))}
              </ol>
              {order.status === "reserved" &&
                (farmerId === profile.data?.id || order.buyerId === profile.data?.id) && (
                  <button
                    data-writes=""
                    className={quietActionClass}
                    disabled={busy}
                    onClick={() => void cancelReservation(order._id)}
                  >
                    {t("cancelReservation")}
                  </button>
                )}
              {farmerId === profile.data?.id && order.status === "reserved" && (
                <button
                  data-writes=""
                  className={actionClass}
                  disabled={busy}
                  onClick={() => void advance(order._id, "dispatched")}
                >
                  {t("dispatch")}
                </button>
              )}
              {order.buyerId === profile.data?.id && order.status === "dispatched" && (
                <button
                  data-writes=""
                  className={actionClass}
                  disabled={busy}
                  onClick={() => void advance(order._id, "received")}
                >
                  {t("receive")}
                </button>
              )}
              <SupplyChainTrace
                key={order._id + order.status}
                orderId={order._id}
                participant={farmerId === profile.data?.id ? "seller" : "buyer"}
              />
            </article>
          ))}
        </Panel>
      </div>
    </Workspace>
  );
}
