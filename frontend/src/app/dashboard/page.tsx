"use client";

import Link from "next/link";
import {useState} from "react";
import {
  ArrowRight, ArrowUpRight, CloudSun,
  LandPlot, Package, ShoppingBasket,
  Users, Sprout, Layers, MapPin,
  ClipboardList
} from "lucide-react";
import {useApi} from "@/hooks/useApi";
import {useLanguage} from "@/components/providers/Language";
import type {Farm,Profile} from "@/services/types";
import {translateScientific} from "@/services/scientificMessages";
import {Workspace,Message,actionClass,fieldClass} from "@/components/ui/Workspace";

type OrderRow = {
  cropName:string;
  order:{
    _id:string;
    status:string;
    quantityKg:number;
  };
};

const localStatus:Record<string,string> = {
  reserved:"ஒதுக்கப்பட்டது",
  dispatched:"அனுப்பப்பட்டது",
  received:"பெறப்பட்டது",
  cancelled:"ரத்து செய்யப்பட்டது"
};

function FieldSnapshot({farm}:{farm:Farm}) {
  const {text,language}=useLanguage();
  const {data,loading,error}=useApi<{
    findings?:{title:string;category:string}[];
    sources?:{weather?:{current?:{temperature_2m?:number;time?:string};source?:string};
      vegetation?:{latest_acquisition?:string;status:string;source?:string}};
  }>(`/intelligence/${farm._id}/assessment`);
  const weather=data?.sources?.weather;
  const satellite=data?.sources?.vegetation;
  const hasTemperature=typeof weather?.current?.temperature_2m==="number";
  return <div className="space-y-2" aria-live="polite">
    <Message loading={loading} error={error}/>
    {data&&<dl className="space-y-3">
      <div>
        <dt className="font-semibold">{text("Current modeled weather","தற்போதைய வானிலை மதிப்பீடு")}</dt>
        <dd>{hasTemperature?`${weather?.current?.temperature_2m} °C`:text("Unavailable","கிடைக்கவில்லை")}</dd>
        {hasTemperature&&<dd className="text-sm text-muted-foreground">{weather?.current?.time} IST · {weather?.source}</dd>}
      </div>
      <div>
        <dt className="font-semibold">{text("Latest usable satellite acquisition","சமீபத்திய பயன்படக்கூடிய செயற்கைக்கோள் பதிவு")}</dt>
        <dd>{satellite?.latest_acquisition?`${satellite.latest_acquisition} UTC`:text("Unavailable","கிடைக்கவில்லை")}</dd>
        {satellite?.latest_acquisition&&<dd className="text-sm text-muted-foreground">{satellite.source}{satellite.status==="stale"&&<> · {text("Historical observation","பழைய பதிவு")}</>}</dd>}
      </div>
    </dl>}
    {!!data?.findings?.length&&<section className="vision-snapshot-checks">
      <h3 className="font-semibold">{text("Field assessment findings","வயல் மதிப்பீட்டுக் குறிப்புகள்")}</h3>
      <ul className="mt-2 list-disc space-y-1 ps-5 text-sm">
        {data.findings.map((finding,index)=><li key={finding.category+index}>{translateScientific(language,finding.title)}</li>)}
      </ul>
    </section>}
    <Link href={`/monitoring?farm=${encodeURIComponent(farm._id)}`} className="inline-flex min-h-11 items-center gap-2 font-semibold text-primary underline" lang={language}>
      {text("Open field assessment","வயல் மதிப்பீட்டைத் திறக்கவும்")}<ArrowUpRight size={16} aria-hidden="true"/>
    </Link>
  </div>;
}

