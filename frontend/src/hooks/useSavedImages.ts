import { useEffect, useState } from "react";
import type { Preview } from "@/components/maps/satellitePreview";

const API = (process.env.NEXT_PUBLIC_BACKEND_URL || "/api").replace(/\/$/, "");
const RETRY_DELAY = 15000;
const MAX_RETRIES = 4;
const PREFETCH_DELAY = 1200;

export type SavedImage = {
  url: string;
  status: "loading" | "loaded" | "retrying" | "failed";
  onLoad: () => void;
  onError: () => void;
};

/**
 * Addresses of saved satellite pictures and whether each one has arrived.
 * An address names the field, observation, layer and processing time, so the browser can keep the
 * picture, share a request already on its way, and never show one layer under another's name.
 */
export function useSavedImages(path: string) {
  const [results, setResults] = useState<Record<string, "loaded" | "failed">>({});
  const [attempts, setAttempts] = useState<Record<string, number>>({});
  const [round, setRound] = useState(0);

  const get = (scene: Preview, layer: string): SavedImage => {
    const key = `${scene.id}/${layer}`;
    const tries = attempts[key] ?? 0;
    const result = results[key];
    const record = (value: "loaded" | "failed") => () =>
      setResults((old) => (old[key] === value ? old : { ...old, [key]: value }));
    return {
      url:
        `${API}${path}/${key}?version=${encodeURIComponent(scene.processed_at)}` +
        (round || tries ? `&attempt=${round}.${tries}` : ""),
      status: result === "failed" && tries < MAX_RETRIES ? "retrying" : (result ?? "loading"),
      onLoad: record("loaded"),
      onError: record("failed"),
    };
  };

  // A refused picture (for example over the per-minute limit) is asked for again a few times.
  const refused = Object.keys(results)
    .filter((key) => results[key] === "failed" && (attempts[key] ?? 0) < MAX_RETRIES)
    .join(" ");
  useEffect(() => {
    if (!refused) return;
    const timer = window.setTimeout(() => {
      const keys = refused.split(" ");
      setAttempts((old) => ({
        ...old,
        ...Object.fromEntries(keys.map((key) => [key, (old[key] ?? 0) + 1])),
      }));
      setResults((old) => Object.fromEntries(Object.entries(old).filter(([key]) => !keys.includes(key))));
    }, RETRY_DELAY);
    return () => window.clearTimeout(timer);
  }, [refused]);

  const refresh = () => {
    setRound((value) => value + 1);
    setAttempts({});
    setResults({});
  };
  return { get, refresh };
}

/** Loads the other layers of the dates on screen, one at a time, once the reader settles on them. */
export function usePrefetch(urls: string[]) {
  const list = urls.join(" ");
  useEffect(() => {
    if (!list) return;
    const queue = list.split(" ");
    let image: HTMLImageElement | undefined;
    const next = () => {
      const url = queue.shift();
      if (!url) return;
      image = new Image();
      image.onload = next; // An error ends the queue, so a refused request is not followed by more.
      image.src = url;
    };
    const timer = window.setTimeout(next, PREFETCH_DELAY);
    return () => {
      window.clearTimeout(timer);
      if (image) {
        image.onload = null;
        image.src = "";
      }
    };
  }, [list]);
}
