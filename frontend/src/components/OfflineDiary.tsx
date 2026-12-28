"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";
import { backendApi } from "@/services/api";
import {
  drafts,
  enqueue,
  removeDraft,
  markReview,
  onDraftChange,
  type DiaryDraft,
} from "@/services/offlineDiary";
import { useApi } from "@/hooks/useApi";
import { useLanguage } from "./providers/Language";
import { actionClass, quietActionClass } from "./ui/Workspace";

export function useOfflineDiary(farmId: string, reload: () => void) {
  const account = useApi<{ id: string }>("/users/me"),
    owner = account.data?.id;
  const [enabled, setEnabled] = useState(false),
    [rows, setRows] = useState<DiaryDraft[]>([]),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  const syncing = useRef(false);
  const refresh = useCallback(async () => {
    if (owner)
      try {
        setRows(await drafts(owner, farmId));
      } catch {
        setNotice("storage");
      }
  }, [owner, farmId]);
  useEffect(() => {
    let active = true;
    if (owner)
      drafts(owner, farmId)
        .then((value) => {
          if (active) setRows(value);
        })
        .catch(() => {
          if (active) setNotice("storage");
        });
    const unsubscribe = onDraftChange(() => void refresh());
    return () => {
      active = false;
      unsubscribe();
    };
  }, [owner, farmId, refresh]);
  async function capture(path: string, body: unknown) {
    const match = /^\/seasons\/([a-f0-9]{24})\/events$/i.exec(path);
    if (!enabled || !owner || !match) return false;
    await enqueue(owner, farmId, match[1], body as Record<string, unknown>);
    await refresh();
    setNotice("queued");
    return true;
  }
  async function sync() {
    if (!owner || syncing.current) return;
    syncing.current = true;
    setBusy(true);
    setNotice("");
    let saved = 0;
    try {
      // Verify the CURRENT session before any write. Never replay using cached identity.
      const current = await backendApi.get("/users/me");
      if (current.data.data?.id !== owner) {
        setNotice("account");
        return;
      }
      for (const row of (await drafts(owner, farmId)).filter((r) => r.status === "pending").slice(0, 20)) {
        try {
          await backendApi.post(`/farms/${farmId}/lifecycle/seasons/${row.season}/events`, row.body);
          await removeDraft(row.id, owner);
          saved++;
        } catch (error) {
          const code = axios.isAxiosError(error) ? error.response?.status : undefined;
          if (code && [400, 404, 409, 413, 422].includes(code)) {
            await markReview(row, code);
            continue;
          }
          setNotice(code === 401 || code === 403 ? "account" : code === 429 ? "rate" : "network");
          break;
        }
      }
      if (saved) reload();
      await refresh();
    } catch (error) {
      const code = axios.isAxiosError(error) ? error.response?.status : undefined;
      setNotice(code === 401 || code === 403 ? "account" : code === 429 ? "rate" : "network");
    } finally {
      syncing.current = false;
      setBusy(false);
    }
  }
  return {
    owner,
    enabled,
    setEnabled,
    rows: rows.filter((row) => row.owner === owner && row.farm === farmId),
    busy,
    notice,
    capture,
    sync,
    discard: async (id: string) => {
      if (owner) {
        await removeDraft(id, owner);
        await refresh();
      }
    },
  };
}
export default function OfflineDiary({ queue }: { queue: ReturnType<typeof useOfflineDiary> }) {
  const { text } = useLanguage();
  const notes: Record<string, string> = {
    storage: text(
      "Device storage is unavailable. Keep the form open; nothing was queued.",
      "சாதனச் சேமிப்பகம் கிடைக்கவில்லை. படிவத்தை மூட வேண்டாம்; பதிவு வரிசையில் சேரவில்லை.",
    ),
    queued: text(
      "Saved on this device only. Reconnect and synchronize to include it in farm accounts.",
      "இந்தச் சாதனத்தில் மட்டும் சேமிக்கப்பட்டது. பண்ணைக் கணக்கில் சேர இணையத்தில் இணைந்து ஒத்திசைக்கவும்.",
    ),
    account: text(
      "Sign in to the original owner account before synchronization. Drafts were retained.",
      "ஒத்திசைக்கும் முன் அசல் உரிமையாளர் கணக்கில் உள்நுழையவும். வரைவுகள் பாதுகாக்கப்பட்டுள்ளன.",
    ),
    network: text(
      "Connection interrupted. Pending drafts are retained with the same request IDs.",
      "இணைப்பு தடைபட்டது. அதே கோரிக்கை அடையாளங்களுடன் வரைவுகள் பாதுகாக்கப்பட்டுள்ளன.",
    ),
    rate: text(
      "Request limit reached. Wait before synchronizing again. Drafts are retained.",
      "கோரிக்கை வரம்பை அடைந்தது. மீண்டும் ஒத்திசைக்கும் முன் காத்திருக்கவும். வரைவுகள் பாதுகாப்பாக உள்ளன.",
    ),
  };
  return (
    <section
      data-writes=""
      className="vision-panel p-5"
      aria-label={text("Offline diary synchronization", "இணையமில்லா குறிப்பேட்டு ஒத்திசைவு")}
    >
      <h3 className="text-lg font-semibold">
        {text("Keep a record when the connection drops", "இணைப்பு துண்டித்தாலும் பதிவு செய்யுங்கள்")}
      </h3>
      <p>
        {text(
          "Optional device-local text drafts, up to 100. Do not enable on shared devices. Photographs and receipt images are not cached. Drafts are not included in farm totals until the server accepts them. Open this diary while connected first; the page itself can reopen offline, but saved records need a connection.",
          "அதிகபட்சம் 100 உரை வரைவுகளை விருப்பமாகச் சாதனத்தில் சேமிக்கலாம். பகிரப்படும் சாதனங்களில் இயக்க வேண்டாம். புகைப்படங்களும் ரசீதுப் படங்களும் சேமிக்கப்படாது. சேவையகம் ஏற்கும் வரை வரைவுகள் பண்ணைக் கணக்கில் சேராது. முதலில் இணையத்துடன் குறிப்பேட்டைத் திறக்கவும்; பக்கம் இணையமின்றி மீண்டும் திறக்கலாம், ஆனால் சேமித்த பதிவுகளைப் பார்க்க இணைப்பு தேவை.",
        )}
      </p>
      <label className="flex min-h-11 items-center gap-3">
        <input
          type="checkbox"
          checked={queue.enabled}
          disabled={!queue.owner}
          onChange={(e) => queue.setEnabled(e.target.checked)}
        />
        {text(
          "Store new diary entries on this device before sending",
          "அனுப்பும் முன் புதிய குறிப்பேட்டுப் பதிவுகளை இந்தச் சாதனத்தில் சேமிக்கவும்",
        )}
      </label>
      <p role="status">{notes[queue.notice]}</p>
      {!!queue.rows.length && (
        <>
          <button className={actionClass} disabled={queue.busy} onClick={() => void queue.sync()}>
            {text("Synchronize pending records", "நிலுவைப் பதிவுகளை ஒத்திசைக்கவும்")}
          </button>
          <ul>
            {queue.rows.map((row) => (
              <li key={row.id} className="my-4 break-words">
                <p>
                  {String(row.body.date)} · {String(row.body.note || "")} ·{" "}
                  {row.status === "review"
                    ? text(
                        "Needs review; original record was not overwritten",
                        "சரிபார்க்க வேண்டும்; அசல் பதிவு மாற்றப்படவில்லை",
                      )
                    : text("Pending on this device", "இந்தச் சாதனத்தில் நிலுவையில் உள்ளது")}
                </p>
                {row.status === "review" && (
                  <p>
                    {text(
                      "Check the season and existing records online. To correct a draft, remove it here and create a new entry.",
                      "இணையத்தில் பருவத்தையும் ஏற்கெனவே உள்ள பதிவுகளையும் சரிபார்க்கவும். வரைவைத் திருத்த இங்கு நீக்கிவிட்டு புதிய பதிவை உருவாக்கவும்.",
                    )}{" "}
                    (HTTP {row.code})
                  </p>
                )}
                <button
                  type="button"
                  disabled={queue.busy}
                  className={quietActionClass}
                  onClick={() => {
                    if (
                      window.confirm(
                        text(
                          "Remove this device-local draft? This does not delete any server record.",
                          "இந்தச் சாதன வரைவை நீக்கவா? சேவையகப் பதிவு எதுவும் நீங்காது.",
                        ),
                      )
                    )
                      void queue.discard(row.id);
                  }}
                >
                  {text("Remove local draft", "சாதன வரைவை நீக்கவும்")}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
