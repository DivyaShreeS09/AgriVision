"use client";
import {useState} from "react";
import type {FormEvent} from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {LandPlot,Sprout,MapPin,ArrowUpRight} from "lucide-react";
import {useLanguage} from "@/components/providers/Language";
import {useApi} from "@/hooks/useApi";
import {backendApi,errorMessage} from "@/services/api";
import type {Farm,Profile} from "@/services/types";
import {Workspace,Message,fieldClass,actionClass} from "@/components/ui/Workspace";
const FarmMap=dynamic(()=>import("@/components/maps/FarmMap"),{ssr:false});
export default function Farms(){
 const {text,t}=useLanguage();
 const farms=useApi<Farm[]>("/farms"),profile=useApi<Profile>("/users/me");
 const [boundary,setBoundary]=useState<[number,number][]>([]),[error,setError]=useState(""),[saving,setSaving]=useState(false),[message,setMessage]=useState("");
 const [selectedId,setSelectedId]=useState("");
 const [editing,setEditing]=useState(false);
 const selected=farms.data?.find(farm=>farm._id===selectedId);
 async function saveDetails(event:FormEvent<HTMLFormElement>,farm:Farm){
  event.preventDefault();
  const fields=new FormData(event.currentTarget);
  setSaving(true);setError("");setMessage("");
  try{
   await backendApi.patch("/farms/"+farm._id,{farmName:fields.get("farmName"),soilType:fields.get("soilType")});
   setMessage(text("Field details saved.","வயல் விவரங்கள் சேமிக்கப்பட்டன."));
   setEditing(false);farms.reload();
  }catch(error){setError(errorMessage(error));}
  finally{setSaving(false);}
 }
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();setError("");setMessage("");setSaving(true);
  const form=e.currentTarget,fd=new FormData(form);
  try{
   const manual=String(fd.get("coordinates")||"").trim();
   const points=manual?manual.split(/\r?\n/).map(row=>row.split(",").map(part=>part.trim())):[];
   if(points.some(row=>row.length!==2||row.some(part=>part===""||!Number.isFinite(Number(part)))))throw new Error("Use one longitude, latitude pair per line.");
   if(manual?points.length<3:boundary.length<3)throw new Error("Provide at least three boundary vertices.");
   // Draw callback is latitude/longitude; API GeoJSON is longitude/latitude.
   const ring=manual?points.map(row=>row.map(Number)):boundary.map(([lat,lng])=>[lng,lat]);
   await backendApi.post("/farms/add",{farmName:fd.get("farmName"),cropType:fd.get("cropType"),soilType:fd.get("soilType"),...(String(fd.get("district")||"").trim()?{district:fd.get("district")}:{}),location:{lng:ring[0][0],lat:ring[0][1]},boundaries:ring});
   farms.reload();setMessage(text("Farm registered. Area was calculated from the boundary in hectares.","வயல் பதிவு செய்யப்பட்டது. எல்லையிலிருந்து ஹெக்டேரில் பரப்பளவு கணக்கிடப்பட்டது."));form.reset();setBoundary([]);
  }catch(err){setError(err instanceof Error && !("response" in err)?err.message:errorMessage(err));}
  finally{setSaving(false);}
 }
 return <Workspace title={text("My Farms","என் வயல்கள்")} description={text("Draw a field boundary to estimate its area and open location-based monitoring.","வயலின் எல்லையை வரைந்து பரப்பளவை மதிப்பிடவும், வயல் கண்காணிப்பைத் திறக்கவும்.")}
 actions={<><a href="#add-field" className={actionClass}>{text("Add a field","வயலைச் சேர்க்கவும்")}</a><a href="#saved-fields" className="min-h-12 content-center underline">{t("registeredFields")}</a></>}>
  <Message loading={farms.loading} error={farms.error||profile.error||error}/>{message&&<p role="status">{message}</p>}
<div className="vision-map-shell">
<div className="min-w-0 space-y-3">
  <h2 className="text-xl font-semibold">
    {text("Field map","வயல் வரைபடம்")}
  </h2>
  {!!farms.data?.length&&<div className="vision-inline-field">
    <label htmlFor="focus-farm-map">{text("Focus map on a field","வரைபடத்தில் வயலைத் தேர்ந்தெடுக்கவும்")}</label>
    <select id="focus-farm-map" className={fieldClass} value={selectedId} onChange={event=>{setSelectedId(event.target.value);setEditing(false);}}>
      <option value="">{text("All registered fields","பதிவுசெய்த அனைத்து வயல்களும்")}</option>
      {farms.data.map(farm=><option key={farm._id} value={farm._id}>{farm.farmName}</option>)}
    </select>
  </div>}
  <FarmMap
    farms={selected?[selected]:farms.data||[]}
    fit={selected?0:undefined}
    readOnly={profile.data?.role!=="farmer"}
    height="clamp(320px,48vw,580px)"
    onPolygonCreated={coords=>setBoundary(coords)}
  />
  {selected&&<section className="vision-record-detail" aria-label={text("Selected field","தேர்ந்தெடுத்த வயல்")}>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h3 className="vision-display break-words">{selected.farmName}</h3>
      {profile.data?.role==="farmer"&&<button className="vision-text-action" type="button" aria-expanded={editing} onClick={()=>setEditing(!editing)}>{text("Edit field details","வயல் விவரங்களைத் திருத்தவும்")}</button>}
    </div>
    {editing&&<form onSubmit={event=>void saveDetails(event,selected)} className="grid gap-3 sm:grid-cols-2">
      <label>{t("farmName")}<input name="farmName" defaultValue={selected.farmName} className={fieldClass} required maxLength={120}/></label>
      <label>{t("soilOptional")}<input name="soilType" defaultValue={selected.soilType??""} className={fieldClass} maxLength={80}/></label>
      <button className={actionClass} disabled={saving}>{text("Save field details","வயல் விவரங்களைச் சேமிக்கவும்")}</button>
    </form>}
    <Link href={"/monitoring?farm="+encodeURIComponent(selected._id)} className="vision-text-action">{text("Open monitoring","கண்காணிப்பைத் திறக்கவும்")} <ArrowUpRight size={16} aria-hidden="true"/></Link>
  </section>}
