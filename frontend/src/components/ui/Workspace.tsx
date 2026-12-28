"use client";

import type { ReactNode } from "react";
import {
  AlertCircle,
  LoaderCircle,
  Inbox,
  Map,
  Sprout,
  ChartNoAxesCombined,
  Store,
  Gavel,
  Banknote,
  UsersRound,
  ShieldCheck,
} from "lucide-react";
import { usePathname } from "next/navigation";
import { useLanguage } from "@/components/providers/Language";
import { translateError } from "@/services/messages";

export const fieldClass = "metal-field";
export const actionClass = "metal-action";
/** Secondary controls: refresh, load more, view options. The emerald action stays reserved for the main step. */
export const quietActionClass = "metal-action metal-quiet";

const workspaceContext = {
  "/dashboard": {
    icon: Sprout,
    family: "field",
    label: ["Start with a field", "வயலில் இருந்து தொடங்குங்கள்"],
    detail: [
      "Choose a farm before requesting field evidence. The overview keeps recent reports alongside your own farm records.",
      "வயல் ஆதாரங்களைப் பெற முதலில் ஒரு வயலைத் தேர்ந்தெடுக்கவும். அண்மைய அறிக்கைகளையும் உங்கள் வயல் பதிவுகளையும் கண்ணோட்டத்தில் காணலாம்.",
    ],
  },
  "/farms": {
    icon: Map,
    family: "field",
    label: ["Check the boundary", "வயல் எல்லையைச் சரிபார்க்கவும்"],
    detail: [
      "Plot the field you manage. The drawn boundary determines the area estimate and the satellite search.",
      "நீங்கள் பராமரிக்கும் வயலின் எல்லையை வரையுங்கள். பரப்பளவு மதிப்பீடும் செயற்கைக்கோள் தேடலும் அந்த எல்லையைப் பயன்படுத்தும்.",
    ],
  },
  "/monitoring": {
    icon: ChartNoAxesCombined,
    family: "field",
    label: ["Read dates and coverage", "தேதியையும் தரவுப் பரப்பையும் பாருங்கள்"],
    detail: [
      "Compare the same field across dates. Check cloud cover and usable pixels before interpreting a change.",
      "ஒரே வயலை வெவ்வேறு தேதிகளில் ஒப்பிடுங்கள். மாற்றத்தைப் புரிந்துகொள்வதற்கு முன் மேக மூட்டத்தையும் பயன்படுத்தக்கூடிய படப்புள்ளிகளையும் சரிபார்க்கவும்.",
    ],
  },
  "/planning": {
    icon: Sprout,
    family: "field",
    label: ["Start with a soil test", "மண் பரிசோதனையுடன் தொடங்குங்கள்"],
    detail: [
      "The crop comparison improves when you add your own soil test. A high match means the climate and soil fit, not that the crop will sell.",
      "உங்கள் மண் பரிசோதனையைச் சேர்த்தால் பயிர் ஒப்பீடு மேம்படும். அதிகப் பொருத்தம் என்பது காலநிலையும் மண்ணும் பொருந்துவதைக் குறிக்கும்; விற்பனையைக் குறிக்காது.",
    ],
  },
  "/marketplace": {
    icon: Store,
    family: "commerce",
    label: ["Compare like with like", "ஒத்த பொருட்களை ஒப்பிடுங்கள்"],
    detail: [
      "Use the report date, variety and grade to compare prices. Historical arrivals measure produce brought to market.",
      "விலைகளை ஒப்பிட அறிக்கை நாள், ரகம், தரம் ஆகியவற்றைப் பாருங்கள். வரத்துப் பதிவுகள் சந்தைக்குக் கொண்டுவரப்பட்ட விளைபொருளின் அளவைக் காட்டுகின்றன.",
    ],
  },
  "/auctions": {
    icon: Gavel,
    family: "commerce",
    label: ["Practise the auction process", "ஏல முறையைப் பயிற்சி செய்யுங்கள்"],
    detail: [
      "Review the lot and closing time before placing a simulated bid. Bidding here creates no payment or delivery.",
      "மாதிரி ஏலத்தில் விலை கோருவதற்கு முன் சரக்கையும் முடிவு நேரத்தையும் பாருங்கள். இதனால் பணம் செலுத்தப்படவோ சரக்கு அனுப்பப்படவோ மாட்டாது.",
    ],
  },
  "/loans": {
    icon: Banknote,
    family: "ledger",
    label: ["See what changes the budget", "வரவு செலவை மாற்றுவது எது?"],
    detail: [
      "Change one amount at a time to see its effect on the illustrative break-even price and repayment schedule.",
      "கற்பனைச் செலவு ஈடு விலையும் தவணை அட்டவணையும் எப்படி மாறுகின்றன என்பதை அறிய ஒவ்வொரு தொகையாக மாற்றிப் பாருங்கள்.",
    ],
  },
  "/action-rooms": {
    icon: UsersRound,
    family: "ledger",
    label: ["Keep decisions with their tasks", "பணிகளுடன் முடிவுகளையும் பதிவு செய்யுங்கள்"],
    detail: [
      "Open a room to review its participants, assigned work and shared decisions.",
      "ஓர் அறையைத் திறந்து அதன் பங்கேற்பாளர்கள், ஒதுக்கப்பட்ட பணிகள், பகிரப்பட்ட முடிவுகள் ஆகியவற்றைப் பாருங்கள்.",
    ],
  },
  "/settings": {
    icon: ShieldCheck,
    family: "ledger",
    label: ["Manage account access", "கணக்கு அணுகலை நிர்வகியுங்கள்"],
    detail: [
      "Use Account Security to change your password or sign out of other sessions.",
      "கடவுச்சொல்லை மாற்றவோ பிற அமர்வுகளிலிருந்து வெளியேறவோ கணக்குப் பாதுகாப்பைப் பயன்படுத்தவும்.",
    ],
  },
} as const;

