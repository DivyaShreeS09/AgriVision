"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Compass } from "lucide-react";
import { backendApi, errorMessage, failureStatus } from "@/services/api";
import { useLanguage } from "@/components/providers/Language";
import { quietActionClass } from "@/components/ui/Workspace";

/** Opens the shared read-only sample account. Someone already signed in keeps their own account. */
export default function ExploreDemo({
  className = quietActionClass,
  to = "/dashboard",
  onOpened,
}: {
  className?: string;
  to?: string;
  onOpened?: () => void;
}) {
  const { text } = useLanguage();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function open() {
    setBusy(true);
    setError("");
    try {
      await backendApi.post("/users/demo");
    } catch (reason) {
      if (failureStatus(reason) !== 409) {
        setError(errorMessage(reason));
        setBusy(false);
        return;
      }
    }
    onOpened?.();
    router.push(to);
  }
  return (
    <>
      <button type="button" className={className} disabled={busy} onClick={open}>
        <Compass size={18} aria-hidden="true" />
        {busy ? text("Opening demo…", "மாதிரி திறக்கிறது…") : text("Explore demo", "மாதிரியைப் பாருங்கள்")}
      </button>
      {error && (
        <p role="alert" className="basis-full text-sm">
          {error}
        </p>
      )}
    </>
  );
}
