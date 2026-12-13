"use client";

import ScienceDisplay from "@/components/ScienceDisplay";
import dynamic from "next/dynamic";
import Link from "next/link";
import {MapPin,Layers,Sprout} from "lucide-react";
import FarmAssessment from "@/components/FarmAssessment";
import FarmTwin from "@/components/FarmTwin";
import CropPhotoCheck from "@/components/CropPhotoCheck";
import YieldEstimate from "@/components/YieldEstimate";
import CropCalendar from "@/components/CropCalendar";
import CropWaterPlanner from "@/components/CropWaterPlanner";
import SatelliteCollection from "@/components/SatelliteCollection";
import SatelliteWorkspace from "@/components/maps/SatelliteWorkspace";
import {useState,useEffect,useRef} from "react";
import {useApi} from "@/hooks/useApi";
import {useLanguage} from "@/components/providers/Language";
import {backendApi,errorMessage} from "@/services/api";
import type {Farm,ScienceResult,Acquisition} from "@/services/types";
import {Workspace,Panel,Message,fieldClass,actionClass} from "@/components/ui/Workspace";

const FarmMap=dynamic(
  ()=>import("@/components/maps/FarmMap"),
  {ssr:false}
);

type ResultState = {
  data?: ScienceResult;
  loading?: boolean;
  error?: string;
};

const sections = [
  ["weather","Current and forecast weather"],
  ["soil","Soil estimates"],
  ["observations","Observation history"],
  ["vegetation","Monthly vegetation and moisture"],
  ["forecast","Vegetation forecast"],
  ["historical-weather","Historical weather"],
  ["climate-comparison","Climate comparison"],
  ["satellite/process","Processed satellite observation"]
];

function dateAgo(days:number) {
  const date=new Date();
  date.setUTCDate(date.getUTCDate()-days);
  return date.toISOString().slice(0,10);
}

function normalize(data:unknown):ScienceResult {
  if(Array.isArray(data)) {
    return {
      status:data.length?"available":"unavailable",
      observations:data,
      reason:data.length?undefined:"No processed observations stored"
    };
  }
  return data as ScienceResult;
}

async function retrieve(
  farmId:string,
  kind:string,
  payload:Record<string,unknown>={},
  signal?:AbortSignal
):Promise<ScienceResult> {
  const path="/intelligence/"+farmId+"/";
  const response=kind==="vegetation"||kind==="observations"
    ? await backendApi.get(path+kind,{params:payload,signal})
    : await backendApi.post(
        path+(kind==="historical-weather"?"weather":kind),
        payload,
        {signal}
      );
  const normalized=normalize(response.data.data);
  return kind==="observations"?{...normalized,next_cursor:response.data.next_cursor}:normalized;
}

