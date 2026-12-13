"use client";

import {useLanguage} from "@/components/providers/Language";
import {translateScientific} from "@/services/scientificMessages";
import type {ScienceResult} from "@/services/types";
import StationValidationNote from "@/components/StationValidationNote";
import SeasonalBudget from "@/components/SeasonalBudget";

import {useEffect,useState} from "react";
import {backendApi,errorMessage} from "@/services/api";
import {Panel,Message,actionClass,fieldClass} from "@/components/ui/Workspace";

type Source = {
  status:string;
  source?:string;
  reason?:string;
  limitations?:string;
  retrieved_at?:string;
  cache_age_seconds?:number;
  cache_hit?:boolean;
};

type Finding = {
  category:string;
  title:string;
  explanation:string;
  evidence:Record<string,unknown>;
};

type MarketRow = {
  market:string;
  district:string;
  variety:string;
  grade:string;
  modal_price_per_kg:number;
  min_price_per_kg:number;
  max_price_per_kg:number;
};

type Assessment = {
  status:string;
  reason?:string;
  generated_at?:string;
  farm?:{
    name:string;
    crop:string;
    district:string;
    area_hectares?:number|null;
  };
  crop_development?:{planting_date:string;stage:string|null;variety:string|null;stage_start?:string;stage_end?:string}|null;
  crop_water?:{status:string;reason?:string;covered_days?:number;requested_days?:number;rainfall_minus_crop_et_mm?:number};
  findings?:Finding[];
  sources?:{
    weather:Source & {
      rainfall_mm?:number|null;
      reference_et_mm?:number|null;
      reference_balance_mm?:number|null;
      period_start?:string;
      period_end?:string;
      current?:{temperature_2m?:number;relative_humidity_2m?:number;time?:string}|null;
      forecast?:{time?:string[];temperature_2m_min?:number[];temperature_2m_max?:number[];precipitation_sum?:number[]};
    };
    soil:Source;
    vegetation:Source & {
      stored_observations?:number;
      latest_acquisition?:string;
      evidence?:Record<"ndvi"|"ndmi",{status:string;value?:number;date?:string;age_days?:number;change?:{difference:number;previous_date:string}}>;
    };
    market:Source & {
      report_date?:string;
      age_days?:number;
      incomplete_coverage?:boolean;
      coverage?:{status:string;reports_checked?:number;markets_checked?:number;latest_report_date?:string;truncated?:boolean};
      comparable_groups?:MarketRow[][];
    };
  };
  yield_model?:{
    status:string;
    historical_prediction_year?:number|null;
    historical_reference_available?:boolean;
    reason:string;
  };
  limitations?:string[];
};

const formatNumber = (value:unknown) =>
  typeof value==="number" && Number.isFinite(value)
    ? value.toLocaleString("en-IN",{
        maximumFractionDigits:2
      })
    : "Not available";

