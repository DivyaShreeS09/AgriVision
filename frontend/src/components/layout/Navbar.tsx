"use client";
import Link from "next/link";
import { useState } from "react";
import { usePathname } from "next/navigation";
import { useApi } from "@/hooks/useApi";
import { backendApi, errorMessage } from "@/services/api";
import { useSession } from "@/components/providers/Session";
import ThemeToggle from "./ThemeToggle";
import LanguageControl, { useLanguage } from "@/components/providers/Language";
import CommandDeck from "./CommandDeck";
import { translateNotification } from "@/services/messages";
import { Message } from "@/components/ui/Workspace";
import { Bell, UserRound } from "lucide-react";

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
  const { data: user } = useSession();
  const notices = useApi<Notification[]>(user ? "/notifications" : null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const items = notices.data ?? [];
  const unread = items.filter((item) => !item.isRead).length;

  async function markRead() {
    try {
      await backendApi.put("/notifications/read");
      setError("");
      notices.reload();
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
      {user && (
        <button
          type="button"
          aria-label={
            unread
              ? text(`Notifications, ${unread} unread`, `அறிவிப்புகள், படிக்காதவை ${unread}`)
              : text("Notifications", "அறிவிப்புகள்")
          }
          className="vision-notifications vision-tool"
          aria-expanded={open}
          onClick={() => {
            if (!open) notices.reload();
            setOpen(!open);
          }}
        >
          <Bell size={18} aria-hidden="true" />
          <span>{text("Notifications", "அறிவிப்புகள்")}</span>
          {unread > 0 && <b aria-hidden="true">{unread}</b>}
        </button>
      )}
      <Link href={!user ? "/login" : user.demo ? "/register" : "/settings"} className="vision-tool">
        <UserRound size={18} aria-hidden="true" className="sm:hidden" />
        <span className="sr-only sm:not-sr-only sm:block sm:max-w-48 sm:truncate">
          {!user
            ? text("Sign in", "உள்நுழைக")
            : user.demo
              ? text("Create account", "கணக்கை உருவாக்கவும்")
              : user.name}
        </span>
      </Link>
      {open && user && (
        <section
          aria-label={text("Notifications", "அறிவிப்புகள்")}
          className="vision-notice-panel absolute right-3 top-17 max-h-[70vh] w-[min(25rem,92vw)] overflow-auto p-5 space-y-3"
        >
          <Message error={error || notices.error} loading={notices.loading} />
          {notices.data && !items.length && (
            <p>
              {text(
                "No notifications yet. Farm plan changes and official warnings for your district appear here.",
                "இதுவரை அறிவிப்புகள் இல்லை. வயல் திட்ட மாற்றங்களும் உங்கள் மாவட்ட அதிகாரப்பூர்வ எச்சரிக்கைகளும் இங்கே வரும்.",
              )}
            </p>
          )}
          {unread > 0 && !user.demo && (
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
                  <Link href="/support#alerts" onClick={() => setOpen(false)} className="underline">
                    {text("Read the official alert", "அதிகாரப்பூர்வ எச்சரிக்கையைப் படிக்கவும்")}
                  </Link>
                )}
                {farmLink && item.link && (
                  <Link href={item.link} onClick={() => setOpen(false)} className="underline">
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