function FarmIntelligence({farmId,crop,district,farm}:{farmId:string;crop:string;district:string;farm?:Farm}) {
  const [showSpatial,setShowSpatial]=useState(false);
  const [spatialRevision,setSpatialRevision]=useState(0);
  const {text}=useLanguage();
  const [sensor,setSensor]=useState("sentinel-2");
  const [tab,setActiveTab]=useState("overview");
  const [visitedTabs,setVisitedTabs]=useState<string[]>(["overview"]);

  function setTab(next:string) {
    setVisitedTabs(previous=>
      previous.includes(next)?previous:[...previous,next]
    );
    setActiveTab(next);
  }
  const [overviewRequested,setOverviewRequested]=useState(false);
  const loadedEnvironment=useRef(new Set<string>());

  const tabs=[
    ["overview",text("Overview","கண்ணோட்டம்")],
    ["environment",text("Weather & soil","வானிலை மற்றும் மண்")],
    ["satellite",text("Satellite intelligence","செயற்கைக்கோள் ஆய்வு")],
    ["planning",text("Crop planning","பயிர்த் திட்டமிடல்")]
  ];
  const [start,setStart]=useState(()=>dateAgo(14));
  const [end,setEnd]=useState(()=>dateAgo(1));
  const [cloud,setCloud]=useState(30);
  const [baseline,setBaseline]=useState(
    ()=>new Date().getUTCFullYear()-1
  );

  const [results,setResults]=useState<Record<string,ResultState>>({
    weather:{},
    soil:{},
    observations:{}
  });

  const [acquisitions,setAcquisitions]=useState<Acquisition[]>([]);
  const [searchStatus,setSearchStatus]=useState("");
  const [busy,setBusy]=useState(false);

  const nextAcquisition=acquisitions.find(item=>!item.stored);

  const validDates=Boolean(start&&end&&start<=end&&end<=dateAgo(0)
    &&(Date.parse(end)-Date.parse(start))/86400000<=365);
  const span=(Date.parse(end)-Date.parse(start))/86400000;
  const validHistory=validDates&&end<dateAgo(0)&&span<=365;
  const validClimate=validHistory&&
    start.slice(0,4)===end.slice(0,4)&&
    Number.isInteger(baseline)&&baseline>=1940&&baseline<Number(start.slice(0,4));

  useEffect(()=>{
    const controller=new AbortController();

    const kinds = tab==="environment"
      ? ["weather","soil"]
      : tab==="satellite"
      ? ["observations"]
      : [];

    for(const kind of kinds) {
      if(loadedEnvironment.current.has(kind))continue;
      queueMicrotask(()=>{
        if(controller.signal.aborted) return;
        setResults(previous=>({
          ...previous,
          [kind]:{...previous[kind],loading:true,error:undefined}
        }));
        void retrieve(farmId,kind,{},controller.signal)
        .then(data=>{
          if(!controller.signal.aborted) {
            if(tab==="environment"&&data.status==="available")loadedEnvironment.current.add(kind);
            setResults(previous=>({
              ...previous,[kind]:{data,loading:false}
            }));
          }
        })
        .catch(err=>{
          if(!controller.signal.aborted) {
            setResults(previous=>({
              ...previous,[kind]:{
                loading:false,error:errorMessage(err)
              }
            }));
          }
        });
      });
    }

    return ()=>controller.abort();
  },[farmId,tab]);

  async function request(
    kind:string,
    item?:string,
    period?:{start_date:string;end_date:string}
  ) {
    setBusy(true);

    setResults(previous=>({
      ...previous,
      [kind]:{...previous[kind],loading:true,error:undefined}
    }));

    if(kind==="satellite/search") {
      setSearchStatus("Searching satellite catalogues...");
      setAcquisitions([]);
    }

    try {
      const payload=kind.startsWith("satellite")
        ? {sensor,start_date:start,end_date:end,max_cloud:cloud,
            ...(item?{item_id:item}:{})}
        : kind==="historical-weather"
        ? {start_date:start,end_date:end}
        : kind==="climate-comparison"
        ? {start_date:start,end_date:end,baseline_year:baseline}
        : kind==="forecast"||kind==="vegetation"
        ? {sensor}
        : kind==="observations"&&item
        ? {cursor:item}
        : {};

      const data=await retrieve(farmId,kind,period??payload);

      if(kind==="satellite/search") {
        const rows=Array.isArray(data.observations)?data.observations as Acquisition[]:[];
        setAcquisitions(rows);
        setSearchStatus(
          rows.length
            ? `${rows.length} acquisitions found`
            : data.reason||"No matching acquisitions found"
        );
      }

      if(kind==="satellite/process"&&data.indices) {
        setSpatialRevision(value=>value+1);
        setAcquisitions(items=>items.map(a=>
          a.item_id===item?{...a,stored:true}:a
        ));

        const history=await retrieve(farmId,"observations");
        setResults(previous=>({
          ...previous,observations:{data:history}
        }));
      }

      setResults(previous=>{
        const older=kind==="observations"&&item?previous[kind]?.data?.observations:undefined;
        return {...previous,[kind]:{data:Array.isArray(older)&&Array.isArray(data.observations)
          ?{...data,status:"available",reason:undefined,observations:[...older,...data.observations]}
          :data,loading:false}};
      });

    } catch(err) {
      const message=errorMessage(err);

      if(kind==="satellite/search") setSearchStatus(message);

      setResults(previous=>({
        ...previous,
        [kind]:{
          ...previous[kind],loading:false,error:message
        }
      }));
    } finally {
      setBusy(false);
    }
  }

  return <>
    <nav aria-label={text("Monitoring sections","கண்காணிப்புப் பிரிவுகள்")}
      className="vision-monitor-tabs grid grid-cols-2 gap-1.5 xl:grid-cols-4">
      {tabs.map(([id,label])=>
        <button key={id} type="button"
          aria-pressed={tab===id}
          onClick={()=>setTab(id)}
          className={"min-h-12 rounded-md px-3 py-3 text-sm font-semibold "+
            (tab===id
              ?"bg-primary text-primary-foreground"
              :"text-muted-foreground hover:bg-muted")}>
          {label}
        </button>
      )}
    </nav>

    <div hidden={tab!=="overview"}>
      {overviewRequested ? <FarmAssessment key={farmId} farmId={farmId} rainfall={results["rainfall-context"]?.data}/>
        : <Panel>
          <h2 className="text-xl font-semibold">{text("Your field outlook","உங்கள் வயலின் நிலவரம்")}</h2>
          <p>{text("Review field checks, the next seven days and the evidence available for this farm.",
            "இந்த வயலுக்கான களச் சோதனைகள், அடுத்த ஏழு நாட்கள் மற்றும் கிடைக்கும் ஆதாரங்களைப் பாருங்கள்.")}</p>
          <button type="button" className={actionClass} onClick={()=>setOverviewRequested(true)}>
            {text("Load field outlook","வயல் நிலவரத்தைப் பார்க்கவும்")}
          </button>
        </Panel>}
      {overviewRequested&&<Panel>
        <h2 className="text-xl font-semibold">{text("Historical rainfall context","மழைப்பொழிவு வரலாற்று ஒப்பீடு")}</h2>
        <button type="button" className={actionClass} disabled={busy} onClick={()=>void request("rainfall-context")}>
          {text("Compare rainfall with 1991–2020","மழைப்பொழிவை 1991–2020 காலத்துடன் ஒப்பிடு")}
        </button>
        {results["rainfall-context"]?.loading&&<p role="status">{text("Loading rainfall history…","மழைப்பொழிவு வரலாறு ஏற்றப்படுகிறது…")}</p>}
        {results["rainfall-context"]?.error&&<p role="alert">{results["rainfall-context"].error}</p>}
        {results["rainfall-context"]?.data&&<ScienceDisplay data={results["rainfall-context"].data}/>}
      </Panel>}
      {tab==="overview"&&farmId&&<FarmTwin farmId={farmId}/>}
      {tab==="overview"&&farmId&&<CropPhotoCheck farmId={farmId}/>}
    </div>

    {sections.slice(0,5).map(([kind,title])=>{
      const state=results[kind];
      const active=tab===(kind==="weather"||kind==="soil"?"environment":
        kind==="forecast"?"planning":"satellite");

      return <div key={kind}
        hidden={!active}>
        <Panel>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-semibold">{title}</h2>
          <button
            className={actionClass}
            aria-label={title}
            disabled={busy||state?.loading}
            onClick={()=>void request(kind)}
          >
            {state?.data?"Refresh":title}
          </button>
        </div>

        {(kind==="vegetation"||kind==="forecast")&&
          <p className="text-sm">{text("Selected sensor","தேர்ந்தெடுத்த உணரி")} · {sensor}.{" "}
            {kind==="vegetation"
              ?text("This summary uses up to 400 recent records. Open Observation history to browse earlier records.",
                "இந்தச் சுருக்கம் சமீபத்திய 400 பதிவுகள் வரை பயன்படுத்துகிறது. பழைய பதிவுகளைக் காண பதிவுகள் வரலாற்றைத் திறக்கவும்.")
              :text("The forecast considers up to 1,000 recent records and appears only when validation supports it.",
                "இந்தக் கணிப்பு சமீபத்திய 1,000 பதிவுகள் வரை பரிசீலிக்கிறது. சரிபார்ப்பு ஆதரித்தால் மட்டுமே கணிப்பு காட்டப்படும்.")}</p>}

        <Message loading={state?.loading} error={state?.error}/>

        {state?.data
          ? active&&<ScienceDisplay data={state.data}/>
          : !state?.loading&&!state?.error&&
            <p>{text("No analysis requested yet.","இன்னும் ஆய்வு கோரப்படவில்லை.")}</p>}
        {active&&kind==="observations"&&typeof state?.data?.next_cursor==="string"&&
          <button type="button" className={actionClass} disabled={busy}
            onClick={()=>void request(kind,String(state.data?.next_cursor))}>
            {text("Load earlier observations","முந்தைய பதிவுகளை ஏற்றவும்")}
          </button>}
      </Panel></div>;
    })}

    <div hidden={tab!=="satellite"} className="space-y-5">
    {tab==="satellite"&&farm&&<div>
      {showSpatial?<SatelliteWorkspace key={farmId+":"+spatialRevision} farm={farm}/>:<button className={actionClass} type="button" onClick={()=>setShowSpatial(true)}>
        {text("Open satellite imagery","செயற்கைக்கோள் படங்களைத் திறக்கவும்")}
      </button>}
    </div>}
    <details className="rounded-xl border border-border bg-card p-4">
      <summary className="cursor-pointer font-semibold">{text("How to read satellite results","செயற்கைக்கோள் முடிவுகளைப் புரிந்துகொள்வது எப்படி")}</summary>
      <ul className="mt-3 space-y-2 text-sm">
        <li>{text("NDVI describes greenness. Compare dates from the same sensor and processing method.","NDVI தாவரப் பசுமையைக் குறிக்கிறது. ஒரே உணரி மற்றும் செயலாக்க முறையிலிருந்து கிடைத்த தேதிகளை ஒப்பிடுங்கள்.")}</li>
        <li>{text("NDMI responds to vegetation moisture. Confirm changes by inspecting the field.","NDMI தாவர ஈரப்பத மாற்றங்களைப் பிரதிபலிக்கிறது. மாற்றங்களை வயலில் நேரடியாகச் சரிபார்க்கவும்.")}</li>
        <li>{text("Valid coverage is the share of field pixels usable for that observation. Clouds and shadows reduce coverage.","பயன்படக்கூடிய பரப்பு என்பது தரமான படப்புள்ளிகள் உள்ள வயலின் பங்கு. மேகமும் நிழலும் இந்தப் பரப்பைக் குறைக்கும்.")}</li>
      </ul>
    </details>
    <Panel>
      <h2 className="vision-display">{text("Satellite acquisitions","செயற்கைக்கோள் பதிவுகள்")}</h2>

      <div className="grid sm:grid-cols-4 gap-4">
        <label>Sensor
          <select className={fieldClass} disabled={busy}
            value={sensor}
            onChange={e=>{
              setSensor(e.target.value);
              setAcquisitions([]);
              setSearchStatus("");
              setResults(previous=>({
                ...previous,vegetation:{},forecast:{}
              }));
            }}>
            <option value="sentinel-2">Sentinel-2</option>
            <option value="landsat">Landsat 8/9</option>
          </select>
        </label>

        <label>{text("Start date","தொடக்க தேதி")}
          <input type="date" className={fieldClass}
            max={end} disabled={busy} value={start}
            onChange={e=>{
              setStart(e.target.value);
              setAcquisitions([]);
              setSearchStatus("");
            }}/>
        </label>

        <label>{text("End date","முடிவு தேதி")}
          <input type="date" className={fieldClass}
            min={start} max={dateAgo(0)}
            disabled={busy} value={end}
            onChange={e=>{
              setEnd(e.target.value);
              setAcquisitions([]);
              setSearchStatus("");
            }}/>
        </label>

        <label>{text("Max scene cloud %","படத்தின் அதிகபட்ச மேக மூட்டம் (%)")}
          <input type="number" min={0} max={100}
            className={fieldClass} disabled={busy}
            value={cloud}
            onChange={e=>{
              setCloud(Number(e.target.value));
              setAcquisitions([]);
              setSearchStatus("");
            }}/>
        </label>
      </div>

      {!validDates&&<p role="alert">
        {text("Select a valid date range that does not end in the future.","எதிர்காலத்தில் முடியாத செல்லுபடியான தேதிகளைத் தேர்ந்தெடுக்கவும்.")}
      </p>}

      <div className="flex flex-wrap gap-3">
        <button className={actionClass}
          disabled={busy||!validDates||cloud<0||cloud>100}
          onClick={()=>void request("satellite/search")}>
          {text("Search acquisitions","செயற்கைக்கோள் பதிவுகளைத் தேடவும்")}
        </button>

        <button className={actionClass}
          disabled={busy||!validHistory}
          onClick={()=>void request("historical-weather")}>
          {text("Retrieve historical weather for these dates","இந்தத் தேதிகளுக்கான வரலாற்று வானிலையைப் பெறவும்")}
        </button>
      </div>

      {!validHistory&&<p className="text-sm">
        {text("Historical weather requires completed dates covering no more than 366 calendar days.","முடிந்த தேதிகளைத் தேர்ந்தெடுக்கவும். காலம் 366 நாட்களுக்கு மிகாமல் இருக்க வேண்டும்.")}
      </p>}

      <label>{text("Earlier comparison year","ஒப்பிடுவதற்கான முந்தைய ஆண்டு")}
        <input type="number" min={1940}
          max={Number(start.slice(0,4))-1}
          disabled={busy} className={fieldClass}
          value={baseline}
          onChange={e=>setBaseline(Number(e.target.value))}/>
      </label>

      <button className={actionClass}
        disabled={busy||!validClimate}
        onClick={()=>void request("climate-comparison")}>
        {text("Compare rainfall and reference ET","மழையையும் குறிப்பு ஆவியீர்ப்பையும் ஒப்பிடவும்")}
      </button>

      {!validClimate&&<p className="text-sm">
        {text("Climate comparison requires dates within one calendar year and an earlier comparison year.","ஒரே நாட்காட்டி ஆண்டுக்குள் தேதிகளையும் அதற்கு முந்தைய ஒப்பீட்டு ஆண்டையும் தேர்ந்தெடுக்கவும்.")}
      </p>}

      <p role="status">{searchStatus}</p>

      <p className="text-sm">
        {text("Processing computes NDVI, NDWI, NDMI, NDBI, EVI and SAVI. Cloudy or small farms may have no valid pixels.","செயலாக்கம் ஆறு குறியீடுகளைக் கணக்கிடுகிறது. மேகமுள்ள அல்லது சிறிய வயல்களில் பயன்படுத்தக்கூடிய படப்புள்ளிகள் இல்லாமல் இருக்கலாம்.")}
      </p>

      {nextAcquisition&&<button className={actionClass}
        disabled={busy}
        onClick={()=>void request(
          "satellite/process",nextAcquisition.item_id
        )}>
        {text("Process next unsaved acquisition","சேமிக்காத அடுத்த படத்தைச் செயலாக்கவும்")}
      </button>}

      {acquisitions.map(a=>
        <article key={a.item_id}
          className="border-t border-border pt-3 flex flex-wrap justify-between gap-3">
          <div>
            <p>{a.acquired_at} / {a.sensor}</p>
            <p className="text-xs">
              {a.item_id} {text("/ Scene cloud","/ படத்தின் மேக மூட்டம்")} {a.scene_cloud_percent}%
              {typeof a.farm_footprint_overlap==="number"
                ? " / Farm footprint overlap "+
                  (a.farm_footprint_overlap*100).toFixed(1)+"%"
                : ""}
            </p>
          </div>
          <button className={actionClass} disabled={busy}
            onClick={()=>void request("satellite/process",a.item_id)}>
            {a.stored?"Reprocess observation":"Process observation"}
          </button>
        </article>
      )}
    </Panel>

    </div>

    {sections.slice(5).map(([kind,title])=>{
      const state=results[kind];
      if(!state||tab!==(kind==="historical-weather"?"environment":"satellite"))return null;

      return <div key={kind}>
        <Panel>
        <h2 className="text-xl font-semibold">{title}</h2>
        <Message loading={state.loading} error={state.error}/>
        {state.data&&<ScienceDisplay data={state.data}/>}
      </Panel></div>;
    })}

    <div hidden={tab!=="planning"} className="space-y-5">
      {tab==="planning"&&<CropWaterPlanner key={farmId} farmId={farmId}/>}
      {visitedTabs.includes("planning")&&<YieldEstimate farmId={farmId} crop={crop} district={district}/>}
    </div>
    <div hidden={tab!=="satellite"}>
    {visitedTabs.includes("satellite")&&<SatelliteCollection farmId={farmId} active={tab==="satellite"}/>}
    </div>
    <div hidden={tab!=="planning"}>
    {visitedTabs.includes("planning")&&<CropCalendar crop={crop} district={district}
      canLoadWeather={!busy}
      loadWeather={(start_date,end_date)=>
        {setTab("environment");void request("historical-weather",undefined,{start_date,end_date});}}
    />}
    </div>
  </>;
}

