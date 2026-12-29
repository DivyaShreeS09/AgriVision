"use client";
import { useState } from "react";
import { useApi } from "@/hooks/useApi";
import type { Farm } from "@/services/types";
import { useLanguage } from "@/components/providers/Language";
import { useSession } from "@/components/providers/Session";
import { Message, Panel, Workspace } from "@/components/ui/Workspace";
import WorkspaceLinks from "@/components/ui/WorkspaceLinks";
import DataTableRegion from "@/components/ui/DataTableRegion";
import OfficialAlerts from "@/components/OfficialAlerts";
import { useDay } from "@/components/FieldFindings";
type Bi = { en: string; ta: string };
type Scheme = {
  id: string;
  level: string;
  topic: string;
  name: string;
  authority: string;
  evidence: string;
  document_date: string | null;
  benefit: Bi | null;
  eligibility: Bi | null;
  limits: Bi | null;
  link: string;
  source_url: string;
};
type Source = {
  id: string;
  publisher: string;
  url: string;
  license: string;
  coverage: string;
  status: string;
  persistence: { snapshots: number; lastSuccessAt?: string };
};

/** The official English name stays beside each, because the portals use it. */
const tamilSchemes: Record<string, string> = {
  "pm-kisan": "பிரதம மந்திரி கிசான் சம்மான் நிதி",
  pmfby: "பிரதம மந்திரி பயிர்க் காப்பீட்டுத் திட்டம்",
  pdmc: "ஒரு துளி நீரில் அதிகப் பயிர்: நுண்ணீர்ப் பாசனம்",
  "tn-solar-pump": "முதலமைச்சரின் சூரிய சக்தி பம்புசெட் திட்டம்",
  "tn-electric-motor": "மானியத்துடன் மின்மோட்டார் பம்புசெட்",
  kcc: "கிசான் கடன் அட்டை",
  "farm-machinery": "வேளாண் இயந்திரமயமாக்கலுக்கான நேரடி மானியம்",
  "soil-health-card": "மண் வள அட்டை",
  "tn-agrisnet": "தமிழ்நாடு வேளாண் திட்டப் பட்டியலும் பதிவும்",
};

