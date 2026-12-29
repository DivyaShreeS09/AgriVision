"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLanguage } from "@/components/providers/Language";
import { sampleIn } from "@/services/sampleTamil";
import { backendApi, errorMessage, failureStatus } from "@/services/api";
import { remember, saved } from "@/services/apiCache";
/** Shows the last answer for this path at once, then replaces it with a fresh one. A failed refresh keeps it on screen beside the error. */
export function useApi<T>(path: string | null) {
  const [state, setState] = useState<{
    path: string | null;
    data: T | null;
    loading: boolean;
    error: string;
    status?: number;
    nextCursor?: string | null;
  }>({ path: null, data: null, loading: !!path, error: "" });
  const [version, setVersion] = useState(0);
  const { language } = useLanguage();
  const data = useMemo(() => sampleIn(language, state.data), [language, state.data]);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      // Skip requests from effects cleaned up before the browser can use the result.
      await Promise.resolve();
      if (controller.signal.aborted) return;
      if (!path) {
        setState({ path: null, data: null, loading: false, error: "" });
        return;
      }
      const known = saved<T>(path);
      if (known)
        setState({ path, data: known.data, nextCursor: known.nextCursor, loading: false, error: "" });
      try {
        const response = await backendApi.get<{ data: T; next_cursor?: string | null }>(path, {
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        remember(path, { data: response.data.data, nextCursor: response.data.next_cursor });
        setState({
          path,
          data: response.data.data,
          loading: false,
          error: "",
          nextCursor: response.data.next_cursor,
        });
      } catch (error) {
        if (controller.signal.aborted) return;
        const denied = [401, 403, 404].includes(failureStatus(error) ?? 0),
          kept = denied ? undefined : saved<T>(path);
        setState({
          path,
          data: kept?.data ?? null,
          nextCursor: kept?.nextCursor,
          loading: false,
          error: errorMessage(error),
          status: failureStatus(error),
        });
      }
    }
    void load();
    return () => controller.abort();
  }, [path, version]);
  const reload = useCallback(() => setVersion((n) => n + 1), []);
  const { path: loadedPath, ...view } = state;
  return {
    ...view,
    data,
    ...(loadedPath !== path
      ? { data: null, loading: !!path, error: "", status: undefined, nextCursor: null }
      : {}),
    reload,
  };
}
