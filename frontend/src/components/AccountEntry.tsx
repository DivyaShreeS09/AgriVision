"use client";

import type {ReactNode,FormEvent} from "react";
import {useState} from "react";
import {useRouter} from "next/navigation";
import Link from "next/link";
import {isAxiosError} from "axios";
import {LandPlot,ShoppingBasket,Calculator} from "lucide-react";
import ThemeToggle from "@/components/layout/ThemeToggle";
import LanguageControl,{useLanguage} from "@/components/providers/Language";
import {actionClass,fieldClass} from "@/components/ui/Workspace";
import {backendApi} from "@/services/api";
import type {MessageKey} from "@/services/messages";
import Brand from "@/components/ui/Brand";
import PasswordField from "@/components/ui/PasswordField";

const topics=[
  {title:"fieldHeading",detail:"fieldDetail",icon:LandPlot},
  {title:"marketHeading",detail:"marketDetail",icon:ShoppingBasket},
  {title:"financeHeading",detail:"financeDetail",icon:Calculator},
] as const;

export function AccountShell({children}:{children:ReactNode}) {
  const {text}=useLanguage();
  return <div className="vision-account mx-auto max-w-7xl px-5 pb-10 sm:px-9">
    <header className="flex min-h-20 flex-wrap items-center justify-between gap-3 border-b border-border">
      <Brand/>
      <div className="flex items-center gap-2">
        <Link href="/" className="vision-account-home">{text("Explore AgriVision","AgriVision ஐப் பற்றி அறியுங்கள்")}</Link>
        <LanguageControl/><ThemeToggle/>
      </div>
    </header>
    {children}
  </div>;
}

function Topics() {
  const {t}=useLanguage();
  return <dl className="divide-y divide-white/25">
    {topics.map(({title,detail,icon:Icon})=><div key={title} className="grid grid-cols-[1.75rem_1fr] gap-x-3 py-5">
      <Icon aria-hidden="true" className="row-span-2 mt-1 text-green-200" size={21}/>
      <dt className="font-semibold">{t(title)}</dt>
      <dd className="mt-1 text-sm leading-relaxed text-green-50">{t(detail)}</dd>
    </div>)}
  </dl>;
}

export function Landing() {
  const {t}=useLanguage();
  return <AccountShell>
    <div className="grid items-stretch lg:grid-cols-[1.1fr_1fr]">
      <section className="flex flex-col justify-center py-14 pr-5 sm:py-24 lg:pr-14">
        <h1 className="max-w-lg text-4xl font-bold leading-tight tracking-tight sm:text-6xl">{t("welcomeTitle")}</h1>
        <p className="mt-6 max-w-md text-lg leading-relaxed text-muted-foreground">{t("welcomeIntro")}</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/login" className={actionClass}>{t("signIn")}</Link>
          <Link href="/register" className="inline-flex min-h-12 items-center rounded-xl border border-border bg-card px-5 font-semibold">{t("createAccount")}</Link>
        </div>
      </section>
      <section className="flex flex-col justify-center border-l-4 border-amber-300 bg-[#173e2c] px-6 py-7 text-white sm:p-10 lg:my-9"><Topics/></section>
    </div>
  </AccountShell>;
}

export default function AccountEntry({register=false}:{register?:boolean}) {
  const router=useRouter();
  const {t}=useLanguage();
  const [error,setError]=useState<MessageKey>();
  const [busy,setBusy]=useState(false);
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields=new FormData(event.currentTarget);
    setError(undefined);
    if(register&&new TextEncoder().encode(String(fields.get("password"))).length>72) {
      setError("passwordTooLong");
      return;
    }
    setBusy(true);
    try {
      const payload={email:fields.get("email"),password:fields.get("password"),
        ...(register?{name:fields.get("name"),role:fields.get("role")}:{})};
      await backendApi.post(register?"/users/register":"/users/login",payload);
      router.replace("/dashboard");
    } catch (err) {
      const status=isAxiosError(err)?err.response?.status:undefined;
      setError(status===401?"invalidCredentials":status===409?"registerFailed":status===400?"invalidInput":
        status===429?"throttled":!status||status>=500?"unavailable":"requestFailed");
    } finally {
      setBusy(false);
    }
  }
  return <AccountShell>
    <div className="vision-account-layout grid gap-8 py-8 sm:py-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <section className="vision-signin mx-auto w-full max-w-xl p-5 sm:p-8">
        <h1 className="text-3xl font-bold tracking-tight">{t(register?"registerTitle":"signIn")}</h1>
        {error&&<p role="alert" className="mt-4 rounded-lg border border-destructive/40 p-3 text-destructive">{t(error)}</p>}
        <form onSubmit={submit} aria-busy={busy} className="mt-5 space-y-4">
          {register&&<label className="block space-y-1">{t("fullName")}
            <input type="text" autoComplete="name" name="name" className={fieldClass} minLength={2} maxLength={100} required/>
          </label>}
          <label className="block space-y-1">{t("email")}
            <input type="email" name="email" autoComplete="email" maxLength={254} className={fieldClass} required/>
          </label>
          <PasswordField label={t("password")} name="password" autoComplete={register?"new-password":"current-password"}
            minLength={register?12:undefined} maxLength={register?72:undefined} aria-describedby={register?"password-help":undefined} required/>
          {register
            ? <><p id="password-help" className="text-sm text-muted-foreground">{t("passwordLength")}</p>
              <fieldset className="space-y-2">
                <legend className="mb-2 font-medium">{t("accountType")}</legend>
                {(["farmer","trader"] as const).map(role=><label key={role} className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3 focus-within:ring-2 focus-within:ring-primary">
                  <input name="role" type="radio" value={role} defaultChecked={role==="farmer"} className="mt-1 accent-primary"/>
                  <span><strong>{t(role)}</strong><span className="block text-sm text-muted-foreground">{t(role==="farmer"?"farmerAccess":"traderAccess")}</span></span>
                </label>)}
              </fieldset></>
            : <Link href="/forgot-password" className="inline-block py-1 text-primary underline">{t("forgotLink")}</Link>}
          <button type="submit" disabled={busy} className={actionClass+" w-full"}>{t(busy?"submitting":register?"createAccount":"signIn")}</button>
        </form>
        <p className="mt-6 border-t border-border pt-4 text-sm">
          {t(register?"loginPrompt":"registerPrompt")}{" "}
          <Link className="font-semibold text-primary underline" href={register?"/login":"/register"}>{t(register?"signIn":"createAccount")}</Link>
        </p>
      </section>
      <aside className="vision-account-photo hidden p-9 text-white lg:flex lg:flex-col lg:justify-end">
        <Topics/>
      </aside>
    </div>
  </AccountShell>;
}
