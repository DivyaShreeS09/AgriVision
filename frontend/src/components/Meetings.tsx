"use client";
import { useState, type FormEvent } from "react";
import { backendApi, errorMessage } from "@/services/api";
import { useApi } from "@/hooks/useApi";
import { CalendarDays } from "lucide-react";
import { useDay } from "@/components/FieldFindings";
import { useLanguage } from "@/components/providers/Language";
import { useSession } from "@/components/providers/Session";
import { Panel, Message, fieldClass, actionClass } from "@/components/ui/Workspace";

type Member = { _id: string; name: string };
type EventRow = { _id: string; title: string; startTime: string; organizer: string; participants: Member[] };
type Task = {
  _id: string;
  title: string;
  status: string;
  assignedTo?: Member;
  deadline?: string;
  dueDate?: string;
};
type Detail = {
  meeting?: EventRow;
  room?: { _id: string; title: string; createdBy: string; participants: Member[] };
  tasks: Task[];
};

const due = (task: Task) => Date.parse(task.deadline ?? task.dueDate ?? "") || Infinity;

export function ParticipantTasks({
  details,
  kind,
  onChange,
}: {
  details: Detail;
  kind: "meetings" | "action-rooms";
  onChange: () => void;
}) {
  const { text } = useLanguage();
  const day = useDay();
  const profile = useSession();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [now] = useState(() => Date.now());
  const record = details.meeting || details.room;
  const owner = details.meeting?.organizer || details.room?.createdBy;
  const isOwner = profile.data?.id === owner;
  if (!record) return null;
  async function update(operation: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await operation();
      onChange();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget,
      fields = new FormData(form);
    void update(async () => {
      await backendApi.post("/" + kind + "/task", {
        [kind === "meetings" ? "meetingId" : "actionRoomId"]: record?._id,
        assignedTo: fields.get("assignee"),
        title: fields.get("title"),
      });
      form.reset();
    });
  }
  function members(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const participants = String(fields.get("members") || "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean);
    void update(() => backendApi.patch("/" + kind + "/" + record?._id + "/participants", { participants }));
  }
  const count = (status: string) => details.tasks.filter((task) => task.status === status).length;
  const stage: Record<string, string> = {
    pending: text("To do", "தொடங்கவில்லை"),
    "in-progress": text("In progress", "நடைபெறுகிறது"),
    completed: text("Done", "முடிந்தது"),
  };
  return (
    <div className="vision-teamwork">
      <Message error={error} />
      <div className="vision-people">
        <h3>{text("Participants", "பங்கேற்பாளர்கள்")}</h3>
        {record.participants.length ? (
          <ul>
            {record.participants.map((person) => (
              <li key={person._id}>
                <i aria-hidden="true">{[...person.name][0]}</i>
                {person.name}
              </li>
            ))}
          </ul>
        ) : (
          <p>{text("None", "யாரும் இல்லை")}</p>
        )}
      </div>
      <h3>{text("Work in this group", "இக்குழுவின் பணிகள்")}</h3>
      {!!details.tasks.length && (
        <p>
          {text(
            `${count("completed")} of ${details.tasks.length} done, ${count("in-progress")} in progress.`,
            `${details.tasks.length} பணிகளில் ${count("completed")} முடிந்தது, ${count("in-progress")} நடைபெறுகிறது.`,
          )}
        </p>
      )}
      {details.tasks.length ? (
        <div
          className="vision-progress"
          role="img"
          aria-label={["pending", "in-progress", "completed"]
            .map((status) => stage[status] + " " + count(status))
            .join(", ")}
        >
          {["completed", "in-progress", "pending"].map(
            (status) =>
              count(status) > 0 && <i key={status} data-stage={status} style={{ flexGrow: count(status) }} />,
          )}
        </div>
      ) : (
        <p className="text-muted-foreground">
          {text("No task is assigned yet.", "பணி எதுவும் இன்னும் ஒதுக்கப்படவில்லை.")}
        </p>
      )}
      <ul aria-label={text("Assigned tasks", "ஒதுக்கப்பட்ட பணிகள்")} className="vision-result-list">
        {[...details.tasks]
          .sort(
            (a, b) => Number(a.status === "completed") - Number(b.status === "completed") || due(a) - due(b),
          )
          .map((task) => {
            const next =
              task.status === "pending" ? "in-progress" : task.status === "in-progress" ? "completed" : null;
            return (
              <li key={task._id} className="vision-result-row">
                <strong className="break-words">{task.title}</strong>{" "}
                <span>{task.assignedTo?.name ?? text("Unassigned", "ஒதுக்கப்படவில்லை")}</span>{" "}
                <span
                  className="vision-tag"
                  data-tone={
                    task.status === "completed" ? "live" : task.status === "in-progress" ? "soon" : undefined
                  }
                >
                  {stage[task.status] ?? task.status}
                </span>
                {(task.deadline ?? task.dueDate) && task.status !== "completed" && (
                  <small className="text-muted-foreground">
                    {due(task) + 86400000 < now
                      ? text("Was due", "தவறிய கடைசி நாள்")
                      : text("Due", "கடைசி நாள்")}{" "}
                    {day(task.deadline ?? task.dueDate)}
                  </small>
                )}
                {next && task.assignedTo?._id === profile.data?.id && (
                  <button
                    data-writes=""
                    className={actionClass}
                    disabled={busy}
                    onClick={() =>
                      void update(() =>
                        backendApi.patch("/" + kind + "/" + record._id + "/tasks/" + task._id, {
                          status: next,
                        }),
                      )
                    }
                  >
                    {next === "completed"
                      ? text("Complete task", "பணியை முடிக்கவும்")
                      : text("Start task", "பணியைத் தொடங்கவும்")}
                  </button>
                )}
              </li>
            );
          })}
      </ul>
      {isOwner && (
        <>
          <details data-writes="" open={!details.tasks.length}>
            <summary>{text("Assign new work", "புதிய பணியை ஒதுக்கவும்")}</summary>
            <form onSubmit={assign} className="grid gap-2 sm:grid-cols-3">
              <label>
                {text("Task title", "பணித் தலைப்பு")}
                <input name="title" className={fieldClass} maxLength={200} required />
              </label>
              <label>
                {text("Assignee", "பணி பெறுபவர்")}
                <select name="assignee" className={fieldClass} required>
                  <option value="">{text("Select a participant", "ஒரு பங்கேற்பாளரைத் தேர்ந்தெடுக்கவும்")}</option>
                  {record.participants.map((person) => (
                    <option key={person._id} value={person._id}>
                      {person.name}
                    </option>
                  ))}
                </select>
              </label>
              <button className={actionClass} disabled={busy}>
                {text("Assign task", "பணியை ஒதுக்கவும்")}
              </button>
            </form>
          </details>
          <details data-writes="">
            <summary>{text("Change who takes part", "பங்கேற்பாளர்களை மாற்றவும்")}</summary>
            <form onSubmit={members} className="space-y-2">
              <label>
                {text("Participant IDs (comma separated)", "பங்கேற்பாளர் அடையாளங்கள் (காற்புள்ளியால் பிரிக்கவும்)")}
                <input
                  name="members"
                  key={record.participants.map((m) => m._id).join(",")}
                  className={fieldClass}
                  defaultValue={record.participants
                    .filter((m) => m._id !== owner)
                    .map((m) => m._id)
                    .join(",")}
                />
              </label>
              <button className={actionClass} disabled={busy}>
                {text("Save participants", "பங்கேற்பாளர்களைச் சேமிக்கவும்")}
              </button>
            </form>
          </details>
        </>
      )}
    </div>
  );
}

export default function Meetings() {
  const { text } = useLanguage();
  const meetings = useApi<EventRow[]>("/meetings/all");
  const profile = useSession();
  const [details, setDetails] = useState<Detail | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [now] = useState(() => Date.now());
  const time = (item: EventRow) => Date.parse(item.startTime);
  // The next meeting first; meetings already held follow, newest first.
  const agenda = [
    ...(meetings.data ?? []).filter((item) => time(item) >= now).sort((a, b) => time(a) - time(b)),
    ...(meetings.data ?? []).filter((item) => time(item) < now).sort((a, b) => time(b) - time(a)),
  ];
  async function open(id: string) {
    try {
      setDetails((await backendApi.get<{ data: Detail }>("/meetings/" + id)).data.data);
    } catch (err) {
      setError(errorMessage(err));
    }
  }
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget,
      fields = new FormData(form);
    setBusy(true);
    setError("");
    try {
      const startTime = new Date(String(fields.get("start"))).toISOString();
      const endTime = new Date(String(fields.get("end"))).toISOString();
      const participants = String(fields.get("members") || "")
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean);
      await backendApi.post("/meetings/create", {
        title: fields.get("title"),
        startTime,
        endTime,
        participants,
      });
      form.reset();
      meetings.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Panel>
      <h2 className="vision-display">{text("Meetings and history", "கூட்டங்களும் வரலாறும்")}</h2>
      {profile.data && (
        <p data-writes="" className="text-sm">
          {text(
            "Share your participant ID with a trusted organizer",
            "உங்கள் பங்கேற்பாளர் அடையாளத்தை நம்பகமான ஒருங்கிணைப்பாளருடன் பகிரவும்",
          )}
          : <code className="break-all">{profile.data.id}</code>
        </p>
      )}
      <Message loading={meetings.loading} error={error || meetings.error} />
      <div className="vision-agenda">
        <div>
          {meetings.data?.length === 0 && (
            <div className="vision-empty">
              <CalendarDays aria-hidden="true" />
              <p>{text("No meeting is scheduled.", "கூட்டம் எதுவும் திட்டமிடப்படவில்லை.")}</p>
            </div>
          )}
          {agenda.map((item) => {
            const start = new Date(item.startTime),
              part = (options: Intl.DateTimeFormatOptions) =>
                new Intl.DateTimeFormat(text("en-IN", "ta-IN"), {
                  ...options,
                  timeZone: "Asia/Kolkata",
                }).format(start);
            return (
              <div key={item._id} className="vision-row">
                <span className="vision-day" aria-hidden="true">
                  <b>{part({ day: "numeric" })}</b>
                  {part({ month: "short" })}
                </span>
                <div>
                  <button className="vision-text-action" onClick={() => void open(item._id)}>
                    {item.title}
                  </button>
                  <small>
                    <time dateTime={item.startTime}>
                      {part({ dateStyle: "medium", timeStyle: "short" })} IST
                    </time>
                    {time(item) < now && " · " + text("held", "நடந்து முடிந்தது")}
                  </small>
                </div>
              </div>
            );
          })}
          {details?.meeting && (
            <section className="space-y-3 border-t border-border pt-4">
              <h3 className="font-semibold">{details.meeting.title}</h3>
              <ParticipantTasks
                details={details}
                kind="meetings"
                onChange={() => void open(details.meeting!._id)}
              />
            </section>
          )}
        </div>
        <details data-writes="" open={meetings.data?.length === 0} className="vision-meeting-create">
          <summary>{text("Schedule a meeting", "கூட்டத்தைத் திட்டமிடுங்கள்")}</summary>
          <form onSubmit={create} className="grid gap-3 sm:grid-cols-2">
            <label>
              {text("Meeting title", "கூட்டத் தலைப்பு")}
              <input name="title" className={fieldClass} maxLength={200} required />
            </label>
            <label>
              {text("Meeting participant IDs", "கூட்டப் பங்கேற்பாளர் அடையாளங்கள்")}
              <input name="members" className={fieldClass} />
            </label>
            <label>
              {text("Meeting start", "கூட்டம் தொடங்கும் நேரம்")}
              <input type="datetime-local" name="start" className={fieldClass} required />
            </label>
            <label>
              {text("Meeting end", "கூட்டம் முடியும் நேரம்")}
              <input type="datetime-local" name="end" className={fieldClass} required />
            </label>
            <button className={actionClass} disabled={busy}>
              {text("Create meeting", "கூட்டத்தை உருவாக்கவும்")}
            </button>
          </form>
        </details>
      </div>
    </Panel>
  );
}
