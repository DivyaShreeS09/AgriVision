"use client";
import WorkspaceLinks from "@/components/ui/WorkspaceLinks";
import CropCases from "@/components/CropCases";
import CooperativeLots from "@/components/CooperativeLots";
import { useLanguage } from "@/components/providers/Language";
import Meetings, { ParticipantTasks } from "@/components/Meetings";
import { useState, type FormEvent } from "react";
import { ArrowRight, UsersRound } from "lucide-react";
import { useApi } from "@/hooks/useApi";
import { backendApi, errorMessage } from "@/services/api";
import type { Room } from "@/services/types";
import { Workspace, Panel, Message, fieldClass, actionClass } from "@/components/ui/Workspace";

type Details = {
  room: Omit<Room, "createdBy" | "participants"> & {
    createdBy: string;
    participants: { _id: string; name: string }[];
  };
  tasks: { _id: string; title: string; status: string; assignedTo?: { _id: string; name: string } }[];
  decisions: { _id: string; decisionText: string }[];
};

export default function ActionRooms() {
  const { t, text } = useLanguage();
  const rooms = useApi<Room[]>("/action-rooms/all");
  const [selected, setSelected] = useState("");
  const roomId = selected || rooms.data?.[0]?._id;
  const current = useApi<Details>(roomId ? "/action-rooms/" + roomId : null);
  const details = current.data;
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
        participants: String(fields.get("participants"))
          .split(",")
          .map((id) => id.trim())
          .filter(Boolean),
      });
      form.reset();
      rooms.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function record(event: FormEvent<HTMLFormElement>, roomId: string) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setError("");
    try {
      await backendApi.post("/action-rooms/decision", {
        actionRoomId: roomId,
        decisionText: new FormData(form).get("decision"),
      });
      form.reset();
      current.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Workspace title={t("rooms")} description={t("roomsIntro")}>
      <Message error={error || rooms.error || current.error} loading={rooms.loading} />
      <WorkspaceLinks
        label={t("rooms")}
        links={[
          ["room-work", text("Action rooms", "குழுப் பணிகள்")],
          ["meeting-work", text("Meetings", "கூட்டங்கள்")],
        ]}
      />
      <div className="vision-collaboration-grid">
        <div className="grid min-w-0 gap-5">
          <section className="vision-block" data-treatment="record">
            <header>
              <h2>{text("My rooms", "எனது அறைகள்")}</h2>
            </header>
            <Message empty={rooms.data?.length === 0} />
            {rooms.data?.map((room) => (
              <button
                key={room._id}
                type="button"
                aria-current={roomId === room._id || undefined}
                className="vision-row w-full text-start"
                disabled={busy}
                onClick={() => setSelected(room._id)}
              >
                <UsersRound size={19} strokeWidth={1.75} aria-hidden="true" />
                <strong>{room.title}</strong>
                <ArrowRight size={17} aria-hidden="true" />
              </button>
            ))}
          </section>
          <Panel treatment="form" writes>
            <details open={rooms.data?.length === 0}>
              <summary>
                <h2 id="room-work" className="text-xl font-semibold ">
                  {text("Create a room", "அறையை உருவாக்கவும்")}
                </h2>
              </summary>
              <form onSubmit={create} className="grid gap-4">
                <label>
                  {text("Title", "தலைப்பு")}
                  <input className={fieldClass} name="title" required maxLength={200} />
                </label>
                <label>
                  {text("Start time", "தொடக்க நேரம்")}
                  <input className={fieldClass} name="startTime" type="datetime-local" required />
                </label>
                <label>
                  {text("Description", "விளக்கம்")}
                  <textarea className={fieldClass} name="description" maxLength={4000} />
                </label>
                <label>
                  {text(
                    "Participant IDs, separated by commas",
                    "பங்கேற்பாளர் அடையாள எண்கள், காற்புள்ளியால் பிரிக்கவும்",
                  )}
                  <input className={fieldClass} name="participants" maxLength={1300} />
                </label>
                <button disabled={busy} className={actionClass}>
                  {text("Create room", "அறையை உருவாக்கவும்")}
                </button>
              </form>
            </details>
          </Panel>
        </div>

        {details ? (
          <section className="agri-panel vision-room" aria-labelledby="open-room">
            <header>
              <h2 id="open-room">{details.room.title}</h2>
              {details.room.description && <p>{details.room.description}</p>}
            </header>
            <div>
              <ParticipantTasks
                key={details.room._id}
                details={details}
                kind="action-rooms"
                onChange={current.reload}
              />
              <div className="vision-teamwork">
                <h3>{text("Decisions", "முடிவுகள்")}</h3>
                {details.decisions.length ? (
                  <ul className="vision-decisions">
                    {details.decisions.map((decision) => (
                      <li key={decision._id}>{decision.decisionText}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-muted-foreground">
                    {text("No decision is recorded yet.", "முடிவு எதுவும் இன்னும் பதிவாகவில்லை.")}
                  </p>
                )}
                <details data-writes="" open={!details.decisions.length}>
                  <summary>{text("Add a decision", "முடிவைச் சேர்க்கவும்")}</summary>
                  <form onSubmit={(event) => void record(event, details.room._id)} className="space-y-3">
                    <label>
                      {text("New decision", "புதிய முடிவு")}
                      <textarea name="decision" className={fieldClass} required maxLength={4000} />
                    </label>
                    <button className={actionClass} disabled={busy}>
                      {text("Record decision", "முடிவைப் பதிவு செய்யவும்")}
                    </button>
                  </form>
                </details>
              </div>
            </div>
            <CooperativeLots key={details.room._id} roomId={details.room._id} />
          </section>
        ) : (
          current.loading && !!roomId && <Message loading />
        )}
      </div>
      <div id="meeting-work">
        <Meetings />
      </div>
      <CooperativeLots />
      <CropCases />
    </Workspace>
  );
}
