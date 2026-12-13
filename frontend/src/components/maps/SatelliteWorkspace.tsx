"use client";

import dynamic from "next/dynamic";
import {useState,useEffect,useRef} from "react";
import {backendApi,errorMessage} from "@/services/api";
import {useApi} from "@/hooks/useApi";
import {useLanguage} from "@/components/providers/Language";
import {Panel,Message,actionClass,fieldClass} from "@/components/ui/Workspace";
import DataTableRegion from "@/components/ui/DataTableRegion";
import type {Farm} from "@/services/types";
import type {FarmOverlay} from "./FarmMap";

const FarmMap=dynamic(()=>import("./FarmMap"),{ssr:false});
type Preview={
  collection?:string;
  processing_method?:string;
  id:string;sensor:string;item_id:string;provider:string;acquired_at:string;processed_at:string;
  bounds:[number,number,number,number];width:number;height:number;resolution_m:number;
  layers:string[];quality_flags:string[];scene_cloud_percent?:number;farm_footprint_overlap?:number;
  coverage_detail?:{field_pixels:number;clear_pixel_coverage:number;rgb_valid_coverage:number;common_band_coverage:number};
  indices:Record<string,{mean?:number|null;valid_pixels:number;valid_coverage:number}>;
};
const percent=(value:number|null|undefined)=>typeof value==="number"?(value*100).toFixed(1)+"%":"—";
const daysSince=(timestamp:string,viewedAt:number)=>{
  const elapsed=viewedAt-Date.parse(timestamp);
  return Number.isFinite(elapsed)&&elapsed>=0?Math.floor(elapsed/86400000):null;
};

function currentPreview(scene:Preview) {
  return scene.sensor==="sentinel-2"
    ? scene.collection==="sentinel-2-c1-l2a" &&
      scene.processing_method==="sentinel-c1-nearest-v3"
    : scene.collection==="landsat-c2-l2" &&
      scene.processing_method==="nearest-per-index-v2";
}

function usableLayers(scene:Preview) {
  return scene.layers.filter(name=>{
    if(name==="RGB")
      return (scene.coverage_detail?.rgb_valid_coverage??0)>0;
    if(name==="QUALITY")
      return (scene.coverage_detail?.field_pixels??0)>0;
    return (scene.indices[name]?.valid_pixels??0)>0;
  });
}

function hasImagery(scene:Preview) {
  return usableLayers(scene).some(name=>name!=="QUALITY");
}