export default function Support() {
  const day = useDay();
  const { text, language } = useLanguage(),
    farms = useApi<Farm[]>(useSession().data?.role === "farmer" ? "/farms" : null),
    schemes = useApi<{ verified_on: string; schemes: Scheme[] }>("/planning/schemes"),
    sources = useApi<Source[]>("/intelligence/sources"),
    [topic, setTopic] = useState("");
  const topics: Record<string, string> = {
    income: text("Income support", "வருமான உதவி"),
    insurance: text("Crop insurance", "பயிர்க் காப்பீடு"),
    irrigation: text("Irrigation and pumps", "பாசனமும் பம்புகளும்"),
    credit: text("Farm credit", "வேளாண் கடன்"),
    machinery: text("Machinery", "இயந்திரங்கள்"),
    soil: text("Soil testing", "மண் பரிசோதனை"),
    directory: text("Scheme lists", "திட்டப் பட்டியல்கள்"),
  };
  const date = (v?: string) =>
    v
      ? new Intl.DateTimeFormat(language === "ta" ? "ta-IN" : "en-IN", {
          dateStyle: "medium",
          timeStyle: "short",
          timeZone: "Asia/Kolkata",
        }).format(new Date(v))
      : text("Never on this server", "இந்தச் சேவையகத்தில் இல்லை");
  const farm = farms.data?.find((f) => f.district) ?? farms.data?.[0];
  return (
    <Workspace
      title={text("Alerts and government support", "எச்சரிக்கைகளும் அரசு உதவியும்")}
      description={text(
        "Official warnings and published scheme rules, each with its source and the date it was checked.",
        "அதிகாரப்பூர்வ எச்சரிக்கைகளும் வெளியிடப்பட்ட திட்ட விதிகளும்; ஒவ்வொன்றுக்கும் மூலமும் சரிபார்த்த தேதியும் உண்டு.",
      )}
    >
      <WorkspaceLinks
        label={text("Support sections", "உதவிப் பகுதிகள்")}
        links={[
          ["alerts", text("Official alerts", "எச்சரிக்கைகள்")],
          ["schemes", text("Schemes", "திட்டங்கள்")],
          ["sources", text("Data sources", "தரவு மூலங்கள்")],
        ]}
      />
      <Panel id="alerts">
        <h2 className="vision-display">{text("Official alerts", "அதிகாரப்பூர்வ எச்சரிக்கைகள்")}</h2>
        {!farms.loading && <OfficialAlerts farmId={farm?._id} />}
      </Panel>
      <Panel id="schemes">
        <div>
          <h2 className="vision-display">{text("Government schemes", "அரசுத் திட்டங்கள்")}</h2>
          <p className="text-muted-foreground">
            {text(
              "A guide to published rules, not a decision on your eligibility. The department or bank decides.",
              "இது வெளியிடப்பட்ட விதிகளின் வழிகாட்டி; உங்கள் தகுதி பற்றிய முடிவு அல்ல. துறை அல்லது வங்கியே முடிவு செய்யும்.",
            )}
          </p>
        </div>
        <Message error={schemes.error} loading={schemes.loading} />
        {schemes.data && (
          <>
            <div
              role="group"
              aria-label={text("Filter by topic", "தலைப்பின்படி வடிகட்டவும்")}
              className="vision-chips"
            >
              <button type="button" aria-pressed={!topic} onClick={() => setTopic("")}>
                {text("All", "அனைத்தும்")}
              </button>
              {[...new Set(schemes.data.schemes.map((s) => s.topic))].map((k) => (
                <button key={k} type="button" aria-pressed={topic === k} onClick={() => setTopic(k)}>
                  {topics[k]}
                </button>
              ))}
            </div>
            <div className="vision-schemes">
              {schemes.data.schemes
                .filter((s) => !topic || s.topic === topic)
                .map((s) => (
                  <article key={s.id}>
                    <p className="vision-scheme-tag">
                      {topics[s.topic]} ·{" "}
                      {s.level === "state" ? text("Tamil Nadu", "தமிழ்நாடு") : text("National", "தேசிய அளவு")}
                    </p>
                    <h3>
                      {language === "ta" && tamilSchemes[s.id] ? (
                        <>
                          {tamilSchemes[s.id]}
                          <span lang="en" className="block text-sm font-normal">
                            {s.name}
                          </span>
                        </>
                      ) : (
                        s.name
                      )}
                    </h3>
                    {s.benefit ? (
                      <>
                        <p className="vision-scheme-benefit">
                          <span className="sr-only">{text("What it offers", "என்ன கிடைக்கும்")}: </span>
                          {s.benefit[language]}
                        </p>
                        <details>
                          <summary>{text("Who can apply, and limits", "யார் விண்ணப்பிக்கலாம், வரம்புகள்")}</summary>
                          <dl>
                            <dt>{text("Who it is for", "யாருக்கு")}</dt>
                            <dd>{s.eligibility![language]}</dd>
                            <dt>{text("Check first", "முதலில் உறுதி செய்க")}</dt>
                            <dd>{s.limits![language]}</dd>
                          </dl>
                        </details>
                      </>
                    ) : (
                      <p>
                        {text(
                          "Link only. We have not checked the rules on this site.",
                          "இணைப்பு மட்டும். இத்தளத்தின் விதிகளை நாங்கள் சரிபார்க்கவில்லை.",
                        )}
                      </p>
                    )}
                    <p lang="en" className="text-sm text-muted-foreground">
                      {s.authority}
                    </p>
                    <p className="vision-scheme-links">
                      <a href={s.link} target="_blank" rel="noopener noreferrer">
                        {text("Official site", "அதிகாரப்பூர்வ தளம்")}
                      </a>
                      {s.source_url !== s.link && (
                        <a href={s.source_url} target="_blank" rel="noopener noreferrer">
                          {text("Rules we read", "படித்த விதிகள்")}
                          {s.document_date ? " (" + day(s.document_date) + ")" : ""}
                        </a>
                      )}
                    </p>
                  </article>
                ))}
            </div>
            <p className="text-xs text-muted-foreground">
              {text("Checked on", "சரிபார்த்த தேதி")} {day(schemes.data.verified_on)}.{" "}
              {text(
                "Scheme rules change; confirm on the official site before you apply or spend.",
                "திட்ட விதிகள் மாறும்; விண்ணப்பிக்கும் அல்லது செலவிடும் முன் அதிகாரப்பூர்வ தளத்தில் உறுதி செய்யவும்.",
              )}
            </p>
          </>
        )}
      </Panel>
      <Panel id="sources">
        <div>
          <h2 className="vision-display">{text("Where the data comes from", "தரவு எங்கிருந்து வருகிறது")}</h2>
          <p className="text-muted-foreground">
            {text(
              "Every outside source this app uses, its terms, and when this server last received data from it.",
              "இச்செயலி பயன்படுத்தும் வெளி மூலங்கள், அவற்றின் விதிமுறைகள், கடைசியாகத் தரவு பெற்ற நேரம்.",
            )}
          </p>
        </div>
        <Message error={sources.error} loading={sources.loading} />
        {sources.data && (
          <details>
            <summary>
              {text(
                `Show all ${sources.data.length} sources`,
                `அனைத்து ${sources.data.length} மூலங்களையும் காட்டவும்`,
              )}
            </summary>
            <DataTableRegion label={text("Data sources", "தரவு மூலங்கள்")}>
              <table className="w-full text-left text-sm" lang="en">
                <thead>
                  <tr>
                    {[
                      text("Source", "மூலம்"),
                      text("Covers", "உள்ளடக்கம்"),
                      text("Terms", "விதிமுறை"),
                      text("Last received", "கடைசியாகப் பெற்றது"),
                    ].map((h) => (
                      <th key={h} scope="col" lang={language}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {sources.data.map((s) => (
                    <tr key={s.id}>
                      <th scope="row">
                        <a className="underline" href={s.url} target="_blank" rel="noopener noreferrer">
                          {s.publisher}
                        </a>
                      </th>
                      <td>{s.coverage}</td>
                      <td>{s.license}</td>
                      <td lang={language}>{date(s.persistence.lastSuccessAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </DataTableRegion>
          </details>
        )}
      </Panel>
    </Workspace>
  );
}
