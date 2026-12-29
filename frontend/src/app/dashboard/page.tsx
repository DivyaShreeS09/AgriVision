"use client";

import { districtLabel } from "@/services/districts";
import Link from "next/link";
import { useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  CloudSun,
  LandPlot,
  Package,
  ShoppingBasket,
  Users,
  Sprout,
  Layers,
  ClipboardList,
} from "lucide-react";
import { useApi } from "@/hooks/useApi";
import { useLanguage } from "@/components/providers/Language";
import { useSession } from "@/components/providers/Session";
import type { Farm } from "@/services/types";
import { cropInTamil } from "@/services/crops";
import { sampleIn } from "@/services/sampleTamil";
import { orderStage } from "@/services/orders";
import { translateScientific } from "@/services/scientificMessages";
import { Workspace, Message, actionClass, fieldClass, quietActionClass } from "@/components/ui/Workspace";
import OfficialAlerts from "@/components/OfficialAlerts";
import { useExperience } from "@/components/providers/Experience";
import { FieldReadings, FieldSnapshot, type Assessment } from "@/components/FieldSnapshot";
import FieldPlate from "@/components/maps/FieldPlate";
import FieldFindings, { useDay } from "@/components/FieldFindings";
import { EvidenceDates, RecentRecords, TodayChecks, WeekAhead } from "@/components/FieldToday";
import { useBrief } from "@/hooks/useBrief";

type OrderRow = {
  cropName: string;
  order: {
    _id: string;
    status: string;
    quantityKg: number;
  };
};