function FieldInsights({scene,viewedAt}:{scene:Preview;viewedAt:number}) {
  const {text}=useLanguage();

  const metrics=[
    {
      key:"NDVI",
      title:text("Plant greenness","பயிர் பசுமை"),
      meaning:text(
        "Higher values generally indicate greener vegetation.",
        "அதிக மதிப்புகள் பொதுவாக அதிக பயிர் பசுமையைக் குறிக்கும்."
      ),
      action:text(
        "Inspect areas with lower greenness for uneven growth.",
        "குறைந்த பசுமை உள்ள பகுதிகளில் பயிர் வளர்ச்சியைச் சரிபார்க்கவும்."
      )
    },
    {
      key:"NDMI",
      title:text("Vegetation moisture signal","பயிர் ஈரப்பதக் குறியீடு"),
      meaning:text(
        "Reflects vegetation moisture conditions, not direct soil moisture.",
        "இது பயிரின் ஈரப்பத நிலையைக் குறிக்கும்; நேரடி மண் ஈரப்பதம் அல்ல."
      ),
      action:text(
        "Check soil moisture and irrigation records before changing watering.",
        "நீர்ப்பாசனத்தை மாற்றும் முன் மண் ஈரப்பதத்தையும் பாசனப் பதிவுகளையும் சரிபார்க்கவும்."
      )
    },
    {
      key:"NDWI",
      title:text("Surface water signal","மேற்பரப்பு நீர்க் குறியீடு"),
      meaning:text(
        "Helps distinguish open water from surrounding land.",
        "சுற்றியுள்ள நிலத்திலிருந்து திறந்த நீர்ப்பரப்பை வேறுபடுத்த உதவுகிறது."
      ),
      action:text(
        "Inspect suspected standing water in the field.",
        "வயலில் நீர் தேங்கியிருக்கிறதா என்று நேரடியாகச் சரிபார்க்கவும்."
      )
    },
    {
      key:"NDBI",
      title:text("Surface characteristics","நில மேற்பரப்பின் தன்மை"),
      meaning:text(
        "Responds to built surfaces and exposed soil; it is not a crop health score.",
        "கட்டிடங்கள் மற்றும் வெற்று மண்ணின் தன்மையைக் குறிக்கும்; இது பயிர் ஆரோக்கிய மதிப்பெண் அல்ல."
      ),
      action:text(
        "Compare unusual areas with the true-colour image.",
        "மாறுபட்ட பகுதிகளை உண்மை வண்ணப் படத்துடன் ஒப்பிடவும்."
      )
    },
    {
      key:"EVI",
      title:text("Vegetation density signal","தாவர அடர்த்திக் குறியீடு"),
      meaning:text(
        "Provides another view of vegetation greenness and density.",
        "தாவர பசுமை மற்றும் அடர்த்தியைப் புரிந்துகொள்ள உதவுகிறது."
      ),
      action:text(
        "Compare with NDVI and inspect uneven growth.",
        "NDVI உடன் ஒப்பிட்டு சீரற்ற வளர்ச்சியைச் சரிபார்க்கவும்."
      )
    },
    {
      key:"SAVI",
      title:text("Soil-adjusted greenness","மண் தாக்கம் சரிசெய்த பசுமை"),
      meaning:text(
        "Reduces some effects of exposed soil on vegetation measurements.",
        "தாவர அளவீடுகளில் வெற்று மண்ணின் சில தாக்கங்களைக் குறைக்கிறது."
      ),
      action:text(
        "Compare sparse vegetation areas with field observations.",
        "குறைந்த தாவர அடர்த்தி உள்ள பகுதிகளை நேரடியாகச் சரிபார்க்கவும்."
      )
    }
  ];

  const age=daysSince(scene.acquired_at,viewedAt);

  return <section className="space-y-4 rounded-2xl border border-border bg-background p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p className="agri-eyebrow text-primary">
          {text("Satellite observations","செயற்கைக்கோள் பதிவுகள்")}
        </p>
        <h3 className="text-xl font-bold">
          {text("Understand your field","உங்கள் வயலைப் புரிந்துகொள்ளுங்கள்")}
        </h3>
      </div>
      <span className="rounded-lg bg-muted px-3 py-2 text-sm">
        {age===null?text("Acquisition time unavailable","பதிவு நேரம் கிடைக்கவில்லை"):<>{age} {text("days old","நாட்களுக்கு முந்தையது")}</>}
      </span>
    </div>

    {age!==null&&age>30&&<p role="status" className="rounded-xl border border-amber-500/40 p-3 text-sm">
      {text(
        "This observation is older than 30 days. Do not use it to judge today's field conditions.",
        "இந்தப் பதிவு 30 நாட்களுக்கு முந்தையது. இன்றைய வயல் நிலையை மதிப்பிட இதைப் பயன்படுத்த வேண்டாம்."
      )}
    </p>}

    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {metrics.map(metric=>{
        const stat=scene.indices[metric.key];
        const mean=stat?.mean;
        const available=typeof mean==="number"&&Number.isFinite(mean)&&
          stat.valid_pixels>0;

        return <article key={metric.key}
          className="rounded-xl border border-border bg-card p-4 space-y-3">
          <div className="flex justify-between gap-2">
            <h4 className="font-semibold">{metric.title}</h4>
            <span className="text-xs text-muted-foreground">{metric.key}</span>
          </div>

          <p className="text-3xl font-bold tabular-nums">
            {available?mean.toFixed(3):"—"}
          </p>

          <p className="text-xs text-muted-foreground">
            {text("Usable coverage","பயன்படக்கூடிய பரப்பு")}:
            {" "}{percent(stat?.valid_coverage)}
          </p>

          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary"
              style={{width:`${Math.max(0,Math.min(100,(stat?.valid_coverage??0)*100))}%`}}/>
          </div>

          {available?<p className="text-sm">{metric.meaning}</p>:
            <p className="text-sm">
              {text("Insufficient usable data.","போதுமான தரவு இல்லை.")}
            </p>}

          {available&&stat.valid_coverage>=0.5&&age!==null&&age<=30&&
            <div className="rounded-lg bg-muted/60 p-3 text-sm">
              <strong>{text("Field check","களச் சோதனை")}</strong>
              <p className="mt-1">{metric.action}</p>
            </div>}

          {available&&stat.valid_coverage<0.5&&
            <p className="text-sm text-muted-foreground">
              {text(
                "Limited coverage. Avoid conclusions about the whole field.",
                "குறைந்த பரப்பு. முழு வயலைப் பற்றிய முடிவுகளைத் தவிர்க்கவும்."
              )}
            </p>}
        </article>;
      })}
    </div>

    <p className="text-sm text-muted-foreground">
      {text(
        "These are satellite-derived indices, not disease diagnoses or irrigation prescriptions. Coverage describes usable pixels, not measurement accuracy.",
        "இவை செயற்கைக்கோள் குறியீடுகள் மட்டுமே. நோய் கண்டறிதல் அல்லது நீர்ப்பாசன பரிந்துரை அல்ல. பயன்படக்கூடிய பரப்பு அளவீட்டின் துல்லியத்தைக் குறிக்காது."
      )}
    </p>
  </section>;
}