export function Panel({
  children,
  treatment,
  id,
  writes,
}: {
  children: ReactNode;
  treatment?: "record" | "form" | "feature";
  id?: string;
  /** Hidden in the read-only demo, like every element marked data-writes. */
  writes?: boolean;
}) {
  return (
    <section
      id={id}
      className="agri-panel vision-panel text-card-foreground p-5 md:p-6 space-y-5"
      data-treatment={treatment}
      data-writes={writes ? "" : undefined}
    >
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
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const path = usePathname() as keyof typeof workspaceContext;
  const context = workspaceContext[path];
  const { text } = useLanguage();
  const Icon = context?.icon;
  return (
    <div
      className="vision-workspace w-full min-w-0 max-w-[1800px] mx-auto"
      data-workspace={path.slice(1)}
      data-workspace-family={context?.family}
    >
      <header className="vision-heading">
        <div>
          <h1>{title}</h1>
          {description && <p>{description}</p>}
        </div>
        <div className="vision-heading-tools">
          {actions && <div className="vision-page-actions">{actions}</div>}
          {context && Icon && (
            <details
              className="vision-reading-note"
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.currentTarget.open = false;
                  event.currentTarget.querySelector("summary")?.focus();
                }
              }}
            >
              <summary>
                <Icon aria-hidden="true" size={17} />
                <span>{text("Reading guide", "பயன்பாட்டு வழிகாட்டி")}</span>
              </summary>
              <p>
                {description && <span className="vision-note-intro">{description}</span>}
                <strong>{text(context.label[0], context.label[1])}</strong>
                <br />
                {text(context.detail[0], context.detail[1])}
              </p>
            </details>
          )}
        </div>
      </header>
      {children}
    </div>
  );
}

export function Message({ error, loading, empty }: { error?: string; loading?: boolean; empty?: boolean }) {
  const { language, t } = useLanguage();
  if (error) {
    return (
      <div
        role="alert"
        className="flex items-start gap-3 rounded-lg border border-destructive/45 bg-destructive/8 px-4 py-3 text-destructive"
      >
        <AlertCircle className="mt-0.5 size-5 shrink-0" />
        <p>{translateError(language, error)}</p>
      </div>
    );
  }

  if (loading) {
    return (
      <div
        role="status"
        className="vision-loading flex items-center gap-3 rounded-lg border border-border px-4 py-3 text-muted-foreground"
      >
        <LoaderCircle aria-hidden="true" className="size-5 motion-safe:animate-spin" />
        <span>{t("loading")}</span>
      </div>
    );
  }

  if (empty) {
    return (
      <div className="vision-empty">
        <Inbox aria-hidden="true" />
        <p className="font-medium">{t("empty")}</p>
      </div>
    );
  }

  return null;
}