</div>
<section id="add-field" className="vision-map-aside space-y-4">
  <h2 className="flex items-center gap-2 text-xl font-semibold"><LandPlot size={20} aria-hidden="true"/>{text("Register a farm","வயலைப் பதிவு செய்யவும்")}</h2>
  <p className="text-sm text-muted-foreground">{text("Draw the boundary on the map or enter coordinates. Enter the district to enable automatic satellite collection.","வரைபடத்தில் எல்லையை வரையவும் அல்லது ஆயத்தொலைவுகளை உள்ளிடவும். தானியங்கி செயற்கைக்கோள் சேகரிப்பிற்கு மாவட்டத்தை உள்ளிடவும்.")}</p>
  {profile.data?.role==="farmer"?<form onSubmit={submit} className="space-y-4">
    <label className="block">{t("farmName")}<input name="farmName" required maxLength={120} className={fieldClass}/></label>
    <label className="block">{t("crop")}<input name="cropType" required maxLength={80} className={fieldClass}/></label>
    <label className="block">{t("districtOptional")}<input name="district" maxLength={80} className={fieldClass}/></label>
    <label className="block">{t("soilOptional")}<input name="soilType" maxLength={80} className={fieldClass}/></label>
    <p aria-live="polite">{text(`${boundary.length} map vertices selected`,`வரைபடத்தில் ${boundary.length} முனைகள் தேர்ந்தெடுக்கப்பட்டுள்ளன`)}</p>
    <label className="block">{t("coordinates")}<textarea className={fieldClass} name="coordinates" rows={4} maxLength={20000} placeholder={text("Longitude, latitude, one pair per line","தீர்க்கரேகை, அட்சரேகை: வரிக்கு ஒரு இணை")}/></label>
    <button disabled={saving} className={actionClass}>{t(saving?"saving":"registerFarm")}</button>
  </form>:!profile.loading&&<p>{text("Farm registration is available to farmer accounts.","விவசாயிக் கணக்குகள் வயல்களைப் பதிவு செய்யலாம்.")}</p>}
</section>
</div>
<p className="text-sm"><Link href="/#goal-15" className="text-primary underline">{text("How soil and vegetation records support land management","மண் மற்றும் தாவரப் பதிவுகள் நில நிர்வாகத்திற்கு எவ்வாறு உதவுகின்றன")}</Link></p>

<section id="saved-fields" className="space-y-4">
  <h2 className="text-2xl font-semibold">{t("registeredFields")}</h2>
  <div className="vision-result-list"><Message empty={farms.data?.length===0}/>{farms.data?.map(f=><article key={f._id} className="vision-result-row">
  <div className="flex items-center gap-3">
    <div className="rounded-xl bg-secondary p-3 text-primary">
      <Sprout size={24} aria-hidden="true"/>
    </div>
    <h3 className="text-lg font-semibold break-words">{f.farmName}</h3>
  </div><div><p className="text-muted-foreground">{f.cropType}{f.district&&" · "+f.district}</p><p className="text-sm">{text("Soil type","மண் வகை")} {f.soilType||text("Not entered","பதிவு செய்யப்படவில்லை")} · {text("User entered","பயனர் பதிவு")}</p></div><div>
  <p className="flex items-center gap-2 text-xs text-muted-foreground">
    <MapPin size={14} aria-hidden="true"/>
    {text("Estimated boundary area","மதிப்பிடப்பட்ட எல்லைப் பரப்பளவு")}
  </p>
  <p className="agri-number mt-2 text-xl">
    {f.areaUnit==="hectares"&&Number.isFinite(f.area)
      ?f.area.toFixed(3)+" ha"
      :text("Unit unverified","அலகு சரிபார்க்கப்படவில்லை")}
  </p>
</div><Link className="vision-text-action" href={"/monitoring?farm="+encodeURIComponent(f._id)}>{text("Monitor this field","இந்த வயலைக் கண்காணிக்கவும்")} <ArrowUpRight size={15} className="inline" aria-hidden="true"/></Link></article>)}</div></section>
 </Workspace>;
}