export default function SatelliteWorkspace({farm}:{farm:Farm}) {
  const {text}=useLanguage();
  const [start,setStart]=useState("");
  const [end,setEnd]=useState("");
  const [range,setRange]=useState("");
  return <>
    <details className="rounded-xl border border-border p-4">
      <summary className="min-h-11 cursor-pointer font-semibold">{text("Filter saved previews by acquisition date","படம் பெறப்பட்ட தேதியால் சேமித்த படங்களை வடிகட்டவும்")}</summary>
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={event=>{
        event.preventDefault();
        const query=new URLSearchParams();
        if(start)query.set("start_date",start);
        if(end)query.set("end_date",end);
        setRange(query.toString());
      }}>
        <label>{text("Saved previews from (UTC)","சேமித்த படங்கள் தொடக்கம் (UTC)")}<input type="date" className={fieldClass} value={start} max={end||undefined} onChange={event=>setStart(event.target.value)}/></label>
        <label>{text("Saved previews through (UTC)","சேமித்த படங்கள் முடிவு (UTC)")}<input type="date" className={fieldClass} value={end} min={start||undefined} onChange={event=>setEnd(event.target.value)}/></label>
        <button className={actionClass}>{text("Apply saved date filter","சேமித்த படங்களின் தேதி வடிகட்டியைப் பயன்படுத்து")}</button>
        {range&&<button type="button" className={actionClass} onClick={()=>{setStart("");setEnd("");setRange("");}}>{text("Clear saved date filter","தேதி வடிகட்டியை நீக்கு")}</button>}
      </form>
    </details>
    <SatelliteMaps key={farm._id+range} farm={farm} range={range}/>
  </>;
}

