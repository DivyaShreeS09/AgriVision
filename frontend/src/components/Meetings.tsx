"use client";
import { useState, type FormEvent } from "react";
import { backendApi, errorMessage } from "@/services/api";
import { useApi } from "@/hooks/useApi";
import {useLanguage} from "@/components/providers/Language";
import type { Profile } from "@/services/types";
import { Panel, Message, fieldClass, actionClass } from "@/components/ui/Workspace";

type Member = {_id:string;name:string};
type EventRow = {_id:string;title:string;startTime:string;organizer:string;participants:Member[]};
type Task = {_id:string;title:string;status:string;assignedTo?:Member};
type Detail = {meeting?:EventRow;room?:{_id:string;title:string;createdBy:string;participants:Member[]};tasks:Task[]};

export function ParticipantTasks({details,kind,onChange}:{details:Detail;kind:"meetings"|"action-rooms";onChange:()=>void}){
  const {text}=useLanguage();
  const profile=useApi<Profile>("/users/me");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const record=details.meeting||details.room;
  const owner=details.meeting?.organizer||details.room?.createdBy;
  const isOwner=profile.data?.id===owner;
  if (!record) return null;
  async function update(operation:()=>Promise<unknown>) {
    setBusy(true);setError("");
    try {await operation();onChange();}
    catch(err){setError(errorMessage(err));}
    finally{setBusy(false);}
  }
  function assign(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form=event.currentTarget, fields=new FormData(form);
    void update(async()=>{
      await backendApi.post("/"+kind+"/task",{
        [kind==="meetings"?"meetingId":"actionRoomId"]:record?._id,
        assignedTo:fields.get("assignee"),title:fields.get("title"),
      });
      form.reset();
    });
  }
  function members(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields=new FormData(event.currentTarget);
    const participants=String(fields.get("members")||"").split(",").map(value=>value.trim()).filter(Boolean);
    void update(()=>backendApi.patch("/"+kind+"/"+record?._id+"/participants",{participants}));
  }
  return <div className="space-y-4">
    <Message error={error}/>
    <p>{text("Participants","பங்கேற்பாளர்கள்")}: {record.participants.map(person=>person.name).join(", ")||text("None","யாரும் இல்லை")}</p>
    <ul aria-label={text("Assigned tasks","ஒதுக்கப்பட்ட பணிகள்")} className="vision-result-list">{details.tasks.map(task=>{
      const next=task.status==="pending"?"in-progress":task.status==="in-progress"?"completed":null;
      const tamilStatus = {"pending":"தொடங்கவில்லை","in-progress":"நடைபெறுகிறது","completed":"முடிந்தது"}[task.status] ?? task.status;
      return <li key={task._id} className="vision-result-row">
        <strong className="break-words">{task.title}</strong>{" "}<span>{task.assignedTo?.name ?? text("Unassigned","ஒதுக்கப்படவில்லை")}</span>{" "}<span>{text(task.status,tamilStatus)}</span>
        {next&&task.assignedTo?._id===profile.data?.id&&<button className={actionClass} disabled={busy} onClick={()=>void update(()=>backendApi.patch("/"+kind+"/"+record._id+"/tasks/"+task._id,{status:next}))}>{next==="completed"?text("Complete task","பணியை முடிக்கவும்"):text("Start task","பணியைத் தொடங்கவும்")}</button>}
      </li>;
    })}</ul>
    {isOwner&&<>
      <form onSubmit={assign} className="grid gap-2 sm:grid-cols-3">
        <label>{text("Task title","பணித் தலைப்பு")}<input name="title" className={fieldClass} maxLength={200} required/></label>
        <label>{text("Assignee","பணி பெறுபவர்")}<select name="assignee" className={fieldClass} required><option value="">{text("Select a participant","ஒரு பங்கேற்பாளரைத் தேர்ந்தெடுக்கவும்")}</option>{record.participants.map(person=><option key={person._id} value={person._id}>{person.name}</option>)}</select></label>
        <button className={actionClass} disabled={busy}>{text("Assign task","பணியை ஒதுக்கவும்")}</button>
      </form>
      <form onSubmit={members} className="space-y-2">
        <label>{text("Participant IDs (comma separated)","பங்கேற்பாளர் அடையாளங்கள் (காற்புள்ளியால் பிரிக்கவும்)")}<input name="members" key={record.participants.map(m=>m._id).join(",")} className={fieldClass} defaultValue={record.participants.filter(m=>m._id!==owner).map(m=>m._id).join(",")}/></label>
        <button className={actionClass} disabled={busy}>{text("Save participants","பங்கேற்பாளர்களைச் சேமிக்கவும்")}</button>
      </form>
    </>}
  </div>;
}

