// Device-local drafts only. No cookies, tokens, photographs or provider evidence.
export type DiaryDraft = {
  id: string;
  owner: string;
  farm: string;
  season: string;
  capturedAt: string;
  body: Record<string, unknown>;
  status: "pending" | "review";
  code?: number;
};
const changed = "agrivision:diary-drafts";
function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("agrivision-diary-drafts", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("records", { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error("Device storage unavailable"));
  });
}
async function transaction<T>(
  write: boolean,
  operation: (store: IDBObjectStore, done: (value: T) => void) => void,
): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction("records", write ? "readwrite" : "readonly");
      let value: T;
      tx.oncomplete = () => {
        if (write) window.dispatchEvent(new Event(changed));
        resolve(value);
      };
      tx.onerror = () => reject(new Error("Draft storage failed"));
      tx.onabort = () => reject(new Error("Draft storage failed or full"));
      try {
        operation(tx.objectStore("records"), (result) => {
          value = result;
        });
      } catch (e) {
        tx.abort();
        reject(e);
      }
    });
  } finally {
    db.close();
  }
}
export const onDraftChange = (listener: () => void) => {
  window.addEventListener(changed, listener);
  return () => window.removeEventListener(changed, listener);
};
export async function drafts(owner: string, farm: string) {
  return transaction<DiaryDraft[]>(false, (store, done) => {
    const r = store.getAll();
    r.onsuccess = () =>
      done(
        (r.result as DiaryDraft[])
          .filter((d) => d.owner === owner && d.farm === farm)
          .sort((a, b) => a.capturedAt.localeCompare(b.capturedAt)),
      );
  });
}
export async function enqueue(owner: string, farm: string, season: string, body: Record<string, unknown>) {
  if (
    ![owner, farm, season].every((s) => /^[a-f0-9]{24}$/i.test(s)) ||
    typeof body.requestId !== "string" ||
    !/^[a-f0-9-]{36}$/i.test(body.requestId) ||
    JSON.stringify(body).length > 8192
  )
    throw new Error("Invalid draft context");
  const draft: DiaryDraft = {
    id: [owner, farm, body.requestId].join(":"),
    owner,
    farm,
    season,
    capturedAt: new Date().toISOString(),
    body: structuredClone(body),
    status: "pending",
  };
  await transaction<void>(true, (store, done) => {
    const all = store.getAll();
    all.onsuccess = () => {
      const existing = all.result.find((d: DiaryDraft) => d.id === draft.id) as DiaryDraft | undefined;
      if (existing) {
        if (existing.season !== season || JSON.stringify(existing.body) !== JSON.stringify(body))
          store.transaction.abort();
        else done();
        return;
      }
      if (all.result.length >= 100) {
        store.transaction.abort();
        return;
      }
      store.add(draft);
      done();
    };
  });
  return draft;
}
export async function removeDraft(id: string, owner: string) {
  await transaction<void>(true, (store, done) => {
    const r = store.get(id);
    r.onsuccess = () => {
      if (r.result?.owner === owner) store.delete(id);
      done();
    };
  });
}
export async function markReview(draft: DiaryDraft, code: number) {
  await transaction<void>(true, (store, done) => {
    const r = store.get(draft.id);
    r.onsuccess = () => {
      if (r.result?.owner === draft.owner) store.put({ ...r.result, status: "review", code });
      done();
    };
  });
}