function SatelliteMaps({farm,range}:{farm:Farm;range:string}) {
  const {text,language}=useLanguage();
  const path="/intelligence/"+farm._id+"/satellite/previews";
  const request=useApi<Preview[]>(range?path+"?"+range:path);
  const [sensor,setSensor]=useState("");
  const [selection,setSelection]=useState("");
  const [layer,setLayer]=useState("RGB");
  const [opacity,setOpacity]=useState(.85);
  const [fit,setFit]=useState(0);
  const [failed,setFailed]=useState("");
  const [comparisonId,setComparisonId]=useState("");
  const [comparisonFailure,setComparisonFailure]=useState("");
  const [viewedAt,setViewedAt]=useState(()=>Date.now());
  const [recovering,setRecovering]=useState(false);
  const [recoveryMessage,setRecoveryMessage]=useState("");
  const [older,setOlder]=useState<Preview[]>([]);
  const [olderCursor,setOlderCursor]=useState<string|null>();
  const [olderBusy,setOlderBusy]=useState(false);
  const [olderError,setOlderError]=useState("");
  const [fullScreen,setFullScreen]=useState(false);
  const [fullScreenError,setFullScreenError]=useState(false);
  const fullScreenArea=useRef<HTMLDivElement>(null);
  const fullScreenButton=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    const sync=()=>{
      const expanded=document.fullscreenElement===fullScreenArea.current;
      setFullScreen(expanded);
      if (!expanded && !document.fullscreenElement) fullScreenButton.current?.focus({preventScroll:true});
    };
    document.addEventListener("fullscreenchange",sync);
    return ()=>document.removeEventListener("fullscreenchange",sync);
  },[]);
  const attempted=useRef(false);
  const cursor=olderCursor===undefined?request.nextCursor:olderCursor;
  const previews=[...new Map([...(request.data??[]),...older].map(item=>[item.id,item])).values()];
  const scenes=previews
    .filter(currentPreview)
    .filter(hasImagery)
    .filter(scene=>!sensor||scene.sensor===sensor)
    .sort((a,b)=>Date.parse(b.acquired_at)-Date.parse(a.acquired_at));

  const scene=scenes.find(item=>item.id===selection)
    ??scenes.find(item=>usableLayers(item).includes(layer))
    ??scenes[0];

  const availableLayers=scene?usableLayers(scene):[];
  const activeLayer=availableLayers.includes(layer)
    ?layer
    :availableLayers[0]??"";

  const key=scene&&activeLayer?scene.id+"/"+activeLayer:"";
  const earlier=scene&&activeLayer?scenes.filter(item=>
    item.sensor===scene.sensor &&
    Date.parse(item.acquired_at)<Date.parse(scene.acquired_at) &&
    usableLayers(item).includes(activeLayer)
  ):[];
  const comparison=earlier.find(item=>item.id===comparisonId);

  async function loadEarlier(){
    if(!cursor||olderBusy)return;
    setOlderBusy(true);setOlderError("");
    try{
      const params=new URLSearchParams(range);
      params.set("cursor",cursor);
      const response=await backendApi.get<{data:Preview[];next_cursor:string|null}>(path,{params});
      setOlder(items=>[...items,...response.data.data]);
      setOlderCursor(response.data.next_cursor);
    }catch(error){setOlderError(errorMessage(error));}
    finally{setOlderBusy(false);}
  }

  function refreshPreviews(){
    setOlder([]);setOlderCursor(undefined);setOlderError("");
    request.reload();
  }

  async function recoverImagery(signal?:AbortSignal) {
    setRecovering(true);
    setRecoveryMessage("Searching for usable satellite imagery...");

    try {
      const end=new Date();
      const start=new Date(+end-45*86400000);
      const selectedSensor=sensor||"sentinel-2";
      const payload={
        sensor:selectedSensor,
        start_date:start.toISOString().slice(0,10),
        end_date:end.toISOString().slice(0,10),
        max_cloud:30
      };

      const root="/intelligence/"+farm._id+"/satellite/";

      const search=await backendApi.post(
        root+"search",payload,{signal}
      );

      const rows=search.data.data?.observations;

      if(!Array.isArray(rows)||!rows.length) {
        setRecoveryMessage(
          "No matching recent satellite acquisitions were found."
        );
        return;
      }

      const candidates=rows
        .filter(row=>typeof row.item_id==="string")
        .sort((a,b)=>
          (a.scene_cloud_percent??100)-
          (b.scene_cloud_percent??100)
        ).slice(0,3);

      for(const candidate of candidates) {
        if(signal?.aborted)return;

        setRecoveryMessage(
          "Processing acquisition "+candidate.acquired_at?.slice(0,10)+"..."
        );

        const response=await backendApi.post(
          root+"process",
          {...payload,item_id:candidate.item_id},
          {signal,timeout:90000}
        );

        const data=response.data.data;
        const rgb=data?.coverage_detail?.rgb_valid_coverage??0;
        const validIndex=Object.values(
          data?.indices??{}
        ).some(value=>
          Number((value as {valid_pixels?:number}).valid_pixels)>0
        );

        if(rgb>0||validIndex) {
          setSelection("");
          setLayer(rgb>0?"RGB":"NDVI");
          setFailed("");
          setViewedAt(Date.now());
          setRecoveryMessage(
            "Usable satellite observation processed. Loading map..."
          );
          refreshPreviews();
          return;
        }
      }

      setRecoveryMessage(
        "Recent acquisitions contain no usable field imagery."
      );

    } catch(error) {
      if(!signal?.aborted)
        setRecoveryMessage(errorMessage(error));
    } finally {
      if(!signal?.aborted)setRecovering(false);
    }
  }

  useEffect(()=>{
    if(range||request.loading||request.error||!request.data||
       attempted.current)return;

    attempted.current=true;

    if(request.nextCursor||request.data.some(item=>
      currentPreview(item)&&hasImagery(item)
    ))return;

    const controller=new AbortController();

    const timer=window.setTimeout(()=>{
      void recoverImagery(controller.signal);
    },0);

    return ()=>{
      window.clearTimeout(timer);
      controller.abort();
      attempted.current=false;
    };
    // Run initial recovery once per mounted farm workspace.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[request.loading,request.error,request.data]);
  const api=(process.env.NEXT_PUBLIC_BACKEND_URL||"/api").replace(/\/$/,"");
  function mapOverlay(item:Preview,onError:()=>void):FarmOverlay {
    const [west,south,east,north]=item.bounds;
    return {url:api+path+"/"+item.id+"/"+activeLayer+"?version="+encodeURIComponent(item.processed_at)+"&view="+viewedAt,
      bounds:[[south,west],[north,east]],opacity,label:activeLayer+" "+item.acquired_at,onError};
  }
  const detail=scene?.coverage_detail;
  const age=scene?daysSince(scene.acquired_at,viewedAt):null;
  function acquisitionTime(item:Preview) {
    const timestamp=Date.parse(item.acquired_at);
    return Number.isFinite(timestamp)
      ? new Intl.DateTimeFormat(language==="ta"?"ta-IN":"en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"UTC"}).format(timestamp)+" UTC"
      : text("Acquisition time unavailable","பதிவு நேரம் கிடைக்கவில்லை");
  }
  const smallField=scene?.quality_flags.includes("small_farm_relative_to_resolution");
  async function toggleFullScreen() {
    setFullScreenError(false);
    const area=fullScreenArea.current;
    if (!area) return;
    try {
      if (document.fullscreenElement===area) await document.exitFullscreen();
      else await area.requestFullscreen();
    } catch {
      setFullScreenError(true);
    }
  }
  return <Panel>
    <div ref={fullScreenArea} className="vision-satellite-studio space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="scroll-mt-24 text-xl font-semibold">{text("Satellite imagery and index maps","செயற்கைக்கோள் படங்களும் குறியீட்டு வரைபடங்களும்")}</h2>
      <button ref={fullScreenButton} type="button" className={actionClass} aria-pressed={fullScreen}
        onClick={()=>void toggleFullScreen()}>
        {fullScreen ? text("Exit full-screen maps","முழுத்திரை வரைபடத்திலிருந்து வெளியேறுங்கள்") : text("Open full-screen maps","வரைபடங்களை முழுத்திரையில் திறக்கவும்")}
      </button>
      <button type="button" className={actionClass} disabled={olderBusy} onClick={()=>{setFailed("");setComparisonFailure("");setViewedAt(Date.now());refreshPreviews();}}>{text("Refresh map layers","வரைபட அடுக்குகளைப் புதுப்பிக்கவும்")}</button>
    </div>
    {fullScreenError&&<p role="status">{text("Full screen is unavailable in this browser. The map controls remain available here.","இந்த உலாவியில் முழுத்திரை கிடைக்கவில்லை. வரைபடக் கட்டுப்பாடுகளை இங்கேயே பயன்படுத்தலாம்.")}</p>}
    <Message loading={request.loading} error={request.error}/>
    {!range&&<div className="flex flex-wrap items-center gap-3">
      <button type="button" className={actionClass}
        disabled={recovering||request.loading||olderBusy}
        onClick={()=>void recoverImagery()}>
        {recovering?text("Processing satellite imagery...","செயற்கைக்கோள் படங்கள் செயலாக்கப்படுகின்றன…"):text("Retrieve usable satellite imagery","பயன்படக்கூடிய செயற்கைக்கோள் படங்களைப் பெறவும்")}
      </button>
      {recoveryMessage&&<p role="status" className="text-sm">{recoveryMessage}</p>}
    </div>}
    {range&&<p role="status">{text("Showing saved previews within the applied UTC dates. Search acquisitions to discover additional imagery.",
      "தேர்ந்தெடுத்த UTC தேதிகளில் சேமித்த படங்களைக் காட்டுகிறது. கூடுதல் படங்களுக்கு செயற்கைக்கோள் பதிவுகளைத் தேடுங்கள்.")}</p>}
    {!request.loading&&!scene&&<p className="rounded-xl border border-border bg-muted p-4">
      {text("No usable current-version imagery is saved for this selection. Older incompatible imagery is excluded.","இந்தத் தேர்வுக்குப் பொருந்தும் தற்போதைய படங்கள் சேமிக்கப்படவில்லை. பொருந்தாத பழைய படங்கள் விலக்கப்பட்டுள்ளன.")}
    </p>}
    {!request.loading&&!request.error&&!previews.length&&!cursor&&<p>{text("No spatial images saved. Search and process an acquisition, or reprocess an older observation.","படங்கள் சேமிக்கப்படவில்லை. ஒரு பதிவைத் தேடிச் செயலாக்கவும் அல்லது பழைய பதிவை மீண்டும் செயலாக்கவும்.")}</p>}
    {cursor&&<button type="button" className={actionClass} onClick={()=>void loadEarlier()} disabled={olderBusy||recovering}>
      {olderBusy?text("Loading earlier previews…","முந்தைய படங்கள் ஏற்றப்படுகின்றன…"):text("Load earlier saved previews","முந்தைய சேமித்த படங்களை ஏற்றவும்")}
    </button>}
    <Message error={olderError}/>
    {smallField&&<p className="rounded-lg bg-muted p-3 text-sm">{text("This field has too few pixels to interpret variation within it reliably.","இந்த வயலுக்குள் உள்ள வேறுபாடுகளை நம்பகமாக விளக்கப் போதிய படப்புள்ளிகள் இல்லை.")}</p>}
    {!!previews.length&&<div className="grid gap-3 sm:grid-cols-3">
      <div><label htmlFor="preview-sensor">{text("Map sensor","வரைபட உணரி")}</label><select id="preview-sensor" className={fieldClass} value={sensor} onChange={e=>setSensor(e.target.value)}>
        <option value="">{text("All sensors","எல்லா உணரிகளும்")}</option><option value="sentinel-2">Sentinel-2</option><option value="landsat">Landsat 8/9</option>
      </select></div>
      <div><label htmlFor="preview-acquisition">{text("Saved acquisition","சேமித்த பதிவு")}</label><select id="preview-acquisition" className={fieldClass} disabled={!scene} value={scene?.id??""} onChange={e=>setSelection(e.target.value)}>
        {!scene&&<option value="">{text("No saved acquisition","சேமித்த பதிவு இல்லை")}</option>}
        {scenes.map(item=><option key={item.id} value={item.id}>{item.acquired_at.slice(0,10)} · {item.sensor} · {item.item_id}</option>)}
      </select></div>
      <div><label htmlFor="preview-layer">{text("Map layer","வரைபட அடுக்கு")}</label><select id="preview-layer" className={fieldClass} disabled={!scene} value={activeLayer} onChange={e=>{setLayer(e.target.value);setFailed("");}}>
        {availableLayers.map(name=><option key={name} value={name}>{name}</option>)}
      </select></div>
    </div>}
    <div className="flex flex-wrap items-center gap-4">
      <button type="button" className={actionClass} onClick={()=>setFit(value=>value+1)}>{text("Fit map to field","வயலுக்கு வரைபடத்தைப் பொருத்தவும்")}</button>
      {scene&&<label className="flex items-center gap-2">{text("Layer opacity","அடுக்கின் ஒளிபுகாமை")} <input type="range" min={0} max={1} step={.05} value={opacity} onChange={e=>setOpacity(Number(e.target.value))}/></label>}
    </div>
    {scene&&<div className="border-t border-border pt-3">
      <label htmlFor="satellite-compare" className="font-semibold">{text("Compare with an earlier acquisition","முந்தைய பதிவுடன் ஒப்பிடுங்கள்")}</label>
      <select id="satellite-compare" className={fieldClass} disabled={!earlier.length}
        value={comparison?.id??""} onChange={event=>{setComparisonId(event.target.value);setComparisonFailure("");}}>
        <option value="">{earlier.length?text("Single map","ஒரு வரைபடம்"):text("No earlier acquisition with this layer and sensor","இந்த அடுக்கு மற்றும் உணரிக்கு முந்தைய பதிவு இல்லை")}</option>
        {earlier.map(item=><option key={item.id} value={item.id}>{acquisitionTime(item)} · {item.item_id}</option>)}
      </select>
    </div>}
    <div className={`grid gap-4 [&_img.leaflet-image-layer]:[image-rendering:pixelated] ${comparison?"lg:grid-cols-2":""}`}>
      <section className="min-w-0 space-y-2" aria-label={text("Selected acquisition map","தேர்ந்தெடுத்த பதிவின் வரைபடம்")}>
        {scene&&<h3 className="font-semibold">{text("Selected acquisition","தேர்ந்தெடுத்த பதிவு")} · {acquisitionTime(scene)}</h3>}
        <FarmMap farms={[farm]} readOnly height="clamp(340px, 55vh, 720px)"
          overlay={scene&&activeLayer?mapOverlay(scene,()=>setFailed(key)):undefined} fit={fit}/>
      </section>
      {comparison&&<section className="min-w-0 space-y-2" aria-label={text("Earlier acquisition map","முந்தைய பதிவின் வரைபடம்")}>
        <h3 className="font-semibold">{text("Earlier acquisition","முந்தைய பதிவு")} · {acquisitionTime(comparison)}</h3>
        <FarmMap farms={[farm]} readOnly height="clamp(340px, 55vh, 720px)"
          overlay={mapOverlay(comparison,()=>setComparisonFailure(comparison.id+"/"+activeLayer))} fit={fit}/>
        {comparisonFailure===comparison.id+"/"+activeLayer&&<p role="alert">{text("The earlier preview could not load.","முந்தைய படத்தை ஏற்ற முடியவில்லை.")}</p>}
      </section>}
    </div>
    {scene&&comparison&&<div className="space-y-2">
      <DataTableRegion label={text("Satellite acquisition comparison","செயற்கைக்கோள் பதிவுகளின் ஒப்பீடு")}>
      <table className="w-full text-left text-sm [&_th]:p-2 [&_td]:p-2 [&_tr]:border-b [&_tr]:border-border">
        <caption className="text-left font-semibold">{activeLayer} · {text("Acquisition comparison","பதிவுகளின் ஒப்பீடு")}</caption>
        <thead><tr><th scope="col">{text("Acquired","படம் பெறப்பட்ட நேரம்")}</th><th scope="col">{text("Provider","தரவு வழங்குநர்")}</th>
          <th scope="col">{text("Grid (m)","கட்டம் (மீ)")}</th><th scope="col">{text("Usable coverage","பயன்படக்கூடிய பரப்பு")}</th>
          {scene.indices[activeLayer]&&<th scope="col">{text("Mean index","சராசரிக் குறியீடு")}</th>}</tr></thead>
        <tbody>{[scene,comparison].map(item=><tr key={item.id}>
          <th scope="row">{acquisitionTime(item)}</th><td>{item.provider}</td><td>{item.resolution_m}</td>
          <td>{percent(activeLayer==="RGB"?item.coverage_detail?.rgb_valid_coverage:item.indices[activeLayer]?.valid_coverage)}</td>
          {scene.indices[activeLayer]&&<td>{item.indices[activeLayer]?.mean?.toFixed(3)??"—"}</td>}
        </tr>)}</tbody>
      </table>
      </DataTableRegion>
      <p className="mt-2 text-sm text-muted-foreground">{text("The two images can contain different clear pixels. Check coverage and crop stage before interpreting a change.",
        "இரு படங்களிலும் மேகமற்ற படப்புள்ளிகள் வேறுபடலாம். மாற்றத்தை விளக்கும் முன் பயன்படக்கூடிய பரப்பையும் பயிர் நிலையையும் சரிபார்க்கவும்.")}</p>
    </div>}
    {failed===key&&key&&<p role="alert">{text("The preview could not load. Refresh the map layers to retry.","படத்தை ஏற்ற முடியவில்லை. மீண்டும் முயல அடுக்குகளைப் புதுப்பிக்கவும்.")}</p>}
    {scene&&<details className="rounded-xl border border-border p-3">
      <summary className="min-h-11 cursor-pointer font-semibold">{text("Interpret the six satellite indices","ஆறு செயற்கைக்கோள் குறியீடுகளின் விளக்கம்")}</summary>
      <FieldInsights scene={scene} viewedAt={viewedAt}/>
    </details>}
    {scene&&<div className="space-y-2 text-sm">
      <p>{scene.provider} · {acquisitionTime(scene)}{age!==null&&<> ({age} {text("days old","நாட்களுக்கு முந்தையது")})</>} · {scene.resolution_m} m {text("processing grid","செயலாக்கக் கட்டம்")} · {scene.width} × {scene.height} {text("display pixels","காட்சிப் படப்புள்ளிகள்")}</p>
      <p>{text("Catalogue footprint overlap","பட்டியல் படப்பரப்பு பொருந்தல்")} {percent(scene.farm_footprint_overlap)} · {text("Scene cloud","முழுப் படத்தின் மேகப் பரப்பு")} {scene.scene_cloud_percent??"—"}%</p>
      {detail&&<p>{text("Field pixels","வயலின் படப்புள்ளிகள்")} {detail.field_pixels} · {text("Clear","மேகமற்றவை")} {percent(detail.clear_pixel_coverage)} · RGB {percent(detail.rgb_valid_coverage)} · {text("Common-band","எல்லாப் பட்டைகளும் செல்லுபடியானவை")} {percent(detail.common_band_coverage)} · NDVI {percent(scene.indices.NDVI?.valid_coverage)} · NDMI {percent(scene.indices.NDMI?.valid_coverage)}</p>}
      {scene.indices[activeLayer]&&<p>{activeLayer} · {scene.indices[activeLayer].valid_pixels} {text("usable source pixels","பயன்படக்கூடிய மூலப் படப்புள்ளிகள்")}</p>}
      <p>{text("Processed","செயலாக்கப்பட்ட நேரம்")} {scene.processed_at}</p>
      {activeLayer==="RGB"?<p>{text("True colour with a fixed reflectance stretch for display. Missing pixels are transparent.","உண்மை வண்ணம். காட்சிக்காக ஒளிப்பிரதிபலிப்பு மாற்றப்பட்டுள்ளது. தரவு இல்லாத படப்புள்ளிகள் வெளிப்படையாகும்.")}</p>
        :activeLayer==="QUALITY"?<p>{text("Grey: rejected by quality mask. Amber: clear but missing bands. Teal: all required bands valid.","சாம்பல்: தரச் சோதனையில் நீக்கப்பட்டது. மஞ்சள்: சில பட்டைகள் இல்லை. பச்சை: தேவையான எல்லாப் பட்டைகளும் உள்ளன.")}</p>
        :<><div className="h-3 max-w-xs border border-border" style={{background:"linear-gradient(to right,#5b3a87,#f7f7eb,#147765)"}} aria-hidden="true"/>
          <p>{text("Display range −1 (purple), 0 (cream), +1 (teal). Out-of-range values are clipped for display. Missing pixels are transparent.","காட்சி வரம்பு −1 (ஊதா), 0 (வெளிர் நிறம்), +1 (பச்சை). வரம்புக்கு வெளியே உள்ள மதிப்புகள் காட்சிக்கு மட்டும் குறுக்கப்படுகின்றன. தரவு இல்லாத படப்புள்ளிகள் வெளிப்படையாகும்.")}</p>
          <p>{text("NDVI describes greenness. NDMI responds to vegetation moisture. NDWI highlights surface water. These indices do not diagnose disease or measure soil moisture directly.","NDVI தாவரப் பசுமையைக் குறிக்கிறது. NDMI தாவர ஈரத்தைக் காட்டுகிறது. NDWI மேற்பரப்பு நீரைச் சுட்டுகிறது. இவை நோய் கண்டறிதலோ மண் ஈரத்தின் நேரடி அளவீடோ அல்ல.")}</p></>}
    </div>}
    </div>
  </Panel>;
}