export default function Meetings(){
  const {text}=useLanguage();
  const meetings=useApi<EventRow[]>("/meetings/all");
  const profile=useApi<Profile>("/users/me");
  const [details,setDetails]=useState<Detail|null>(null);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  async function open(id:string){
    try {setDetails((await backendApi.get<{data:Detail}>("/meetings/"+id)).data.data);}
    catch(err){setError(errorMessage(err));}
  }
  async function create(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const form=event.currentTarget, fields=new FormData(form);
    setBusy(true);setError("");
    try {
      const startTime=new Date(String(fields.get("start"))).toISOString();
      const endTime=new Date(String(fields.get("end"))).toISOString();
      const participants=String(fields.get("members")||"").split(",").map(value=>value.trim()).filter(Boolean);
      await backendApi.post("/meetings/create",{title:fields.get("title"),startTime,endTime,participants});
      form.reset();meetings.reload();
    } catch(err){setError(errorMessage(err));}
    finally{setBusy(false);}
  }
  return <Panel>
    <h2 className="vision-display">{text("Meetings and history","கூட்டங்களும் வரலாறும்")}</h2>
    {profile.data&&<p className="text-sm">{text("Share your participant ID with a trusted organizer","உங்கள் பங்கேற்பாளர் அடையாளத்தை நம்பகமான ஒருங்கிணைப்பாளருடன் பகிரவும்")}: <code className="break-all">{profile.data.id}</code></p>}
    <Message loading={meetings.loading} error={error||meetings.error}/>
    <form onSubmit={create} className="grid gap-3 sm:grid-cols-2">
      <label>{text("Meeting title","கூட்டத் தலைப்பு")}<input name="title" className={fieldClass} maxLength={200} required/></label>
      <label>{text("Meeting participant IDs","கூட்டப் பங்கேற்பாளர் அடையாளங்கள்")}<input name="members" className={fieldClass}/></label>
      <label>{text("Meeting start","கூட்டம் தொடங்கும் நேரம்")}<input type="datetime-local" name="start" className={fieldClass} required/></label>
      <label>{text("Meeting end","கூட்டம் முடியும் நேரம்")}<input type="datetime-local" name="end" className={fieldClass} required/></label>
      <button className={actionClass} disabled={busy}>{text("Create meeting","கூட்டத்தை உருவாக்கவும்")}</button>
    </form>
    {meetings.data?.map(item=><p key={item._id} className="flex flex-wrap items-center justify-between gap-x-4 border-b border-border">
      <button className="vision-text-action" onClick={()=>void open(item._id)}>{item.title}</button>
      <time dateTime={item.startTime}>{new Intl.DateTimeFormat(text("en-IN","ta-IN"),{
        dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"
      }).format(new Date(item.startTime))} IST</time>
    </p>)}
    {details?.meeting&&<section className="space-y-3 border-t border-border pt-4"><h3 className="font-semibold">{details.meeting.title}</h3><ParticipantTasks details={details} kind="meetings" onChange={()=>void open(details.meeting!._id)}/></section>}
  </Panel>;
}
