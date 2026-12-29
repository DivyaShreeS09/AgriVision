"use client";
import { BrandLogo } from "@/components/ui/Brand";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { isAxiosError } from "axios";
import { backendApi } from "@/services/api";
import { useLanguage } from "@/components/providers/Language";
import { AccountShell } from "@/components/AccountEntry";
import { fieldClass, actionClass } from "@/components/ui/Workspace";
import type { MessageKey } from "@/services/messages";
import PasswordField from "@/components/ui/PasswordField";
import ExploreDemo from "@/components/ExploreDemo";

type Mode = "verify" | "forgot" | "reset";

const config = {
  verify: {
    title: "verifyTitle",
    description: "verifyDescription",
    button: "verifyButton",
    success: "verifyDone",
  },
  forgot: {
    title: "forgotTitle",
    description: "forgotDescription",
    button: "forgotButton",
    success: "verificationSent",
  },
  reset: {
    title: "resetTitle",
    description: "resetDescription",
    button: "resetButton",
    success: "resetDone",
  },
} as const;

export default function AccountRecovery({ mode }: { mode: Mode }) {
  const { t, text } = useLanguage();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey>();
  const [success, setSuccess] = useState(false);

  // Known before anyone types an address: a site without a mail service must not look as if it could send one.
  const [email, setEmail] = useState<"checking" | "on" | "off" | "unknown">(
    mode === "forgot" ? "checking" : "on",
  );
  useEffect(() => {
    if (mode !== "forgot") return;
    const controller = new AbortController();
    backendApi
      .get<{ account_email?: boolean }>("/health", { signal: controller.signal })
      .then(({ data }) => setEmail(data.account_email === false ? "off" : "on"))
      .catch(() => {
        if (!controller.signal.aborted) setEmail("unknown");
      });
    return () => controller.abort();
  }, [mode]);

  const settings = config[mode];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setError(undefined);
    setSuccess(false);

    if (mode === "reset" && password !== confirmation) {
      setError("passwordMismatch");
      return;
    }
    if (mode === "reset" && new TextEncoder().encode(password).length > 72) {
      setError("passwordTooLong");
      return;
    }

    const token = new URLSearchParams(window.location.hash.slice(1)).get("token");

    if (mode !== "forgot" && (!token || !/^[a-f0-9]{64}$/.test(token))) {
      setError("invalidRecovery");
      return;
    }

    setBusy(true);

    try {
      const endpoint = {
        verify: "/users/verify-email",
        forgot: "/users/forgot-password",
        reset: "/users/reset-password",
      }[mode];

      const body =
        mode === "forgot"
          ? { email: String(new FormData(event.currentTarget).get("email") ?? "").trim() }
          : mode === "reset"
            ? { token, password }
            : { token };

      await backendApi.post(endpoint, body);
      setSuccess(true);

      if (mode !== "forgot") {
        window.history.replaceState(null, "", window.location.pathname);
      }

      if (mode === "reset") {
        setPassword("");
        setConfirmation("");
      }
    } catch (err) {
      const status = isAxiosError(err) ? err.response?.status : undefined;
      setError(
        status === 429
          ? "throttled"
          : status === 400
            ? mode === "forgot"
              ? "invalidInput"
              : "invalidRecovery"
            : !status || status >= 500
              ? mode === "forgot" &&
                isAxiosError(err) &&
                err.response?.data?.message === "Email delivery unavailable"
                ? "emailOff"
                : "unavailable"
              : "requestFailed",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <AccountShell>
      <div className="vision-account-layout">
        <section className="vision-signin space-y-5">
          <header>
            <h1>{t(settings.title)}</h1>

            <p className="text-muted-foreground mt-2">{t(settings.description)}</p>
          </header>

          {error && (
            <p
              role="alert"
              className="rounded-lg border border-destructive/45 bg-destructive/8 px-4 py-3 text-destructive"
            >
              {t(error)}
            </p>
          )}

          {email === "checking" ? (
            <p role="status">
              {text("Checking whether recovery is available…", "கணக்கை மீட்க முடியுமா எனச் சரிபார்க்கிறது…")}
            </p>
          ) : email !== "on" ? (
            <>
              <p role="status" className="rounded-lg border border-border px-4 py-3">
                {email === "off"
                  ? t("emailOff")
                  : text(
                      "Account recovery cannot be reached right now. Reload the page to try again.",
                      "கணக்கு மீட்பு வசதியை இப்போது அணுக முடியவில்லை. பக்கத்தை மீண்டும் ஏற்றி முயலவும்.",
                    )}
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <ExploreDemo />
                <Link href="/register" className="vision-text-action">
                  {t("createAccount")}
                </Link>
              </div>
            </>
          ) : success ? (
            <p
              role="status"
              className="rounded-lg border border-primary/45 bg-primary/8 px-4 py-3 text-primary"
            >
              {t(settings.success)}
            </p>
          ) : (
            <form onSubmit={submit} aria-busy={busy} className="space-y-5">
              {mode === "forgot" && (
                <label className="block space-y-2">
                  <span>{t("email")}</span>

                  <input className={fieldClass} type="email" autoComplete="email" name="email" required />
                </label>
              )}

              {mode === "reset" && (
                <>
                  <p id="reset-password-help" className="text-sm text-muted-foreground">
                    {t("passwordLength")}
                  </p>
                  <PasswordField
                    label={t("newPassword")}
                    name="password"
                    autoComplete="new-password"
                    minLength={12}
                    maxLength={72}
                    value={password}
                    aria-describedby="reset-password-help"
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                  <PasswordField
                    label={t("confirmPassword")}
                    name="confirmation"
                    autoComplete="new-password"
                    minLength={12}
                    maxLength={72}
                    value={confirmation}
                    onChange={(e) => setConfirmation(e.target.value)}
                    required
                  />
                </>
              )}

              <button type="submit" disabled={busy} className={actionClass + " w-full"}>
                {t(busy ? "submitting" : settings.button)}
              </button>
            </form>
          )}

          <Link href="/login" className="vision-text-action">
            {t("signIn")}
          </Link>
        </section>
        <aside
          className="vision-account-context vision-account-recovery-note hidden lg:flex lg:flex-col lg:justify-end"
          data-scene="recovery"
        >
          <BrandLogo onDark />
          <p>
            {text(
              "Keep access to your field records secure. Recovery and verification use the email address registered to your account.",
              "உங்கள் வயல் பதிவுகளின் அணுகலைப் பாதுகாப்பாக வைத்திருங்கள். கணக்கு மீட்பும் உறுதிப்படுத்தலும் பதிவுசெய்த மின்னஞ்சல் முகவரியைப் பயன்படுத்தும்.",
            )}
          </p>
        </aside>
      </div>
    </AccountShell>
  );
}
