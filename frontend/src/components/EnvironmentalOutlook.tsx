"use client";
import {useLanguage} from "@/components/providers/Language";
import {translateScientific} from "@/services/scientificMessages";

import {useEffect,useState} from "react";
import {backendApi,errorMessage} from "@/services/api";
import {Panel,Message,actionClass} from "@/components/ui/Workspace";

type Metric={
  status:string;
  reason?:string;
  date?:string;
  age_days?:number;
  value?:number;
  coverage?:number;
};

type Outlook={
  status:string;
  reason?:string;
  generated_at?:string;
  temperature?:{
    status:string;
    maximum_c?:number;
    minimum_c?:number;
  };
  water?:{
    status:string;
    rainfall_mm?:number;
    estimated_crop_et_mm?:number;
    balance_mm?:number;
    covered_days?:number;
  };
  growth?:{
    status:string;
    estimated_stage?:string;
  };
  satellite?:{
    sensor:string;
    ndvi:Metric;
    ndmi:Metric;
  };
  findings?:{
    category:string;
    title:string;
    explanation:string;
  }[];
  limitations?:string[];
};



export default function EnvironmentalOutlook(
  {farmId}:{farmId:string}
){
  const {language,text}=useLanguage();
  const tr=(value?:string|null)=>translateScientific(language,value??"");

  const number=(value?:number,digits=1,unit="")=>
    typeof value==="number" && Number.isFinite(value)
      ? value.toFixed(digits)+(unit?" "+unit:"")
      : tr("Not available");
  const [data,setData]=useState<Outlook>();
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [revision,setRevision]=useState(0);

  useEffect(()=>{
    const controller=new AbortController();

    backendApi.get(
      `/intelligence/${farmId}/environmental-outlook`,
      {signal:controller.signal}
    ).then(response=>{
      if(!controller.signal.aborted){
        setData(response.data.data);
        setLoading(false);
      }
    }).catch(err=>{
      if(!controller.signal.aborted){
        setError(errorMessage(err));
        setLoading(false);
      }
    });

    return ()=>controller.abort();
  },[farmId,revision]);

  return <Panel>
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <p className="text-sm text-muted-foreground">
          {text("Integrated farm intelligence","ஒருங்கிணைந்த வேளாண் நுண்ணறிவு")}
        </p>
        <h2 className="text-2xl font-bold">
          {text("Your field outlook","உங்கள் வயலின் எதிர்பார்க்கப்படும் நிலவரம்")}
        </h2>
      </div>

      <button className={actionClass}
        disabled={loading}
        onClick={()=>{
          setLoading(true);
          setError("");
          setData(undefined);
          setRevision(value=>value+1);
        }}>
        {text("Refresh outlook","நிலவரத்தைப் புதுப்பிக்கவும்")}
      </button>
    </div>

    <Message loading={loading} error={error?tr(error):undefined}/>

    {data&&<>
      <p className="text-sm text-muted-foreground">
        {text("Evidence availability","ஆதாரத் தரவு நிலை")}: {tr(data.status)}
      </p>

      {data.reason&&<p>{tr(data.reason)}</p>}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-border p-4">
          <p>{text("Forecast maximum","எதிர்பார்க்கப்படும் அதிகபட்ச வெப்பநிலை")}</p>
          <p className="text-2xl font-bold">
            {number(data.temperature?.maximum_c,1,"°C")}
          </p>
        </div>

        <div className="rounded-xl border border-border p-4">
          <p>{text("Estimated crop water loss","மதிப்பிடப்பட்ட பயிர் நீர் இழப்பு")}</p>
          <p className="text-2xl font-bold">
            {number(data.water?.estimated_crop_et_mm,1,"mm")}
          </p>
          <p className="text-xs">
            {text("Covered days","கணக்கிடப்பட்ட நாட்கள்")}: {data.water?.covered_days??tr("Unavailable")}
          </p>
        </div>

        <div className="rounded-xl border border-border p-4">
          <p>{text("Rainfall minus crop water loss","மழை அளவு கழித்த பயிர் நீர் இழப்பு")}</p>
          <p className="text-2xl font-bold">
            {number(data.water?.balance_mm,1,"mm")}
          </p>
        </div>

        <div className="rounded-xl border border-border p-4">
          <p>{text("Estimated growth stage","மதிப்பிடப்பட்ட வளர்ச்சி நிலை")}</p>
          <p className="text-xl font-bold">
            {tr(data.growth?.estimated_stage||"Not available")}
          </p>
        </div>
      </div>

      {data.satellite&&<section className="space-y-3">
        <h3 className="font-semibold">
          {text("Satellite evidence","செயற்கைக்கோள் ஆதாரங்கள்")} — {data.satellite.sensor}
        </h3>

        <div className="grid gap-3 sm:grid-cols-2">
          {[
            [text("Vegetation indicator (NDVI)","தாவர வளர்ச்சிக் குறியீடு (NDVI)"),data.satellite.ndvi],
            [text("Moisture indicator (NDMI)","ஈரப்பதக் குறியீடு (NDMI)"),data.satellite.ndmi]
          ].map(([label,metric])=>{
            const item=metric as Metric;

            return <article key={String(label)}
              className="rounded-xl border border-border p-4">
              <p>{String(label)}</p>
              <p className="text-2xl font-bold">
                {number(item.value,3)}
              </p>
              <p>{text("Status","நிலை")}: {tr(item.status)}</p>
              {item.date&&<p>{text("Observed","பதிவு செய்யப்பட்ட தேதி")}: {item.date}</p>}
              {typeof item.coverage==="number"&&
                <p>{text("Valid coverage","செல்லுபடியாகும் பரப்பளவு")}: {number(item.coverage*100,1,"%")}</p>}
              {item.reason&&<p>{tr(item.reason)}</p>}
            </article>;
          })}
        </div>
      </section>}

      <section className="space-y-3">
        <h3 className="text-lg font-semibold">
          {text("What to check in your field","வயலில் சரிபார்க்க வேண்டியவை")}
        </h3>

        {data.findings?.length
          ? data.findings.map((finding,index)=>
            <article key={finding.category+index}
              className="rounded-xl border border-border p-4">
              <h4 className="font-semibold">
                {tr(finding.title)}
              </h4>
              <p className="mt-2 text-sm">
                {tr(finding.explanation)}
              </p>
            </article>)
          : <p>{text("Insufficient evidence for current findings.","தற்போதைய மதிப்பீட்டிற்குப் போதுமான ஆதாரங்கள் இல்லை.")}</p>}
      </section>

      <details className="text-sm">
        <summary className="cursor-pointer font-semibold">
          {text("Data reliability and limitations","தரவின் நம்பகத்தன்மை மற்றும் வரம்புகள்")}
        </summary>
        <ul className="mt-3 list-disc space-y-2 pl-5">
          {data.limitations?.map((item,index)=>
            <li key={index}>{tr(item)}</li>
          )}
        </ul>
      </details>
    </>}
  </Panel>;
}
