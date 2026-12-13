"use client";

import type { ReactNode } from "react";
import { AlertCircle, LoaderCircle, Inbox, Map, Sprout, ChartNoAxesCombined, Store, Gavel, Banknote,
  Wallet, UsersRound, ShieldCheck } from "lucide-react";
import { usePathname } from "next/navigation";
import {useLanguage} from "@/components/providers/Language";
import {translateError} from "@/services/messages";

export const fieldClass =
  "w-full min-w-0 min-h-12 rounded-xl border border-input bg-card px-4 py-3 text-foreground placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-primary/20 transition-colors";

export const actionClass =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50";

const workspaceContext = {
  "/dashboard": {icon:Sprout, family:"field", label:["Start with a field", "வயலில் இருந்து தொடங்குங்கள்"],
    detail:["Choose a farm before requesting field evidence. The overview keeps recent reports alongside your own farm records.", "வயல் ஆதாரங்களைப் பெற முதலில் ஒரு வயலைத் தேர்ந்தெடுக்கவும். அண்மைய அறிக்கைகளையும் உங்கள் வயல் பதிவுகளையும் கண்ணோட்டத்தில் காணலாம்."]},
  "/farms": {icon:Map, family:"field", label:["Check the boundary", "வயல் எல்லையைச் சரிபார்க்கவும்"],
    detail:["Plot the field you manage. The drawn boundary determines the area estimate and the satellite search.", "நீங்கள் பராமரிக்கும் வயலின் எல்லையை வரையுங்கள். பரப்பளவு மதிப்பீடும் செயற்கைக்கோள் தேடலும் அந்த எல்லையைப் பயன்படுத்தும்."]},
  "/monitoring": {icon:ChartNoAxesCombined, family:"field", label:["Read dates and coverage", "தேதியையும் தரவுப் பரப்பையும் பாருங்கள்"],
    detail:["Compare the same field across dates. Check cloud cover and usable pixels before interpreting a change.", "ஒரே வயலை வெவ்வேறு தேதிகளில் ஒப்பிடுங்கள். மாற்றத்தைப் புரிந்துகொள்வதற்கு முன் மேக மூட்டத்தையும் பயன்படுத்தக்கூடிய படப்புள்ளிகளையும் சரிபார்க்கவும்."]},
  "/marketplace": {icon:Store, family:"commerce", label:["Compare like with like", "ஒத்த பொருட்களை ஒப்பிடுங்கள்"],
    detail:["Use the report date, variety and grade to compare prices. Historical arrivals measure produce brought to market.", "விலைகளை ஒப்பிட அறிக்கை நாள், ரகம், தரம் ஆகியவற்றைப் பாருங்கள். வரத்துப் பதிவுகள் சந்தைக்குக் கொண்டுவரப்பட்ட விளைபொருளின் அளவைக் காட்டுகின்றன."]},
  "/auctions": {icon:Gavel, family:"commerce", label:["Practise the auction process", "ஏல முறையைப் பயிற்சி செய்யுங்கள்"],
    detail:["Review the lot and closing time before placing a simulated bid. Bidding here creates no payment or delivery.", "மாதிரி ஏலத்தில் விலை கோருவதற்கு முன் சரக்கையும் முடிவு நேரத்தையும் பாருங்கள். இதனால் பணம் செலுத்தப்படவோ சரக்கு அனுப்பப்படவோ மாட்டாது."]},
  "/loans": {icon:Banknote, family:"ledger", label:["See what changes the budget", "வரவு செலவை மாற்றுவது எது?"],
    detail:["Change one amount at a time to see its effect on the illustrative break-even price and repayment schedule.", "கற்பனைச் செலவு ஈடு விலையும் தவணை அட்டவணையும் எப்படி மாறுகின்றன என்பதை அறிய ஒவ்வொரு தொகையாக மாற்றிப் பாருங்கள்."]},
  "/wallet": {icon:Wallet, family:"ledger", label:["Review the practice ledger", "பயிற்சிக் கணக்கேட்டைப் பாருங்கள்"],
    detail:["Entries belong to the simulated workflow. They do not represent money you can withdraw or transfer.", "இப்பதிவுகள் மாதிரிப் பயிற்சிக்கானவை. இவற்றிலிருந்து உண்மையான பணத்தை எடுக்கவோ அனுப்பவோ முடியாது."]},
  "/action-rooms": {icon:UsersRound, family:"ledger", label:["Keep decisions with their tasks", "பணிகளுடன் முடிவுகளையும் பதிவு செய்யுங்கள்"],
    detail:["Open a room to review its participants, assigned work and shared decisions.", "ஓர் அறையைத் திறந்து அதன் பங்கேற்பாளர்கள், ஒதுக்கப்பட்ட பணிகள், பகிரப்பட்ட முடிவுகள் ஆகியவற்றைப் பாருங்கள்."]},
  "/settings": {icon:ShieldCheck, family:"ledger", label:["Manage account access", "கணக்கு அணுகலை நிர்வகியுங்கள்"],
    detail:["Use Account Security to change your password or sign out of other sessions.", "கடவுச்சொல்லை மாற்றவோ பிற அமர்வுகளிலிருந்து வெளியேறவோ கணக்குப் பாதுகாப்பைப் பயன்படுத்தவும்."]},
} as const;

export function Panel({ children, treatment, id }: { children: ReactNode; treatment?: "record"|"form"|"feature"; id?:string }) {
  return (
    <section id={id} className="agri-panel vision-panel text-card-foreground p-5 md:p-7 space-y-6 scroll-mt-24" data-treatment={treatment}>
      {children}
    </section>
  );
}

export function Workspace({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const path = usePathname() as keyof typeof workspaceContext;
  const context = workspaceContext[path];
  const {text} = useLanguage();
  const Icon = context?.icon;
  return (
    <div className="vision-workspace w-full min-w-0 max-w-[1800px] mx-auto space-y-6" data-workspace-family={context?.family}>
      <header className="vision-heading">
        <div>
        <h1 className="text-3xl md:text-4xl font-bold tracking-tight text-foreground">
          {title}
        </h1>
        <p className="mt-2 max-w-3xl text-sm md:text-base text-muted-foreground">
          {description}
        </p>
        </div>
        {context && Icon && <aside className="vision-workspace-note">
          <Icon aria-hidden="true" size={24}/>
          <div>
            <p className="font-semibold">{text(context.label[0],context.label[1])}</p>
            <p className="mt-1 text-sm">{text(context.detail[0],context.detail[1])}</p>
          </div>
        </aside>}
        {actions&&<div className="vision-page-actions">{actions}</div>}
      </header>
      {children}
    </div>
  );
}

export function Message({
  error,
  loading,
  empty,
}: {
  error?: string;
  loading?: boolean;
  empty?: boolean;
}) {
  const {language,t}=useLanguage();
  if (error) {
    return (
      <div role="alert" className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
        <AlertCircle className="mt-0.5 size-5 shrink-0" />
        <p>{translateError(language,error)}</p>
      </div>
    );
  }

  if (loading) {
    return (
      <div role="status" className="flex items-center gap-3 rounded-xl bg-muted p-4 text-sm text-muted-foreground">
        <LoaderCircle aria-hidden="true" className="size-5 motion-safe:animate-spin" />
        <span>{t("loading")}</span>
      </div>
    );
  }

  if (empty) {
    return (
      <div className="rounded-xl border border-dashed border-border p-8 text-center">
        <Inbox className="mx-auto mb-3 size-8 text-muted-foreground" />
        <p className="font-medium">{t("empty")}</p>
      </div>
    );
  }

  return null;
}