export default function Monitoring() {
  const {text}=useLanguage();
  const farms=useApi<Farm[]>("/farms");
  const [selected,setSelected]=useState("");
  const [fieldMapOpened,setFieldMapOpened]=useState(false);

  useEffect(()=>{
    const id=new URLSearchParams(window.location.search).get("farm");
    if(id) queueMicrotask(()=>setSelected(id));
  },[]);

  const farmId=farms.data?.find(f=>f._id===selected)?._id
    ||farms.data?.[0]?._id;

  const currentFarm=farms.data?.find(f=>f._id===farmId);

  return <Workspace title={text("Farm Monitoring","வயல் கண்காணிப்பு")}
    description={text("Review satellite observations, modeled weather and soil estimates for a selected field.","தேர்ந்தெடுத்த வயலுக்கான செயற்கைக்கோள் பதிவுகள், வானிலை மாதிரி மற்றும் மண் மதிப்பீடுகளைப் பாருங்கள்.")}>

    <Message loading={farms.loading}
      empty={farms.data?.length===0}
      error={farms.error}/>

    <section className="vision-map-shell" aria-label={text("Selected field and boundary","தேர்ந்தெடுத்த வயலும் அதன் எல்லையும்")}>
      <div className="vision-map-aside space-y-5">
      <label className="block space-y-1">{text("Selected farm","தேர்ந்தெடுத்த வயல்")}
        <select name="monitoringFarm" className={fieldClass} value={farmId||""}
          onChange={e=>setSelected(e.target.value)}>
          <option value="" disabled>{text("Select a farm","ஒரு வயலைத் தேர்ந்தெடுக்கவும்")}</option>
          {farms.data?.map(f=>
            <option key={f._id} value={f._id}>{f.farmName}</option>
          )}
        </select>
      </label>
      {currentFarm&&<div className="min-w-0 space-y-5">
          <p className="agri-eyebrow text-primary">
            {text("Registered field","பதிவு செய்யப்பட்ட வயல்")}
          </p>

          <h2 className="text-2xl font-semibold break-words">
            {currentFarm.farmName}
          </h2>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl bg-muted/50 p-4">
              <Sprout size={20} className="mb-2 text-primary" aria-hidden="true"/>
              <p className="text-xs text-muted-foreground">
                {text("Crop","பயிர்")}
              </p>
              <strong>{currentFarm.cropType}</strong>
            </div>

            <div className="rounded-xl bg-muted/50 p-4">
              <Layers size={20} className="mb-2 text-primary" aria-hidden="true"/>
              <p className="text-xs text-muted-foreground">
                {text("Boundary area","எல்லைப் பரப்பளவு")}
              </p>
              <strong>{
                currentFarm.areaUnit==="hectares"&&Number.isFinite(currentFarm.area)
                ?currentFarm.area.toFixed(3)+" ha"
                :text("Unavailable","கிடைக்கவில்லை")
              }</strong>
            </div>
          </div>

          <p className="flex items-start gap-2 text-sm text-muted-foreground">
            <MapPin size={18} className="shrink-0 text-primary" aria-hidden="true"/>
            {text(
              "Open Satellite intelligence to inspect saved imagery and pixel quality.",
              "சேமித்த படங்களையும் படப்புள்ளித் தரத்தையும் பார்க்க செயற்கைக்கோள் ஆய்வைத் திறக்கவும்."
            )}
          </p>

          <Link href="/farms" className="font-semibold text-primary underline">
            {text("Manage registered fields","பதிவு செய்யப்பட்ட வயல்களை நிர்வகிக்கவும்")}
          </Link>
          <p className="border-t border-border pt-3 text-sm">
            <Link href="/#goal-6" className="text-primary underline">{text("How water balance supports responsible water use","நீர் சமநிலை பொறுப்பான நீர் பயன்பாட்டிற்கு எவ்வாறு உதவுகிறது")}</Link>
          </p>
      </div>}
      </div>
      {currentFarm&&<details className="min-w-0 rounded-xl border border-border p-3"
        onToggle={event=>{if(event.currentTarget.open)setFieldMapOpened(true);}}>
        <summary className="min-h-11 cursor-pointer font-semibold">
          {text("Field boundary map","வயல் எல்லை வரைபடம்")}
        </summary>
        {fieldMapOpened&&<FarmMap key={currentFarm._id} farms={[currentFarm]} readOnly height="clamp(255px,37vw,420px)"/>}
      </details>}
    </section>

    {farmId
      ? <FarmIntelligence key={farmId} farmId={farmId} crop={currentFarm?.cropType??""} district={currentFarm?.district??""} farm={currentFarm}/>
      : !farms.loading&&<Panel>
          <Link href="/farms" className="font-semibold text-primary underline">{text("Register a field to begin monitoring.","கண்காணிப்பைத் தொடங்க வயலைப் பதிவு செய்யுங்கள்.")}</Link>
        </Panel>}
  </Workspace>;
}

