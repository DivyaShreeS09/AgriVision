"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useApi } from "@/hooks/useApi";
import { sessionEnded, setSignedIn, signedInBefore } from "@/services/api";
import type { Profile } from "@/services/types";

type Session = {
  data: Profile | null;
  loading: boolean;
  error: string;
  reload: () => void;
  /** checking: a returning visitor whose profile is on its way. unreachable: the service did not answer. */
  state: "checking" | "guest" | "ended" | "signed-in" | "unreachable";
};

const SessionContext = createContext<Session | null>(null);

/** One profile request for the whole workspace, shared by the navigation and every page. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const { data, loading, error, status, reload } = useApi<Profile>("/users/me");
  // null until the browser has been asked, so server and first client render agree.
  const [returning, setReturning] = useState<boolean | null>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setReturning(signedInBefore()));
    window.addEventListener(sessionEnded, reload);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener(sessionEnded, reload);
    };
  }, [reload]);
  useEffect(() => {
    if (data) setSignedIn(true);
    else if (status === 401) setSignedIn(false);
  }, [data, status]);
  const state = data
    ? "signed-in"
    : status === 401
      ? returning
        ? "ended"
        : "guest"
      : returning === null
        ? "checking"
        : !returning
          ? "guest"
          : loading
            ? "checking"
            : "unreachable";
  return (
    <SessionContext.Provider value={{ data, loading, error, reload, state }}>
      {children}
    </SessionContext.Provider>
  );
}

export function useSession() {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useSession needs a SessionProvider");
  return session;
}