export default function Dashboard() {
  const { language, text } = useLanguage();

  const profile = useSession();
  const farms = useApi<Farm[]>("/farms");
  const orders = useApi<OrderRow[]>("/marketplace/orders");

  const trader = profile.data?.role === "trader";

  const number = new Intl.NumberFormat(language === "ta" ? "ta-IN" : "en-IN", { maximumFractionDigits: 2 });

  const open = orders.data?.filter(
    ({ order }) => order.status === "reserved" || order.status === "dispatched",
  );

  const [selectedField, setSelectedField] = useState("");
  const firstFarm = farms.data?.find((farm) => farm._id === selectedField) ?? farms.data?.[0];
  const [fullFarm, setFullFarm] = useState("");
  const mode = useExperience(),
    day = useDay();
  const field = trader ? undefined : firstFarm;
  const { brief, checking, error: briefError, reload } = useBrief(field?._id ?? null, true);
  // The complete assessment waits for every source. The brief above it never does.
  const assessment = useApi<Assessment>(
    field && fullFarm === field._id ? `/intelligence/${field._id}/assessment` : null,
  );
  const readings = assessment.data ?? brief;
  const urgent = brief?.items.filter((item) => item.tone === "act").length ?? 0;

  const measured = farms.data?.filter(
    (farm) => farm.areaUnit === "hectares" && Number.isFinite(farm.area) && farm.area >= 0,
  );

  const area = measured?.reduce((sum, farm) => sum + farm.area, 0);

  const quantity = open?.reduce((sum, item) => sum + item.order.quantityKg, 0);

  const stats = [
    ...(!trader
      ? [
          {
            label: text("Registered fields", "பதிவு செய்யப்பட்ட வயல்கள்"),
            value: farms.data ? number.format(farms.data.length) : "—",
            detail: text("Your saved farm records", "சேமிக்கப்பட்ட வயல் பதிவுகள்"),
            icon: LandPlot,
          },
          {
            label: text("Estimated boundary area", "மதிப்பிடப்பட்ட எல்லைப் பரப்பளவு"),
            value: area !== undefined && measured?.length ? number.format(area) + " ha" : "—",
            detail:
              measured && farms.data
                ? `${measured.length}/${farms.data.length} ` + text("fields with area", "பரப்பளவுள்ள வயல்கள்")
                : text("Boundary estimates", "எல்லை மதிப்பீடுகள்"),
            icon: Layers,
          },
        ]
      : []),
    {
      label: text("Open simulated orders", "நிலுவையிலுள்ள மாதிரி ஆர்டர்கள்"),
      value: open ? number.format(open.length) : "—",
      detail: text("Reserved or dispatched", "ஒதுக்கப்பட்டவை அல்லது அனுப்பப்பட்டவை"),
      icon: Package,
    },
    {
      label: text("Open order quantity", "நிலுவை ஆர்டர் அளவு"),
      value: quantity !== undefined ? number.format(quantity) + " kg" : "—",
      detail: text("Simulated orders only", "மாதிரி ஆர்டர்கள் மட்டும்"),
      icon: ClipboardList,
    },
  ];

  const tools = [
    {
      href: "/marketplace#market-prices",
      icon: ShoppingBasket,
      label: text("Check reported prices", "அறிக்கையிடப்பட்ட விலைகளைப் பார்க்கவும்"),
      detail: text(
        "Compare wholesale prices by market, grade and date.",
        "சந்தை, தரம், தேதி அடிப்படையில் மொத்த விலைகளை ஒப்பிடுங்கள்.",
      ),
    },
    {
      href: "/marketplace#market-orders",
      icon: Package,
      label: text("Manage simulated orders", "மாதிரி ஆர்டர்களை நிர்வகிக்கவும்"),
      detail: text(
        "Review reservations, dispatch and receipt.",
        "முன்பதிவு, அனுப்புதல், பெறுதல் நிலைகளைப் பாருங்கள்.",
      ),
    },
    {
      href: "/action-rooms",
      icon: Users,
      label: text("Coordinate with your group", "உங்கள் குழுவுடன் ஒருங்கிணையுங்கள்"),
      detail: text("Open shared tasks and meetings.", "பகிரப்பட்ட பணிகளையும் கூட்டங்களையும் திறக்கவும்."),
    },
  ];

  return (
    <Workspace
      title={
        mode === "farmer" && !trader
          ? text("Today on your farm", "இன்று உங்கள் பண்ணையில்")
          : text("Operations overview", "பணிகள் கண்ணோட்டம்")
      }
      description={
        mode === "farmer" && !trader
          ? undefined
          : text(
              "Review your fields, orders and next actions.",
              "உங்கள் வயல்கள், ஆர்டர்கள் மற்றும் அடுத்த பணிகளைப் பாருங்கள்.",
            )
      }
    >
      <Message loading={profile.loading} error={profile.error} />

      {firstFarm && !trader && <OfficialAlerts farmId={firstFarm._id} compact />}
      {field && (
        <section className="field-day" aria-label={text("Field snapshot", "வயலின் சுருக்கம்")}>
          <header className="field-day-head">
            <div>
              <p>
                {text("Welcome", "வணக்கம்")}
                {profile.data?.name && ", " + sampleIn(language, profile.data.name)}.
              </p>
              <h2 className="vision-display break-words">{field.farmName}</h2>
              <p>
                {text(field.cropType ?? "", cropInTamil(field.cropType ?? ""))}
                {field.district && ` · ${districtLabel(language, field.district)}`} ·{" "}
                {field.areaUnit === "hectares" && Number.isFinite(field.area)
                  ? number.format(field.area) + " ha"
                  : text("Area unavailable", "பரப்பளவு கிடைக்கவில்லை")}
              </p>
            </div>
            <p className="field-day-summary" role="status">
              {!brief
                ? briefError
                  ? text("Today's information could not be loaded.", "இன்றைய தகவலை ஏற்ற முடியவில்லை.")
                  : text("Reading weather, images and prices…", "வானிலை, படங்கள், விலைகள் படிக்கப்படுகின்றன…")
                : urgent
                  ? text(
                      urgent === 1 ? "One thing needs a look." : `${urgent} things need a look.`,
                      urgent === 1 ? "ஒரு விஷயத்தைப் பார்க்க வேண்டும்." : `${urgent} விஷயங்களைப் பார்க்க வேண்டும்.`,
                    )
                  : checking
                    ? text(
                        "Still checking. Some information has not arrived yet.",
                        "இன்னும் சரிபார்க்கிறது. சில தகவல்கள் வந்து சேரவில்லை.",
                      )
                    : brief.items.some((item) => ["weather", "water", "vegetation"].includes(item.category))
                      ? text("Nothing urgent in the evidence we have.", "கிடைத்த தகவல்களில் அவசரம் எதுவும் இல்லை.")
                      : text(
                          "Not enough information to judge the field today.",
                          "இன்று வயலை மதிப்பிடப் போதுமான தகவல் இல்லை.",
                        )}
            </p>
            {(farms.data?.length ?? 0) > 1 && (
              <label>
                {text("Field for this overview", "இந்தக் கண்ணோட்டத்திற்கான வயல்")}
                <select
                  className={fieldClass}
                  value={field._id}
                  onChange={(event) => setSelectedField(event.target.value)}
                >
                  {farms.data?.map((farm) => (
                    <option key={farm._id} value={farm._id}>
                      {farm.farmName}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </header>
          {brief && (
            <WeekAhead
              days={brief.days}
              source={brief.sources?.weather?.source}
              at={brief.sources?.weather?.retrieved_at}
            />
          )}
          <div className="field-day-body">
            <div className="field-day-main">
              <h2>{text("How your field is doing", "உங்கள் வயலின் நிலை")}</h2>
              {briefError && (
                <>
                  <Message error={briefError} />
                  <button type="button" className={quietActionClass} onClick={reload}>
                    {text("Try again", "மீண்டும் முயலவும்")}
                  </button>
                </>
              )}
              {!brief && !briefError && <Message loading />}
              {brief && !brief.sources && brief.reason && (
                <div className="vision-empty">
                  <LandPlot aria-hidden="true" />
                  <p>{translateScientific(language, brief.reason)}</p>
                  <Link href="/farms" className={actionClass}>
                    {text("Check field details", "வயல் விவரங்களைச் சரிபார்க்கவும்")}
                  </Link>
                </div>
              )}
              {brief && <FieldFindings items={brief.items} />}
            </div>
            <div className="field-day-side">
              <TodayChecks
                key={field._id}
                farmId={field._id}
                plan={brief?.plan ?? null}
                preparing={checking}
                onSaved={reload}
              />
              <FieldPlate
                key={"plate-" + field._id}
                farm={field}
                image={brief?.image}
                loading={checking}
                height="clamp(240px,34vh,340px)"
              />
            </div>
            <div className="field-day-more">
              {brief?.sources && <RecentRecords brief={brief} />}
              {!!brief?.tasks?.length && (
                <section>
                  <h2>{text("Tasks from your group", "உங்கள் குழுவின் பணிகள்")}</h2>
                  {brief.tasks.map((task) => (
                    <Link key={task._id} href="/action-rooms" className="vision-row">
                      <ClipboardList size={20} aria-hidden="true" />
                      <div>
                        <strong>{task.title}</strong>
                        {task.deadline && (
                          <small>
                            {text("Due", "கடைசி நாள்")} {day(task.deadline)}
                          </small>
                        )}
                      </div>
                      <ArrowRight size={17} aria-hidden="true" />
                    </Link>
                  ))}
                </section>
              )}
              {brief && (
                <section>
                  <h2>{text("How fresh this is", "இத்தகவல் எவ்வளவு புதியது")}</h2>
                  <EvidenceDates brief={brief} checking={checking} />
                </section>
              )}
            </div>
          </div>
          <div className="vision-brief-actions">
            {mode === "professional" && (
              <button
                type="button"
                className={actionClass}
                disabled={assessment.loading}
                onClick={() => {
                  if (fullFarm === field._id) assessment.reload();
                  setFullFarm(field._id);
                }}
              >
                <CloudSun size={18} aria-hidden="true" />
                {text("Check weather and recent imagery", "வானிலை மற்றும் சமீபத்திய படங்களைப் பார்க்கவும்")}
              </button>
            )}
            <Link href={"/monitoring?farm=" + encodeURIComponent(field._id)} className={quietActionClass}>
              {text("Open field monitoring", "வயல் கண்காணிப்பைத் திறக்கவும்")}
            </Link>
            <Link href="/assistant" className="vision-text-action">
              {text("Ask about this field", "இந்த வயலைப் பற்றிக் கேளுங்கள்")}
            </Link>
            <Link href="/farms#field-diary" className="vision-text-action">
              {text("Diary, seasons and farm accounts", "நாட்குறிப்பு, பருவங்கள் மற்றும் வயல் கணக்குகள்")}
              <ArrowUpRight size={16} aria-hidden="true" />
            </Link>
          </div>
          <Message loading={assessment.loading} error={assessment.error} />
          {mode === "professional" && readings && (
            <div className="field-day-readings">
              <h2>{text("Measurements", "அளவீடுகள்")}</h2>
              <FieldReadings farm={field} data={readings} />
            </div>
          )}
          <FieldSnapshot key={field._id} farm={field} data={mode === "professional" ? readings : null} />
        </section>
      )}
      {(trader || (farms.data && !firstFarm)) && (
        <section className="vision-operation-start" data-first={!trader}>
          <div>
            <p className="text-muted-foreground break-words">
              {text("Welcome", "வணக்கம்")}
              {profile.data?.name && ", " + sampleIn(language, profile.data.name)}.
            </p>
            <h2>
              {trader
                ? text("Review your market activity", "உங்கள் சந்தைச் செயல்பாட்டைப் பாருங்கள்")
                : text("Start with your field boundary", "உங்கள் வயல் எல்லையிலிருந்து தொடங்குங்கள்")}
            </h2>

            {trader ? (
              <p className="mt-1 max-w-2xl text-muted-foreground">
                {text(
                  "Explore reported market prices and manage your simulated orders.",
                  "அறிக்கையிடப்பட்ட சந்தை விலைகளைப் பார்த்து மாதிரி ஆர்டர்களை நிர்வகிக்கவும்.",
                )}
              </p>
            ) : (
              <ol className="mt-2 max-w-2xl list-decimal space-y-1 pl-5 text-muted-foreground">
                <li>{text("Draw your field on the map.", "வரைபடத்தில் உங்கள் வயலை வரையவும்.")}</li>
                <li>
                  {text("Enter the crop and its planting date.", "பயிரையும் அதன் நடவுத் தேதியையும் உள்ளிடவும்.")}
                </li>
                <li>
                  {text(
                    "Come back here each day for weather, prices and what to check.",
                    "வானிலை, விலை, வயலில் பார்க்க வேண்டியவை ஆகியவற்றுக்குத் தினமும் இங்கு வரவும்.",
                  )}
                </li>
              </ol>
            )}
          </div>

          <div>
            {trader ? (
              <Link href="/marketplace#market-listings" className={actionClass}>
                {text("Browse available lots", "கிடைக்கும் சரக்குகளைப் பார்க்கவும்")}
                <ArrowRight size={18} aria-hidden="true" />
              </Link>
            ) : (
              <Link href="/farms" className={actionClass}>
                <CloudSun size={19} aria-hidden="true" />
                {text("Register a field", "வயலைப் பதிவு செய்யவும்")}
              </Link>
            )}

            <Link href="/marketplace#market-prices" className="vision-text-action">
              {text("Market intelligence", "சந்தைத் தகவல்கள்")}
              <ArrowUpRight size={17} aria-hidden="true" />
            </Link>
          </div>
        </section>
      )}

      <div className="vision-dash-columns" data-columns={trader ? 2 : 3}>
        {!trader && (
          <section className="vision-block">
            <header>
              <h2>{text("My fields", "என் வயல்கள்")}</h2>
              <Link href="/farms" className="vision-text-action">
                {text("Manage farms", "வயல்களை நிர்வகிக்கவும்")}
                <ArrowUpRight size={16} aria-hidden="true" />
              </Link>
            </header>

            <div>
              <Message loading={farms.loading} error={farms.error} />

              {farms.data?.length === 0 && (
                <div className="vision-empty mt-3">
                  <LandPlot aria-hidden="true" />
                  <p>
                    {text(
                      "Add a boundary to see satellite and weather data for a field.",
                      "ஒரு வயலின் செயற்கைக்கோள் மற்றும் வானிலைத் தரவைப் பார்க்க அதன் எல்லையைச் சேர்க்கவும்.",
                    )}
                  </p>
                  <Link href="/farms" className="vision-text-action">
                    {text("Register a field", "வயலைப் பதிவு செய்யவும்")}
                  </Link>
                </div>
              )}

              {farms.data?.map((farm) => (
                <Link
                  key={farm._id}
                  href={"/monitoring?farm=" + encodeURIComponent(farm._id)}
                  className="vision-row"
                >
                  <Sprout size={20} strokeWidth={1.75} aria-hidden="true" />
                  <div>
                    <strong className="block break-words">{farm.farmName}</strong>
                    <small>
                      {text(farm.cropType ?? "", cropInTamil(farm.cropType ?? ""))} ·{" "}
                      {farm.areaUnit === "hectares" && Number.isFinite(farm.area)
                        ? number.format(farm.area) +
                          " " +
                          text("ha (boundary estimate)", "ஹெக்டேர் (எல்லை மதிப்பீடு)")
                        : text("Area unavailable", "பரப்பளவு கிடைக்கவில்லை")}
                    </small>
                  </div>
                  <ArrowRight size={17} aria-hidden="true" />
                </Link>
              ))}
            </div>
          </section>
        )}

        <section className="vision-block">
          <header>
            <h2>{text("Open simulated orders", "நிலுவையிலுள்ள மாதிரி ஆர்டர்கள்")}</h2>
            <Link href="/marketplace#market-orders" className="vision-text-action">
              {text("Order history", "ஆர்டர் வரலாறு")}
            </Link>
          </header>

          <div>
            <Message loading={orders.loading} error={orders.error} />

            {open?.length === 0 && (
              <div className="vision-empty mt-3">
                <Package aria-hidden="true" />
                <p>{text("No open reservations or dispatches.", "நிலுவை முன்பதிவு அல்லது அனுப்புதல் இல்லை.")}</p>
              </div>
            )}

            {!!open?.length && (
              <ul>
                {open.slice(0, 5).map(({ cropName, order }) => (
                  <li key={order._id} className="vision-row">
                    <Package size={20} strokeWidth={1.75} aria-hidden="true" />
                    <div>
                      <strong>{cropName}</strong>
                      <small>
                        {number.format(order.quantityKg)} {text("kg", "கிலோ")}
                      </small>
                    </div>
                    <span className="vision-tag" data-tone={order.status === "reserved" ? "soon" : "live"}>
                      {text(...(orderStage[order.status] ?? [order.status, order.status]))}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="vision-block" aria-label={text("Workflow shortcuts", "பணிக் குறுக்குவழிகள்")}>
          <header>
            <h2>{text("Your next actions", "உங்கள் அடுத்த பணிகள்")}</h2>
          </header>
          {tools.map((tool) => (
            <Link key={tool.href} href={tool.href} className="vision-row">
              <tool.icon size={20} strokeWidth={1.75} aria-hidden="true" />
              <div>
                <h3 className="font-semibold">{tool.label}</h3>
                <small>{tool.detail}</small>
              </div>
              <ArrowUpRight size={17} aria-hidden="true" />
            </Link>
          ))}
        </section>
      </div>
      <details className="vision-account-records" open={mode === "professional" || trader}>
        <summary>{text("Account statistics", "கணக்குப் புள்ளிவிவரங்கள்")}</summary>
        <section
          aria-label={text("Account statistics", "கணக்குப் புள்ளிவிவரங்கள்")}
          className={`vision-ledger grid-cols-1 sm:grid-cols-2 ${trader ? "" : "xl:grid-cols-4"}`}
        >
          {stats.map((stat) => (
            <article key={stat.label}>
              <p>
                <stat.icon size={17} strokeWidth={1.75} aria-hidden="true" />
                {stat.label}
              </p>
              <p className="agri-number break-words">{stat.value}</p>
              <small>{stat.detail}</small>
            </article>
          ))}
        </section>
      </details>
    </Workspace>
  );
}
