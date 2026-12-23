"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { isAxiosError } from "axios";
import { useApi } from "@/hooks/useApi";
import { backendApi, errorMessage } from "@/services/api";
import type { Profile } from "@/services/types";
import ThemeToggle from "./ThemeToggle";
import LanguageControl, { useLanguage } from "@/components/providers/Language";
import CommandDeck from "./CommandDeck";
import { translateNotification } from "@/services/messages";
import { Bell } from "lucide-react";

type Notification = {
  _id: string;
  title: string;
  message: string;
  isRead: boolean;
  type?: string;
  link?: string;
  severity?: "information" | "attention";
};

export default function Navbar() {
  const { text, t, language } = useLanguage();
  const router = useRouter();
  const pathname = usePathname();

  const pageTitles: Record<string, string> = {
    "/dashboard": text("Overview", "கண்ணோட்டம்"),
    "/farms": text("Field management", "வயல் நிர்வாகம்"),
    "/monitoring": text("Field intelligence", "வயல் நுண்ணறிவு"),
    "/planning": text("Crop planning", "பயிர்த் திட்டம்"),
    "/assistant": text("Ask AgriVision", "AgriVision-ஐக் கேளுங்கள்"),
    "/support": text("Alerts and schemes", "எச்சரிக்கை, திட்டங்கள்"),
    "/marketplace": text("Market intelligence", "சந்தை நுண்ணறிவு"),
    "/auctions": text("Auctions", "ஏலங்கள்"),
    "/action-rooms": text("Collaboration", "குழுப் பணிகள்"),
    "/loans": text("Finance education", "நிதிக் கல்வி"),
    "/settings": text("Settings", "அமைப்புகள்"),
  };
  const profile = useApi<Profile>("/users/me");
  const [items, setItems] = useState<Notification[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function openNotifications() {
    setBusy(true);
    setError("");
    try {
      const { data } = await backendApi.get<{ data: Notification[] }>("/notifications");
      setItems(data.data);
    } catch (err) {
      if (isAxiosError(err) && err.response?.status === 401) router.replace("/login");
      else setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function markRead() {
    try {
      await backendApi.put("/notifications/read");
      setItems((previous) => previous?.map((item) => ({ ...item, isRead: true })) ?? null);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <header className="vision-topbar fixed top-0 right-0 z-40 flex h-16 w-full items-center justify-end gap-1 pl-16 pr-3 sm:gap-2 lg:w-[calc(100%-16rem)] lg:px-6 xl:px-10">
      <div className="mr-auto hidden min-w-0 lg:block">
        <p className="truncate font-medium text-muted-foreground">
          {pageTitles[pathname] ?? text("Workspace", "பணியிடம்")}
        </p>
      </div>
      <CommandDeck />
      <LanguageControl />
      <ThemeToggle />
      <button
        type="button"
        aria-label={text("Notifications", "அறிவிப்புகள்")}
        className="vision-notifications vision-tool"
        aria-expanded={items !== null}
        disabled={busy}
        onClick={() => (items ? setItems(null) : void openNotifications())}
      >
        <Bell size={18} aria-hidden="true" />
        <span>{busy ? text("Loading…", "ஏற்றுகிறது…") : text("Notifications", "அறிவிப்புகள்")}</span>
      </button>
      <Link href={profile.data ? "/settings" : "/login"} className="vision-tool">
        <span className="block max-w-28 truncate">{profile.data?.name ?? text("Sign in", "உள்நுழைக")}</span>
      </Link>
      {error && (
        <p role="alert" className="vision-notice-panel absolute top-17 right-4 p-4">
          {error}
        </p>
      )}
      {items && (
        <section
          aria-label={text("Notifications", "அறிவிப்புகள்")}
          className="vision-notice-panel absolute right-3 top-17 max-h-[70vh] w-[min(25rem,92vw)] overflow-auto p-5 space-y-3"
        >
          {items.length === 0 ? (
            <p>{text("No notifications yet.", "இதுவரை அறிவிப்புகள் இல்லை.")}</p>
          ) : (
            <button className="underline" onClick={markRead}>
              {text("Mark all as read", "அனைத்தையும் படித்ததாகக் குறிக்கவும்")}
            </button>
          )}
          {items.map((item) => {
            const farmPlan = item.type === "FARM_PLAN_CHANGED";
            const farmLink = farmPlan && item.link && /^\/monitoring\?farm=[a-f\d]{24}$/i.test(item.link);
            return (
              <article key={item._id} className="border-t border-border pt-2">
                <h2 className="font-semibold">
                  {farmPlan
                    ? text("Farm plan updated", "வயல் திட்டம் புதுப்பிக்கப்பட்டது")
                    : item.type === "OFFICIAL_ALERT"
                      ? text("Official alert for your district", "உங்கள் மாவட்டத்திற்கான அதிகாரப்பூர்வ எச்சரிக்கை")
                      : item.title}
                  {!item.isRead && " · " + t("newNotice")}
                </h2>
                {farmPlan && item.severity === "attention" && (
                  <p>{text("Review at your next field visit", "அடுத்த வயல் பார்வையில் ஆய்வு செய்யவும்")}</p>
                )}
                <p className="break-words">
                  {farmPlan
                    ? text(
                        "Open the farm plan to review the evidence and changed checks.",
                        "ஆதாரங்களையும் மாற்றப்பட்ட சோதனைகளையும் பார்க்க வயல் திட்டத்தைத் திறக்கவும்.",
                      )
                    : translateNotification(language, item.message)}
                </p>
                {item.type === "OFFICIAL_ALERT" && (
                  <Link href="/support#alerts" onClick={() => setItems(null)} className="underline">
                    {text("Read the official alert", "அதிகாரப்பூர்வ எச்சரிக்கையைப் படிக்கவும்")}
                  </Link>
                )}
                {farmLink && item.link && (
                  <Link href={item.link} onClick={() => setItems(null)} className="underline">
                    {text("Open farm monitoring", "வயல் கண்காணிப்பைத் திறக்கவும்")}
                  </Link>
                )}
              </article>
            );
          })}
        </section>
      )}
    </header>
  );
}