export default function Dashboard(){
  const {language,text}=useLanguage();

  const profile=useApi<Profile>("/users/me");
  const farms=useApi<Farm[]>("/farms");
  const orders=useApi<OrderRow[]>("/marketplace/orders");

  const trader=profile.data?.role==="trader";

  const number=new Intl.NumberFormat(
    language==="ta"?"ta-IN":"en-IN",
    {maximumFractionDigits:2}
  );

  const open=orders.data?.filter(({order})=>
    order.status==="reserved" ||
    order.status==="dispatched"
  );

  const [selectedField,setSelectedField]=useState("");
  const firstFarm=farms.data?.find(farm=>farm._id===selectedField)??farms.data?.[0];
  const [snapshotFarm,setSnapshotFarm]=useState("");

  const measured=farms.data?.filter(farm=>
    farm.areaUnit==="hectares" &&
    Number.isFinite(farm.area) &&
    farm.area>=0
  );

  const area=measured?.reduce(
    (sum,farm)=>sum+farm.area,0
  );

  const quantity=open?.reduce(
    (sum,item)=>sum+item.order.quantityKg,0
  );

  const stats=[
    ...(!trader?[
      {
        label:text("Registered fields","பதிவு செய்யப்பட்ட வயல்கள்"),
        value:farms.data?number.format(farms.data.length):"—",
        detail:text("Your saved farm records","சேமிக்கப்பட்ட வயல் பதிவுகள்"),
        icon:LandPlot
      },
      {
        label:text("Estimated boundary area","மதிப்பிடப்பட்ட எல்லைப் பரப்பளவு"),
        value:area!==undefined&&measured?.length
          ?number.format(area)+" ha":"—",
        detail:measured&&farms.data
          ?`${measured.length}/${farms.data.length} `+
            text("fields with area","பரப்பளவுள்ள வயல்கள்")
          :text("Boundary estimates","எல்லை மதிப்பீடுகள்"),
        icon:Layers
      }
    ]:[]),
    {
      label:text("Open simulated orders","நிலுவையிலுள்ள மாதிரி ஆர்டர்கள்"),
      value:open?number.format(open.length):"—",
      detail:text("Reserved or dispatched","ஒதுக்கப்பட்டவை அல்லது அனுப்பப்பட்டவை"),
      icon:Package
    },
    {
      label:text("Open order quantity","நிலுவை ஆர்டர் அளவு"),
      value:quantity!==undefined?number.format(quantity)+" kg":"—",
      detail:text("Simulated orders only","மாதிரி ஆர்டர்கள் மட்டும்"),
      icon:ClipboardList
    }
  ];

  const tools=[
    {
      href:"/marketplace#market-prices",
      icon:ShoppingBasket,
      label:text("Check reported prices","அறிக்கையிடப்பட்ட விலைகளைப் பார்க்கவும்"),
      detail:text(
        "Compare wholesale prices by market, grade and date.",
        "சந்தை, தரம், தேதி அடிப்படையில் மொத்த விலைகளை ஒப்பிடுங்கள்."
      )
    },
    {
      href:"/marketplace#market-orders",
      icon:Package,
      label:text("Manage simulated orders","மாதிரி ஆர்டர்களை நிர்வகிக்கவும்"),
      detail:text(
        "Review reservations, dispatch and receipt.",
        "முன்பதிவு, அனுப்புதல், பெறுதல் நிலைகளைப் பாருங்கள்."
      )
    },
    {
      href:"/action-rooms",
      icon:Users,
      label:text("Coordinate with your group","உங்கள் குழுவுடன் ஒருங்கிணையுங்கள்"),
      detail:text(
        "Open shared tasks and meetings.",
        "பகிரப்பட்ட பணிகளையும் கூட்டங்களையும் திறக்கவும்."
      )
    }
  ];

  return <Workspace
    title={text("Operations overview","பணிகள் கண்ணோட்டம்")}
    description={text(
      "Review your fields, orders and next actions.",
      "உங்கள் வயல்கள், ஆர்டர்கள் மற்றும் அடுத்த பணிகளைப் பாருங்கள்."
    )}
  >
    <Message loading={profile.loading} error={profile.error}/>

    <div className="vision-dashboard-lead">
    <section className="vision-dashboard-hero p-6 sm:p-9">
      <div className="flex items-start justify-between gap-5">
        <div className="max-w-2xl">
          <h2 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl break-words">
            {text("Welcome","வணக்கம்")}
            {profile.data?.name&&", "+profile.data.name}.
          </h2>

          <p className="mt-3 max-w-xl text-emerald-50/90">
            {trader
              ?text(
                "Explore reported market prices and manage your simulated orders.",
                "அறிக்கையிடப்பட்ட சந்தை விலைகளைப் பார்த்து மாதிரி ஆர்டர்களை நிர்வகிக்கவும்."
              )
              :text(
                "Monitor your registered fields, review scientific evidence and plan your next farm operations.",
                "பதிவு செய்யப்பட்ட வயல்களைக் கண்காணித்து அறிவியல் தரவுகளைப் பார்த்து அடுத்த பணிகளைத் திட்டமிடுங்கள்."
              )}
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            {trader
              ?<Link href="/marketplace#market-listings"
                  className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-white px-5 py-3 font-semibold text-emerald-950">
                  {text("Browse available lots","கிடைக்கும் சரக்குகளைப் பார்க்கவும்")}
                  <ArrowRight size={18} aria-hidden="true"/>
                </Link>
              :<Link
                  href={firstFarm
                    ?"/monitoring?farm="+encodeURIComponent(firstFarm._id)
                    :"/farms"}
                  className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-white px-5 py-3 font-semibold text-emerald-950">
                  <CloudSun size={19} aria-hidden="true"/>
                  {firstFarm
                    ?text("Open field monitoring","வயல் கண்காணிப்பைத் திறக்கவும்")
                    :text("Register a field","வயலைப் பதிவு செய்யவும்")}
                </Link>}

            <Link href="/marketplace#market-prices"
              className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-white/40 px-5 py-3 font-medium text-white hover:bg-white/10">
              {text("Market intelligence","சந்தைத் தகவல்கள்")}
              <ArrowUpRight size={17} aria-hidden="true"/>
            </Link>
          </div>
        </div>

      </div>
    </section>

    {firstFarm&&!trader&&<section className="vision-field-brief">
      <div>
        <p className="text-sm text-muted-foreground">{text("Field snapshot","வயலின் சுருக்கம்")}</p>
        <h2 className="vision-display break-words">{firstFarm.farmName}</h2>
        <p>{firstFarm.cropType}{firstFarm.district&&` · ${firstFarm.district}`}</p>
        {(farms.data?.length??0)>1&&<label className="mt-3 block text-sm">
          {text("Field for this overview","இந்தக் கண்ணோட்டத்திற்கான வயல்")}
          <select className={fieldClass} value={firstFarm._id} onChange={event=>setSelectedField(event.target.value)}>
            {farms.data?.map(farm=><option key={farm._id} value={farm._id}>{farm.farmName}</option>)}
          </select>
        </label>}
      </div>
      {snapshotFarm===firstFarm._id
        ? <FieldSnapshot key={firstFarm._id} farm={firstFarm}/>
        : <button type="button" className={actionClass+" self-start"} onClick={()=>setSnapshotFarm(firstFarm._id)}>
          <CloudSun size={18} aria-hidden="true"/>{text("Check weather and recent imagery","வானிலை மற்றும் சமீபத்திய படங்களைப் பார்க்கவும்")}
        </button>}
    </section>}
    </div>

    <section
      aria-label={text("Account statistics","கணக்குப் புள்ளிவிவரங்கள்")}
      className={`vision-ledger grid-cols-1 sm:grid-cols-2 ${
        trader?"":"xl:grid-cols-4"
      }`}>
      {stats.map(stat=><article
        key={stat.label}
        >

        <div className="flex items-start justify-between gap-3">
          <p className="text-sm font-medium text-muted-foreground">
            {stat.label}
          </p>
          <div className="rounded-xl bg-secondary p-2.5 text-primary">
            <stat.icon size={20} aria-hidden="true"/>
          </div>
        </div>

        <p className="agri-number mt-4 text-3xl break-words">
          {stat.value}
        </p>
        <p className="mt-2 text-xs text-muted-foreground">
          {stat.detail}
        </p>
      </article>)}
    </section>

    <div className={`grid gap-5 ${
      trader?"":"xl:grid-cols-[1.35fr_1fr]"
    }`}>

      {!trader&&<section className="agri-panel overflow-hidden">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-5">
          <div>
            <h2 className="text-xl font-semibold">
              {text("My fields","என் வயல்கள்")}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {text("Your registered field portfolio","பதிவு செய்யப்பட்ட வயல்களின் தொகுப்பு")}
            </p>
          </div>

          <Link href="/farms"
            className="inline-flex items-center gap-2 font-semibold text-primary underline">
            {text("Manage farms","வயல்களை நிர்வகிக்கவும்")}
            <ArrowUpRight size={16} aria-hidden="true"/>
          </Link>
        </header>

        <div className="space-y-3 p-5">
          <Message loading={farms.loading} error={farms.error}/>

          {farms.data?.length===0&&
            <div className="rounded-xl border border-dashed border-border p-6 text-center">
              <LandPlot className="mx-auto mb-3 text-primary"
                size={36} aria-hidden="true"/>
              <p>{text(
                "Add a boundary to see satellite and weather data for a field.",
                "ஒரு வயலின் செயற்கைக்கோள் மற்றும் வானிலைத் தரவைப் பார்க்க அதன் எல்லையைச் சேர்க்கவும்."
              )}</p>
              <Link href="/farms"
                className="mt-3 inline-block font-semibold text-primary underline">
                {text("Register a field","வயலைப் பதிவு செய்யவும்")}
              </Link>
            </div>}

          {farms.data?.map(farm=><Link
            key={farm._id}
            href={"/monitoring?farm="+encodeURIComponent(farm._id)}
            className="agri-interactive flex items-center gap-4 rounded-xl border border-border p-4 hover:bg-muted/40">

            <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-secondary text-primary">
              <Sprout size={24} aria-hidden="true"/>
            </div>

            <div className="min-w-0 grow">
              <strong className="block break-words">
                {farm.farmName}
              </strong>
              <p className="text-sm text-muted-foreground">
                {farm.cropType}
              </p>
              <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                <MapPin size={13} aria-hidden="true"/>
                {farm.areaUnit==="hectares"&&Number.isFinite(farm.area)
                  ?number.format(farm.area)+" "+
                    text("ha (boundary estimate)","ஹெக்டேர் (எல்லை மதிப்பீடு)")
                  :text("Area unavailable","பரப்பளவு கிடைக்கவில்லை")}
              </p>
            </div>

            <ArrowRight size={18}
              className="shrink-0 text-primary"
              aria-hidden="true"/>
          </Link>)}
        </div>
      </section>}

      <section className="agri-panel overflow-hidden">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-5">
          <div>
            <h2 className="text-xl font-semibold">
              {text("Open simulated orders","நிலுவையிலுள்ள மாதிரி ஆர்டர்கள்")}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {text("Reservations and dispatches","முன்பதிவுகள் மற்றும் அனுப்புதல்கள்")}
            </p>
          </div>

          <Link href="/marketplace#market-orders"
            className="font-semibold text-primary underline">
            {text("Order history","ஆர்டர் வரலாறு")}
          </Link>
        </header>

        <div className="p-5">
          <Message loading={orders.loading} error={orders.error}/>

          {open?.length===0&&
            <div className="rounded-xl bg-muted/50 p-6 text-center">
              <Package size={32}
                className="mx-auto mb-3 text-muted-foreground"
                aria-hidden="true"/>
              <p>{text(
                "No open reservations or dispatches.",
                "நிலுவை முன்பதிவு அல்லது அனுப்புதல் இல்லை."
              )}</p>
            </div>}

          {!!open?.length&&
            <ul className="divide-y divide-border">
              {open.slice(0,5).map(({cropName,order})=>
                <li key={order._id}
                  className="flex flex-wrap items-center justify-between gap-3 py-4">
                  <div>
                    <strong>{cropName}</strong>
                    <p className="text-sm text-muted-foreground">
                      {number.format(order.quantityKg)} {text("kg","கிலோ")}
                    </p>
                  </div>
                  <span className="rounded-lg bg-secondary px-3 py-1.5 text-xs font-semibold text-secondary-foreground">
                    {text(order.status,localStatus[order.status]??order.status)}
                  </span>
                </li>
              )}
            </ul>}
        </div>
      </section>
    </div>

    <section aria-label={text("Workflow shortcuts","பணிக் குறுக்குவழிகள்")}>
      <h2 className="mb-4 text-xl font-semibold">
        {text("Your next actions","உங்கள் அடுத்த பணிகள்")}
      </h2>

      <div className="grid gap-4 md:grid-cols-3">
        {tools.map(tool=><Link key={tool.href}
          href={tool.href}
          className="agri-panel agri-interactive p-5 hover:bg-muted/30">

          <div className="flex items-center justify-between">
            <div className="rounded-xl bg-secondary p-3 text-primary">
              <tool.icon size={22} aria-hidden="true"/>
            </div>
            <ArrowUpRight size={19}
              className="text-muted-foreground"
              aria-hidden="true"/>
          </div>

          <h3 className="mt-4 font-semibold">{tool.label}</h3>
          <p className="mt-2 text-sm text-muted-foreground">
            {tool.detail}
          </p>
        </Link>)}
      </div>
    </section>
  </Workspace>;
}
