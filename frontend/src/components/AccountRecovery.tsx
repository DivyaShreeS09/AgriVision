"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { isAxiosError } from "axios";
import { backendApi } from "@/services/api";
import {useLanguage} from "@/components/providers/Language";
import {AccountShell} from "@/components/AccountEntry";
import {fieldClass,actionClass} from "@/components/ui/Workspace";
import type {MessageKey} from "@/services/messages";
import PasswordField from "@/components/ui/PasswordField";

type Mode = "verify" | "forgot" | "reset";

const config = {
  verify: {
    title: "verifyTitle",
    description: "verifyDescription",
    button: "verifyButton",
    success: "verifyDone"
  },
  forgot: {
    title: "forgotTitle",
    description: "forgotDescription",
    button: "forgotButton",
    success: "verificationSent"
  },
  reset: {
    title: "resetTitle",
    description: "resetDescription",
    button: "resetButton",
    success: "resetDone"
  }
} as const;

export default function AccountRecovery({
  mode
}: {
  mode: Mode;
}) {
  const {t,text}=useLanguage();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey>();
  const [success, setSuccess] = useState(false);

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

    const token = new URLSearchParams(
      window.location.hash.slice(1)
    ).get("token");

    if (
      mode !== "forgot" &&
      (!token || !/^[a-f0-9]{64}$/.test(token))
    ) {
      setError("invalidRecovery");
      return;
    }

    setBusy(true);

    try {
      const endpoint = {
        verify: "/users/verify-email",
        forgot: "/users/forgot-password",
        reset: "/users/reset-password"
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
        window.history.replaceState(
          null,
          "",
          window.location.pathname
        );
      }

      if (mode === "reset") {
        setPassword("");
        setConfirmation("");
      }
    } catch (err) {
      const status=isAxiosError(err)?err.response?.status:undefined;
      setError(status===429?"throttled":
        status===400 ? (mode==="forgot"?"invalidInput":"invalidRecovery") :
        !status||status>=500?"unavailable":"requestFailed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AccountShell>
      <div className="vision-account-layout grid gap-8 py-8 sm:py-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <section className="vision-signin mx-auto w-full max-w-xl self-start p-5 sm:p-8 space-y-5">

        <header>
          <h1 className="text-3xl font-black">
            {t(settings.title)}
          </h1>

          <p className="text-sm text-muted-foreground mt-2">
            {t(settings.description)}
          </p>
        </header>

        {error && (
          <p role="alert" className="rounded-xl bg-red-500/10 p-4 text-sm text-red-600">
            {t(error)}
          </p>
        )}

        {success ? (
          <p role="status" className="rounded-xl bg-emerald-500/10 p-4 text-sm text-emerald-600">
            {t(settings.success)}
          </p>
        ) : (
          <form onSubmit={submit} aria-busy={busy} className="space-y-5">
            {mode === "forgot" && (
              <label className="block space-y-2">
                <span className="text-sm font-semibold">
                  {t("email")}
                </span>

                <input
                  className={fieldClass}
                  type="email"
                  autoComplete="email"
                  name="email"
                  required
                />
              </label>
            )}

            {mode === "reset" && (
              <>
                <p id="reset-password-help" className="text-sm text-muted-foreground">{t("passwordLength")}</p>
                <PasswordField label={t("newPassword")} name="password" autoComplete="new-password"
                  minLength={12} maxLength={72} value={password} aria-describedby="reset-password-help"
                  onChange={e => setPassword(e.target.value)} required/>
                <PasswordField label={t("confirmPassword")} name="confirmation" autoComplete="new-password"
                  minLength={12} maxLength={72} value={confirmation}
                  onChange={e => setConfirmation(e.target.value)} required/>
              </>
            )}

            <button
              type="submit"
              disabled={busy}
              className={actionClass+" w-full"}
            >
              {t(busy?"submitting":settings.button)}
            </button>
          </form>
        )}

        <Link
          href="/login"
          className="block text-center text-sm font-semibold text-primary"
        >
          {t("signIn")}
        </Link>
      </section>
      <aside className="vision-account-photo hidden items-end p-9 text-white lg:flex">
        <Link href="/#photo-credits" className="vision-photo-caption">{text("Rice fields, Nagercoil","நெல் வயல்கள், நாகர்கோவில்")}</Link>
      </aside>
      </div>
    </AccountShell>
  );
}
