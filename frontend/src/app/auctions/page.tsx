"use client";
import {useLanguage} from "@/components/providers/Language";
import {useState,useEffect} from "react";
import type {FormEvent} from "react";
import {io} from "socket.io-client";
import {useApi} from "@/hooks/useApi";
import {backendApi,errorMessage} from "@/services/api";
import type {Farm,Auction,Profile} from "@/services/types";
import {Workspace,Panel,Message,fieldClass,actionClass} from "@/components/ui/Workspace";
export default function Auctions(){
  const {t,text}=useLanguage();
 const auctions=useApi<Auction[]>("/auctions/all"),farms=useApi<Farm[]>("/farms"),profile=useApi<Profile>("/users/me");
 const [error,setError]=useState(""),[busy,setBusy]=useState(false),[connected,setConnected]=useState(false);
 const ids=auctions.data?.filter(a=>a.status==="active").map(a=>a._id).join(",")||"";
 const reload = auctions.reload;
 useEffect(()=>{const hosted=window.location.protocol==="https:";const s=io(process.env.NEXT_PUBLIC_SOCKET_URL||(hosted?window.location.origin:window.location.protocol+"//"+window.location.hostname+":5000"),{withCredentials:true,...(hosted?{transports:["polling"]}:{})});s.on("connect",()=>{setConnected(true);for(const id of ids.split(",").filter(Boolean))s.emit("joinRoom",{type:"auction",id});});s.on("newBid",reload);s.on("disconnect",()=>setConnected(false));s.on("connect_error",()=>setConnected(false));return()=>{s.disconnect();};},[ids,reload]);
 const [status,setStatus]=useState("");
 const rows=auctions.data?.filter(row=>!status||row.status===status);
 async function create(e:FormEvent<HTMLFormElement>){e.preventDefault();setBusy(true);setError("");const f=new FormData(e.currentTarget);try{await backendApi.post("/auctions/create",{farmId:f.get("farmId"),cropName:f.get("cropName"),quantity:Number(f.get("quantity")),startingBid:Number(f.get("startingBid")),startTime:new Date(String(f.get("startTime"))).toISOString(),endTime:new Date(String(f.get("endTime"))).toISOString()});auctions.reload();}catch(err){setError(errorMessage(err));}finally{setBusy(false);}}
 async function bid(e:FormEvent<HTMLFormElement>,id:string){e.preventDefault();setBusy(true);setError("");const f=new FormData(e.currentTarget);try{await backendApi.post("/auctions/"+id+"/bid",{bidAmount:Number(f.get("bid"))});auctions.reload();}catch(err){setError(errorMessage(err));}finally{setBusy(false);}}
 return <Workspace title={t("auctions")} description={t("auctionIntro")}><Message error={error||auctions.error||profile.error} loading={auctions.loading}/><div role="status" className="vision-rail">
  <span aria-hidden="true" className={`size-3 rounded-full ${connected?"bg-emerald-500":"bg-amber-500"}`}/>
  <span>{connected?text("Realtime: connected","நேரடி இணைப்பு உள்ளது"):text("Realtime: unavailable; use Refresh","நேரடி இணைப்பு இல்லை; புதுப்பிக்கவும்")}</span><button className={actionClass+" ml-auto"} onClick={()=>{auctions.reload();}}>{t("refreshAuctions")}</button>
</div>{profile.data?.role==="farmer"&&<Panel treatment="form"><h2 className="vision-display">{t("scheduleAuction")}</h2><form onSubmit={create} className="grid sm:grid-cols-2 gap-4"><label>{t("farm")}<select name="farmId" required className={fieldClass}><option value="">{t("chooseFarm")}</option>{farms.data?.map(f=><option key={f._id} value={f._id}>{f.farmName}</option>)}</select></label><label>{t("crop")}<input name="cropName" required maxLength={200} className={fieldClass}/></label><label>{t("quantity")}<input name="quantity" type="number" min="0.001" step="0.001" required className={fieldClass}/></label><label>{t("lotPrice")}<input name="startingBid" type="number" min="0.01" step="0.01" required className={fieldClass}/></label><label>{t("startTime")}<input name="startTime" type="datetime-local" required className={fieldClass}/></label><label>{t("endTime")}<input name="endTime" type="datetime-local" required className={fieldClass}/></label><button className={actionClass} disabled={busy||!farms.data?.length}>{t("scheduleSimulation")}</button></form></Panel>}<section className="space-y-4"><h2 className="vision-display">{text("Auction lots","ஏலச் சரக்குகள்")}</h2><label className="vision-inline-field max-w-md"><span>{text("Auction status","ஏல நிலை")}</span><select className={fieldClass} value={status} onChange={event=>setStatus(event.target.value)}><option value="">{text("All lots","அனைத்துச் சரக்குகளும்")}</option><option value="active">{text("Open for bids","ஏலம் நடைபெறுகிறது")}</option><option value="upcoming">{text("Upcoming","வரவிருக்கும் ஏலங்கள்")}</option>{[...new Set(auctions.data?.map(item=>item.status))].filter(item=>!["active","upcoming"].includes(item)).map(item=><option key={item} value={item}>{item==="completed"?text("Completed","முடிந்தது"):item==="cancelled"?text("Cancelled","ரத்து செய்யப்பட்டது"):item}</option>)}</select></label><div className="vision-commerce-list"><Message empty={rows?.length===0}/>{rows?.map(a=><Panel key={a._id} treatment="record"><div className="flex flex-wrap items-center justify-between gap-3">
  <h2 className="text-xl font-semibold">{a.cropName} / {a.status}</h2>
  <span className="rounded-lg bg-secondary px-3 py-1 text-xs font-semibold">
    {text("Simulation","மாதிரி")}
  </span>
</div><p className="text-sm text-muted-foreground">{a.quantity} kg / {text("Seller","விற்பனையாளர்")} {a.farmerId?.name}</p><div className="rounded-xl bg-muted/50 p-5">
  <p className="text-sm text-muted-foreground">
    {text("Highest simulated lot bid","அதிகபட்ச மாதிரி ஏலத் தொகை")}
  </p>
  <p className="agri-number mt-2 text-3xl">
    ₹{a.currentHighestBid.toLocaleString("en-IN")}
  </p>
</div><div className="grid gap-3 sm:grid-cols-2">
  <div className="rounded-lg border border-border p-3">
    <p className="text-xs text-muted-foreground">{text("Starts","தொடக்கம்")}</p>
    <p>{new Date(a.startTime).toLocaleString()}</p>
  </div>
  <div className="rounded-lg border border-border p-3">
    <p className="text-xs text-muted-foreground">{text("Ends","முடிவு")}</p>
    <p>{new Date(a.endTime).toLocaleString()}</p>
  </div>
</div>{profile.data?.role==="trader"&&a.status==="active"&&<form onSubmit={e=>void bid(e,a._id)} className="flex flex-wrap gap-3"><label>{t("lotBid")}<input name="bid" type="number" min={a.currentHighestBid+0.01} step="0.01" required className={fieldClass}/></label><button disabled={busy} className={actionClass}>{t("bid")}</button></form>}{profile.data?.id===a.farmerId?._id&&["active","upcoming"].includes(a.status)&&<button className={actionClass} disabled={busy} onClick={async()=>{try{await backendApi.post("/auctions/"+a._id+"/cancel",{});auctions.reload();}catch(err){setError(errorMessage(err));}}}>{t("cancelAuction")}</button>}</Panel>)}</div></section></Workspace>;
}