export default function FarmAssessment({
  farmId,rainfall
}:{farmId:string;rainfall?:ScienceResult}) {
  const {language,t,text}=useLanguage();
  const tr=(value?:string|null)=>translateScientific(language,value??"");
  const [data,setData]=useState<Assessment>();
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [version,setVersion]=useState(0);

  useEffect(()=>{
    const controller=new AbortController();

    async function load() {
      setLoading(true);
      setError("");

      try {
        const response=await backendApi.get(
          `/intelligence/${farmId}/assessment`,
          {signal:controller.signal}
        );

        if(!controller.signal.aborted)
          setData(response.data.data);
      } catch(err) {
        if(!controller.signal.aborted)
          setError(errorMessage(err));
      } finally {
        if(!controller.signal.aborted)
          setLoading(false);
      }
    }

    void load();
    return ()=>controller.abort();
  },[farmId,version]);

  const weather=data?.sources?.weather;
  const market=data?.sources?.market;
  const cropWater=data?.crop_water;
  const [showBudget,setShowBudget]=useState(false);
  const cropProfile=data?.crop_development;
  const plantingVariety=cropProfile?.variety?.trim().toLocaleLowerCase("en-IN");
  const marketReferences=market?.status==="available"&&market.report_date&&market.source
    ?(market.comparable_groups||[]).flat().filter(row=>row.variety?.trim()&&row.grade?.trim()&&
      (!plantingVariety||row.variety.trim().toLocaleLowerCase("en-IN")===plantingVariety)&&
      Number.isFinite(row.modal_price_per_kg)&&row.modal_price_per_kg>0).slice(0,20)
      .map(row=>({market:row.market,variety:row.variety,grade:row.grade,
        price:row.modal_price_per_kg,date:market.report_date!,source:market.source!}))
    :[];
  const rainfallWindows=Array.isArray(rainfall?.windows)?rainfall.windows as
    {months:number;status:string;median_difference_mm?:number}[]:[];
  const recentRainfall=rainfallWindows.find(window=>window.status==="available"&&window.months===3);
  const earlierRainfallBelowMedian=typeof recentRainfall?.median_difference_mm==="number"&&
    recentRainfall.median_difference_mm<0&&typeof rainfall?.end_date==="string"&&
    typeof weather?.period_start==="string"&&rainfall.end_date<weather.period_start;
  const cropBalance=cropWater?.rainfall_minus_crop_et_mm;

  return <Panel>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-2xl font-bold tracking-tight">
        {t("sciAssessment")}
      </h2>
      <button className={actionClass}
        disabled={loading}
        onClick={()=>setVersion(v=>v+1)}>
        {loading?t("sciAnalyzing"):t("sciRefreshAssessment")}
      </button>
    </div>

    <Message loading={loading} error={error||undefined}/>

    {data&&<>
      {data.reason&&<p role="status">{tr(data.reason)}</p>}

      {data.farm&&<p>
        {data.farm.name} | {data.farm.crop} |
        {" "}{data.farm.district}
        {typeof data.farm.area_hectares==="number"&&<> · {formatNumber(data.farm.area_hectares)} ha</>}
      </p>}

      {data.generated_at&&<p className="text-sm text-muted-foreground">
        {text("Assessment generated","மதிப்பீடு உருவாக்கப்பட்ட நேரம்")}
        {" "}{new Date(data.generated_at).toLocaleString(language==="ta"?"ta-IN":"en-IN",{timeZone:"Asia/Kolkata"})} IST
      </p>}

      {loading&&<p className="text-sm">
        {text("Showing the previous assessment while refreshing.","புதுப்பிக்கும்போது முந்தைய மதிப்பீடு காட்டப்படுகிறது.")}
      </p>}

      {data.sources&&<section className="grid gap-3 sm:grid-cols-2">
        <div className="agri-insight space-y-3">
          <h3 className="font-semibold">{text("Current conditions","தற்போதைய நிலை")}</h3>
          {weather?.current&&typeof weather.current.temperature_2m==="number"
            ? <p>{formatNumber(weather.current.temperature_2m)} °C
                {typeof weather.current.relative_humidity_2m==="number"&&
                  <> · {formatNumber(weather.current.relative_humidity_2m)}% {text("humidity","ஈரப்பதம்")}</>}
              </p>
            : <p>{text("Current modeled weather is unavailable.","தற்போதைய மாதிரி வானிலை கிடைக்கவில்லை.")}</p>}
          {weather?.current?.time&&<p className="text-sm">{weather.current.time.replace("T"," ")} IST · {weather.source}</p>}
        </div>
        <div className="agri-insight space-y-3">
          <h3 className="font-semibold">{text("Crop development","பயிர் வளர்ச்சி")}</h3>
          {data.crop_development
            ? <><p>{data.crop_development.planting_date} · {tr(data.crop_development.stage)||text("Stage unavailable","வளர்ச்சிப் பருவம் கிடைக்கவில்லை")}</p>
               {data.crop_development.stage_start&&data.crop_development.stage_end&&<p className="text-sm">
                 {text("Estimated stage dates","மதிப்பிடப்பட்ட வளர்ச்சிப் பருவத் தேதிகள்")} {data.crop_development.stage_start} – {data.crop_development.stage_end}
               </p>}</>
            : <p>{text("Add a planting profile in Crop planning.","பயிர்த் திட்டமிடலில் நடவுத் தகவலைச் சேர்க்கவும்.")}</p>}
          {data.crop_water?.reason&&<p className="text-sm">{tr(data.crop_water.reason)}</p>}
        </div>
      </section>}

      {!!data.findings?.length&&<section className="space-y-4">
        <h3 className="font-semibold">{t("sciFieldChecks")}</h3>

        {data.findings.map((finding,index)=>
          <article key={index}
            className="agri-insight space-y-3">
            <p className="agri-eyebrow">
              {tr(finding.category)}
            </p>
            <h4 className="font-semibold">{tr(finding.title)}</h4>
            <p>{tr(finding.explanation)}</p>

            <details>
              <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium before:content-['▸']">
                {t("sciEvidence")}
              </summary>
              <dl className="mt-2 space-y-2 text-sm">
                {Object.entries(finding.evidence).flatMap(([key,value])=>
                  value && typeof value==="object" && !Array.isArray(value)
                    ? Object.entries(value).map(([name,entry])=>[`${key}_${name}`,entry] as const)
                    : [[key,value] as const]
                ).map(([key,value])=>
                  <div key={key}>
                    <dt className="font-medium">
                      {tr(key.replaceAll("_"," "))}
                    </dt>
                    <dd className="break-words">
                      {value==null?t("sciNotReported"):
                        typeof value==="number" ? formatNumber(value):tr(String(value))}
                    </dd>
                  </div>
                )}
              </dl>
            </details>
          </article>
        )}
      </section>}

      {weather?.status==="available"&&
        <section className="space-y-3">
          <h3 className="font-semibold">{t("sciWaterOutlook")}</h3>
          <p className="text-sm">
            {weather.period_start} to {weather.period_end}
          </p>

          <div className="grid gap-3 sm:grid-cols-3">
            {[
              [t("sciForecastRain"),weather.rainfall_mm],
              [t("sciReferenceLoss"),weather.reference_et_mm],
              [t("sciReferenceBalance"),weather.reference_balance_mm]
            ].map(([label,value])=>
              <div key={String(label)}
                className="agri-metric">
                <p className="text-sm">{label}</p>
                <p className="text-2xl font-bold tracking-tight">
                  {formatNumber(value)}
                  {typeof value==="number"?" mm":""}
                </p>
              </div>
            )}
          </div>

          <p className="text-sm text-muted-foreground">{text(
            "Check field moisture and irrigation records before making water decisions.",
            "நீர் மேலாண்மை முடிவுகளுக்கு முன் வயல் ஈரப்பதத்தையும் பாசனப் பதிவுகளையும் சரிபார்க்கவும்.")}</p>
          {data.crop_water?.status==="available"&&<p>{text("Rain minus estimated crop water use","மழையிலிருந்து மதிப்பிடப்பட்ட பயிர் நீர்த் தேவையைக் கழித்த அளவு")} {formatNumber(data.crop_water.rainfall_minus_crop_et_mm)} mm ({data.crop_water.covered_days}/{data.crop_water.requested_days} {text("days","நாட்கள்")})</p>}
          {earlierRainfallBelowMedian&&cropWater?.status==="available"&&typeof cropBalance==="number"&&cropBalance<0&&
            <p className="text-sm">{text(
              "The historical comparison and crop outlook both point to checking field moisture. Rainfall was below its seasonal median in the earlier three-month period. Forecast rain also falls below estimated crop water use for the covered days. Check root-zone moisture and irrigation records.",
              "வரலாற்று ஒப்பீடும் பயிர் முன்னறிவிப்பும் வயல் ஈரத்தைச் சரிபார்க்க வேண்டியதைக் காட்டுகின்றன. முந்தைய மூன்று மாத மழை பருவ நடுமதிப்பிற்குக் குறைவாக இருந்தது. தரவு உள்ள நாட்களில் எதிர்பார்க்கப்படும் மழை, மதிப்பிடப்பட்ட பயிர் நீர்த் தேவையைவிடக் குறைவு. வேர் மண்டல ஈரத்தையும் பாசனப் பதிவுகளையும் சரிபார்க்கவும்.")}</p>}
          {!!weather.forecast?.time?.length&&<details>
            <summary className="cursor-pointer">{text("Daily weather forecast","தினசரி வானிலை முன்னறிவிப்பு")}</summary>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead><tr><th scope="col">{text("Date","தேதி")} (IST)</th><th scope="col">Min °C</th><th scope="col">Max °C</th><th scope="col">{text("Rain","மழை")} mm</th></tr></thead>
                <tbody>{weather.forecast.time.map((date,i)=><tr key={date} className="border-t border-border">
                  <th scope="row">{date}</th><td>{formatNumber(weather.forecast?.temperature_2m_min?.[i])}</td>
                  <td>{formatNumber(weather.forecast?.temperature_2m_max?.[i])}</td>
                  <td>{formatNumber(weather.forecast?.precipitation_sum?.[i])}</td>
                </tr>)}</tbody>
              </table>
            </div>
          </details>}
        </section>}

      {data.sources?.vegetation.evidence&&<section className="space-y-2">
        <h3 className="font-semibold">{text("Satellite changes","செயற்கைக்கோள் பதிவுகளில் மாற்றங்கள்")}</h3>
        {Object.entries(data.sources.vegetation.evidence).map(([index,item])=>
          <p key={index}>{index.toUpperCase()} · {tr(item.status)} {item.date&&<>· {item.date} UTC · {item.age_days} {text("days old","நாட்கள் பழையது")}</>}
            {item.status==="available"&&<> · {formatNumber(item.value)}
              {item.change&&<> · {text("Change since","மாற்றம் தொடங்கிய தேதி")} {item.change.previous_date}: {formatNumber(item.change.difference)}</>}
            </>}
          </p>)}
      </section>}

      {market?.coverage?.status==="checked"&&<p className="text-sm">
        {text("District price records checked","சரிபார்க்கப்பட்ட மாவட்ட விலைப் பதிவுகள்")}: {market.coverage.reports_checked} ·
        {" "}{text("Markets","சந்தைகள்")}: {market.coverage.markets_checked}
        {market.coverage.latest_report_date&&<> · {text("Latest report","சமீபத்திய அறிக்கை")} {market.coverage.latest_report_date}</>}
        {market.coverage.truncated&&<> · {text("Provider result limit reached","தரவு மூலத்தின் முடிவு வரம்பை எட்டியது")}</>}
      </p>}
      {!!market?.comparable_groups?.length&&
        <section className="space-y-3">
          <h3 className="font-semibold">{t("marketComparable")}</h3>
          <p>Report date: {market.report_date}</p>

          {market.status==="stale"&&
            <p role="alert">{tr("These reports are more than seven days old.")}</p>}

          {market.incomplete_coverage&&
            <p className="text-sm">
              Results cover only part of the available market records.
            </p>}

          {market.comparable_groups.map((group,index)=>
            <div key={index} className="overflow-x-auto">
              <h4 className="font-medium py-2">
                {group[0]?.variety} | {group[0]?.grade}
              </h4>
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-border">
                    <th className="p-2">{t("marketName")}</th>
                    <th className="p-2">{t("marketMinKg")}</th>
                    <th className="p-2">{t("marketModalKg")}</th>
                    <th className="p-2">{t("marketMaxKg")}</th>
                  </tr>
                </thead>
                <tbody>
                  {group.map((row,i)=>
                    <tr key={i} className="border-b border-border">
                      <td className="p-2">
                        {row.market}
                        <p className="text-xs">{row.district}</p>
                      </td>
                      <td className="p-2">
                        {formatNumber(row.min_price_per_kg)}
                      </td>
                      <td className="p-2">
                        {formatNumber(row.modal_price_per_kg)}
                      </td>
                      <td className="p-2">
                        {formatNumber(row.max_price_per_kg)}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              {market.status==="available"&&market.report_date&&group.length>=2&&
                group[0].grade?.trim()&&group[0].variety?.trim()&&
                <MarketTransportComparison key={market.report_date+":"+group[0].variety+":"+group[0].grade}
                  rows={group} reportDate={market.report_date} crop={data?.farm?.crop}/>}
            </div>
          )}
          <p className="text-sm">
            {t("marketPriceNotice")}
          </p>
        </section>}

      {data.sources?.weather.source&&rainfall?.model!=="ERA5"&&<StationValidationNote/>}
      {data.farm&&<details onToggle={event=>setShowBudget(event.currentTarget.open)}>
        <summary className="min-h-11 cursor-pointer font-semibold">
          {text("Plan this farm’s profitability","இந்த வயலின் இலாபத்தைத் திட்டமிடுங்கள்")}
        </summary>
        {showBudget&&<SeasonalBudget key={farmId+":"+market?.report_date+":"+cropProfile?.planting_date} farm={{
          id:farmId,name:data.farm.name,crop:data.farm.crop,area:data.farm.area_hectares,
          variety:cropProfile?.variety,plantingDate:cropProfile?.planting_date,references:marketReferences
        }}/>}
      </details>}
      {data.sources?.soil&&<p className="text-sm">
        <a href="https://www.tnagrisnet.tn.gov.in/mannvalam/soils/en" rel="noreferrer" className="underline">
          {text("Find your Tamil Nadu lab soil report","தமிழ்நாடு மண் ஆய்வக அறிக்கையைத் தேடுங்கள்")}
        </a>
        {" · "}{text("Use your own survey and owner details on the government portal.","அரசுத் தளத்தில் உங்கள் சர்வே மற்றும் உரிமையாளர் விவரங்களைப் பயன்படுத்தவும்.")}
      </p>}
      {data.sources&&<details className="agri-metric">
        <summary className="min-h-11 cursor-pointer font-semibold">{t("sciSources")}</summary>
        <div className="mt-2 space-y-3">

        {Object.entries(data.sources).map(([name,source])=>
          <div key={name}
            className="border-b border-border pb-3">
            <p className="capitalize font-medium">
              {tr(name)}: {tr(source.status)}
            </p>
            {source.source&&<p className="text-sm">{tr(source.source)}</p>}
            {source.retrieved_at&&<p className="text-sm">
              {text("Provider retrieval","மூலத்திலிருந்து பெறப்பட்ட நேரம்")} {new Date(source.retrieved_at).toLocaleString(language==="ta"?"ta-IN":"en-IN",{timeZone:"Asia/Kolkata"})} IST
              {source.cache_hit&&typeof source.cache_age_seconds==="number"&&<> · {text("Cached at load","ஏற்றும்போது சேமித்த தரவு")} {Math.floor(source.cache_age_seconds/60)} min</>}
            </p>}
            {source.reason&&<p className="text-sm">{tr(source.reason)}</p>}
            {source.limitations&&
              <p className="text-sm">{tr(source.limitations)}</p>}
          </div>
        )}
        </div>
      </details>}

      {data.yield_model&&<section className="space-y-2">
        <h3 className="font-semibold">{t("sciCurrentYield")}</h3>
        <p>{tr(data.yield_model.reason)}</p>
        {data.yield_model.historical_reference_available&&data.yield_model.historical_prediction_year&&
          <p className="text-sm">
            {t("sciHistoricalYear")}:
            {" "}{data.yield_model.historical_prediction_year}
          </p>}
      </section>}

      {!!data.limitations?.length&&<details>
        <summary className="cursor-pointer">{t("sciAssessmentLimits")}</summary>
        {data.limitations.map(item=>
          <p key={item} className="text-sm mt-2">{tr(item)}</p>
        )}
      </details>}
    </>}
  </Panel>;
}

function MarketTransportComparison({rows,reportDate,crop}:{
  rows:MarketRow[];reportDate:string;crop?:string;
}) {
  const {text}=useLanguage();
  const [quantity,setQuantity]=useState("");
  const [costs,setCosts]=useState<Record<string,string>>({});
  const amount=Number(quantity);
  const money=new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2});
  return <details className="mt-3 space-y-3">
    <summary className="cursor-pointer font-semibold">{text("Compare proceeds after transport","போக்குவரத்துச் செலவுக்குப் பிந்தைய வருவாயை ஒப்பிடு")}</summary>
    <p className="text-sm">{[crop,rows[0].variety,rows[0].grade,reportDate].filter(Boolean).join(" · ")}</p>
    <p className="text-sm">{text("Use the same sale quantity and your own trip cost for each market. Estimates use the dated modal price and exclude other costs.",
      "ஒவ்வொரு சந்தைக்கும் ஒரே விற்பனை அளவையும் உங்கள் பயணச் செலவையும் உள்ளிடுங்கள். அறிக்கைத் தேதியின் பொதுவான விலை பயன்படுத்தப்படுகிறது. பிற செலவுகள் சேர்க்கப்படவில்லை.")}</p>
    <label className="block">{text("Available sale quantity (kg)","விற்பனைக்குக் கிடைக்கும் அளவு (கிலோ)")}
      <input className={fieldClass} type="number" min={0} max={1e9} step={0.01} value={quantity}
        onChange={event=>setQuantity(event.target.value)}/>
    </label>
    <ul className="space-y-3">{rows.map((row,index)=>{
      const key=JSON.stringify([row.district,row.market,index]);
      const cost=costs[key]??"";
      const value=Number(cost);
      return <li key={key}>
        <label className="block">{row.market} · {text("Trip cost (INR)","பயணச் செலவு (ரூபாய்)")}
          <input className={fieldClass} type="number" min={0} max={1e9} step={0.01} value={cost}
            onChange={event=>{const next=event.target.value;setCosts(previous=>({...previous,[key]:next}));}}/>
        </label>
        {amount>0&&amount<=1e9&&cost!==""&&value>=0&&value<=1e9&&
          <p role="status">{text("Illustrative proceeds after transport","போக்குவரத்துக்குப் பிந்தைய எடுத்துக்காட்டு வருவாய்")} · {money.format(amount*row.modal_price_per_kg-value)}</p>}
      </li>;
    })}</ul>
  </details>;
}
