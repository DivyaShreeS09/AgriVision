"use client";
import {useLanguage} from "@/components/providers/Language";
import { Workspace, Panel,actionClass } from "@/components/ui/Workspace";
import {ShieldCheck} from "lucide-react";
import Link from "next/link";

export default function Wallet() {
  const {t,text}=useLanguage();
  return <Workspace title={t("wallet")} description={t("walletIntro")}>
    <Panel treatment="feature">
  <div className="grid max-w-3xl gap-4 py-6 sm:grid-cols-[80px_1fr]">
    <div className="flex size-20 items-center justify-center rounded-full bg-secondary text-primary">
      <ShieldCheck size={38} aria-hidden="true"/>
    </div>
    <div>
    <h2 className="text-2xl font-semibold">
      {text("Financial services unavailable","நிதிச் சேவைகள் கிடைக்கவில்லை")}
    </h2>
    <p className="mt-4 text-muted-foreground">{t("walletLocked")}</p>
    <p className="mt-4 rounded-xl bg-muted/50 p-4 text-sm">
      {text("AgriVision’s finance tools are educational simulations.","AgriVision நிதிக் கருவிகள் கல்விக்கான மாதிரிப் பயிற்சிகள்.")}
    </p>
    <Link href="/loans" className={actionClass+" mt-4"}>{text("Open finance exercises","நிதிப் பயிற்சிகளைத் திறக்கவும்")}</Link>
    </div>
  </div>
</Panel>
  </Workspace>;
}
