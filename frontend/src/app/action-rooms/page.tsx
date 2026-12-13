"use client";
import WorkspaceLinks from "@/components/ui/WorkspaceLinks";
import {useLanguage} from "@/components/providers/Language";
import Meetings, { ParticipantTasks } from "@/components/Meetings";
import { useState, type FormEvent } from "react";
import { useApi } from "@/hooks/useApi";
import { backendApi, errorMessage } from "@/services/api";
import type { Room } from "@/services/types";
import { Workspace, Panel, Message, fieldClass, actionClass } from "@/components/ui/Workspace";

type Details = { room: Omit<Room,"createdBy"|"participants"> & { createdBy:string; participants:{_id:string;name:string}[] }; tasks: { _id: string; title: string; status: string; assignedTo?:{_id:string;name:string} }[]; decisions: { _id: string; decisionText: string }[] };

export default function ActionRooms() {
  const {t,text}=useLanguage();
  const rooms = useApi<Room[]>("/action-rooms/all");
  const [details, setDetails] = useState<Details | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setError("");
    setBusy(true);
    try {
      await backendApi.post("/action-rooms/create", {
        title: fields.get("title"),
        description: fields.get("description"),
        startTime: new Date(String(fields.get("startTime"))).toISOString(),
        participants: String(fields.get("participants")).split(",").map(id => id.trim()).filter(Boolean),
      });
      form.reset();
      rooms.reload();
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }

  async function open(id: string) {
    setBusy(true);
    setError("");
    try {
      const { data } = await backendApi.get<{data: Details}>("/action-rooms/" + id);
      setDetails(data.data);
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }

  async function record(event: FormEvent<HTMLFormElement>, roomId: string) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setError("");
    try {
      await backendApi.post("/action-rooms/decision", { actionRoomId: roomId, decisionText: new FormData(form).get("decision") });
      form.reset();
      await open(roomId);
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }

  return <Workspace title={t("rooms")} description={t("roomsIntro")}>
    <Message error={error || rooms.error} loading={rooms.loading} />
    <WorkspaceLinks label={t("rooms")} links={[["room-work",text("Action rooms","குழுப் பணிகள்")],["meeting-work",text("Meetings","கூட்டங்கள்")]]}/>
<div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
<Panel treatment="form"><h2 id="room-work" className="text-xl font-semibold scroll-mt-24">{text("Create a room","அறையை உருவாக்கவும்")}</h2>
      <form onSubmit={create} className="grid gap-4 sm:grid-cols-2">
        <label>{text("Title","தலைப்பு")}<input className={fieldClass} name="title" required maxLength={200}/></label>
        <label>{text("Start time","தொடக்க நேரம்")}<input className={fieldClass} name="startTime" type="datetime-local" required/></label>
        <label>{text("Description","விளக்கம்")}<textarea className={fieldClass} name="description" maxLength={4000}/></label>
        <label>{text("Participant IDs, separated by commas","பங்கேற்பாளர் அடையாள எண்கள், காற்புள்ளியால் பிரிக்கவும்")}<input className={fieldClass} name="participants" maxLength={1300}/></label>
        <button disabled={busy} className={actionClass}>{text("Create room","அறையை உருவாக்கவும்")}</button>
      </form>
    </Panel>
    <Panel treatment="record"><h2 className="text-xl font-semibold">{text("My rooms","எனது அறைகள்")}</h2><Message empty={rooms.data?.length === 0}/>
      {rooms.data?.map(room => <button key={room._id} type="button" className="agri-interactive block w-full rounded-xl border border-border p-4 text-left font-semibold text-primary hover:bg-muted/50" disabled={busy} onClick={() => void open(room._id)}>{room.title}</button>)}
    </Panel>
    </div>{details && <Panel treatment="record"><h2 className="text-xl font-semibold">{details.room.title}</h2><p>{details.room.description}</p>
      <ParticipantTasks details={details} kind="action-rooms" onChange={()=>void open(details.room._id)}/>
      <h3 className="font-semibold">{text("Decisions","முடிவுகள்")}</h3><ul>{details.decisions.map(decision => <li key={decision._id}>{decision.decisionText}</li>)}</ul>
      <form onSubmit={event => void record(event,details.room._id)} className="space-y-3">
        <label>{text("New decision","புதிய முடிவு")}<textarea name="decision" className={fieldClass} required maxLength={4000}/></label>
        <button className={actionClass} disabled={busy}>{text("Record decision","முடிவைப் பதிவு செய்யவும்")}</button>
      </form>
    </Panel>}
    <div id="meeting-work" className="scroll-mt-24"><Meetings/></div>
  </Workspace>;
}
