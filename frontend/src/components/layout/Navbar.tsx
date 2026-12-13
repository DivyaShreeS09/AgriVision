"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter,usePathname } from "next/navigation";
import { isAxiosError } from "axios";
import { useApi } from "@/hooks/useApi";
import { backendApi, errorMessage } from "@/services/api";
import type { Profile } from "@/services/types";
import ThemeToggle from "./ThemeToggle";
import LanguageControl,{useLanguage} from "@/components/providers/Language";
import {translateNotification} from "@/services/messages";

type Notification = {
  _id:string; title:string; message:string; isRead:boolean; type?:string;
  link?:string; severity?:"information"|"attention";
};

export default function Navbar() {
  const {text,t,language}=useLanguage();
  const router = useRouter();
const pathname = usePathname();

const pageTitles:Record<string,string> = {
  "/dashboard":text("Overview","கண்ணோட்டம்"),
  "/farms":text("Field management","வயல் நிர்வாகம்"),
  "/monitoring":text("Field intelligence","வயல் நுண்ணறிவு"),
  "/marketplace":text("Market intelligence","சந்தை நுண்ணறிவு"),
  "/auctions":text("Auctions","ஏலங்கள்"),
  "/action-rooms":text("Collaboration","குழுப் பணிகள்"),
  "/loans":text("Finance education","நிதிக் கல்வி"),
  "/wallet":text("Wallet","பணப்பை"),
  "/settings":text("Settings","அமைப்புகள்")
};
  const profile = useApi<Profile>("/users/me");
  const [items, setItems] = useState<Notification[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function openNotifications() {
    setBusy(true);
    setError("");
    try {
      const { data } = await backendApi.get<{data: Notification[]}>("/notifications");
      setItems(data.data);
    } catch (err) {
      if (isAxiosError(err) && err.response?.status === 401) router.replace("/login");
      else setError(errorMessage(err));
    } finally { setBusy(false); }
  }

  async function markRead() {
    try {
      await backendApi.put("/notifications/read");
      setItems(previous => previous?.map(item => ({...item, isRead: true})) ?? null);
    } catch (err) { setError(errorMessage(err)); }
  }

  return <header className="bg-card border-b border-border fixed top-0 right-0 z-40 flex h-16 w-full items-center justify-end gap-2 pl-16 pr-3 lg:w-[calc(100%-18rem)] lg:gap-4 lg:pl-4">
    <div className="mr-auto hidden min-w-0 lg:block">
  <p className="truncate text-xs text-muted-foreground">AgriVision</p>
  <p className="truncate text-sm font-semibold">
    {pageTitles[pathname]??text("Workspace","பணியிடம்")}
  </p>
</div>
<LanguageControl />
    <ThemeToggle />
    <button type="button" aria-label={text("Notifications","அறிவிப்புகள்")} className="rounded-xl bg-muted px-2 py-2 text-sm font-medium sm:px-4" aria-expanded={items !== null} disabled={busy} onClick={() => items ? setItems(null) : void openNotifications()}>{busy ? text("Loading…","ஏற்றுகிறது…") : text("Notifications","அறிவிப்புகள்")}</button>
    <Link href={profile.data ? "/settings" : "/login"} className="min-w-0 max-w-32 truncate rounded-lg px-2 py-2 text-sm font-semibold hover:bg-muted">{profile.data?.name ?? text("Sign in","உள்நுழைக")}</Link>
    {error && <p role="alert" className="absolute top-16 right-4 bg-card p-4">{error}</p>}
    {items && <section aria-label={text("Notifications","அறிவிப்புகள்")} className="absolute right-3 top-16 max-h-96 w-[min(24rem,90vw)] overflow-auto rounded-2xl border border-border bg-card p-4 shadow-lg space-y-3">
      {items.length === 0 ? <p>{text("No notifications yet.","இதுவரை அறிவிப்புகள் இல்லை.")}</p> : <button className="underline" onClick={markRead}>{text("Mark all as read","அனைத்தையும் படித்ததாகக் குறிக்கவும்")}</button>}
      {items.map(item => {
        const farmPlan=item.type==="FARM_PLAN_CHANGED";
        const farmLink=farmPlan&&item.link&&/^\/monitoring\?farm=[a-f\d]{24}$/i.test(item.link);
        return <article key={item._id} className="border-t border-border pt-2">
          <h2 className="font-semibold">{farmPlan?text("Farm plan updated","வயல் திட்டம் புதுப்பிக்கப்பட்டது"):item.title}
            {!item.isRead && " · "+t("newNotice")}</h2>
          {farmPlan&&item.severity==="attention"&&<p>{text("Review at your next field visit","அடுத்த வயல் பார்வையில் ஆய்வு செய்யவும்")}</p>}
          <p className="break-words">{farmPlan
            ?text("Open the farm plan to review the evidence and changed checks.","ஆதாரங்களையும் மாற்றப்பட்ட சோதனைகளையும் பார்க்க வயல் திட்டத்தைத் திறக்கவும்.")
            :translateNotification(language,item.message)}</p>
          {farmLink&&item.link&&<Link href={item.link} onClick={()=>setItems(null)} className="underline">
            {text("Open farm monitoring","வயல் கண்காணிப்பைத் திறக்கவும்")}
          </Link>}
        </article>;
      })}
    </section>}
  </header>;
}

