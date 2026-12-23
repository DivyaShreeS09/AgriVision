"use client";
import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { useApi } from "@/hooks/useApi";
import { useLanguage } from "@/components/providers/Language";
import { Message } from "@/components/ui/Workspace";
type Alert = {
  id: string;
  event: string;
  severity: string;
  starts_at: string;
  expires_at: string;
  message: string;
  issuer: string;
  relevance: string;
  districts: string[];
  source_url: string;
};
type Feed = {
  status: string;
  district: string | null;
  retrieved_at?: string;
  alerts: Alert[];
  source_url: string;
};

export default function OfficialAlerts({ farmId, compact }: { farmId?: string; compact?: boolean }) {
  const { text, language } = useLanguage(),
    feed = useApi<Feed>("/planning/alerts" + (farmId ? "?farmId=" + farmId : ""));
  const time = (v: string) =>
    new Intl.DateTimeFormat(language === "ta" ? "ta-IN" : "en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Kolkata",
    }).format(new Date(v));
  const place: Record<string, string> = {
    your_district: text("Your district", "உங்கள் மாவட்டம்"),
    state: text("Tamil Nadu", "தமிழ்நாடு"),
    other_district: text("Other districts", "பிற மாவட்டங்கள்"),
  };
  if (compact) {
    const first = feed.data?.alerts.find((a) => a.relevance !== "other_district");
    return first ? (
      <Link
        href={"/support?alert=" + first.id}
        className="vision-alert-strip"
        data-severity={first.severity.toLowerCase()}
      >
        <TriangleAlert size={20} aria-hidden="true" />
        <span>
          <strong>
            {text("Official alert", "அதிகாரப்பூர்வ எச்சரிக்கை")} · {place[first.relevance]}
          </strong>{" "}
          {first.message.slice(0, 180)}
          {first.message.length > 180 ? "…" : ""}{" "}
          <em>
            {text("Valid until", "செல்லுபடியாகும் வரை")} {time(first.expires_at)}
          </em>
        </span>
      </Link>
    ) : null;
  }
  return (
    <div className="space-y-4">
      <Message error={feed.error} loading={feed.loading} />
      {feed.data?.status === "unavailable" && (
        <p role="alert" className="vision-alert-state" data-state="unavailable">
          {text(
            "The national alert service could not be reached. Check local radio, the district office or the SACHET site.",
            "தேசிய எச்சரிக்கைச் சேவையை அணுக முடியவில்லை. உள்ளூர் வானொலி, மாவட்ட அலுவலகம் அல்லது SACHET தளத்தைப் பார்க்கவும்.",
          )}
        </p>
      )}
      {feed.data?.status !== "unavailable" && feed.data?.alerts.length === 0 && (
        <p className="vision-alert-state">
          {text(
            "No active official alert for Tamil Nadu in the national feed.",
            "தேசிய எச்சரிக்கைத் தளத்தில் தமிழ்நாட்டுக்கு நடப்பு எச்சரிக்கை இல்லை.",
          )}
        </p>
      )}
      {feed.data?.alerts.map((a) => (
        <article
          key={a.id}
          id={"alert-" + a.id}
          className="vision-alert"
          data-severity={a.severity.toLowerCase()}
        >
          <h3>
            <TriangleAlert size={20} aria-hidden="true" />
            {a.event}
          </h3>
          <p className="vision-alert-tags">
            <span className="vision-tag" data-tone="soon">
              {a.severity}
            </span>{" "}
            <span className="vision-tag">{place[a.relevance]}</span>
          </p>
          <p>{a.message}</p>
          <p className="text-sm text-muted-foreground">
            <strong>
              {text("Valid until", "செல்லுபடியாகும் வரை")} {time(a.expires_at)}
            </strong>{" "}
            · {text("From", "தொடக்கம்")} {time(a.starts_at)} · {a.issuer} ·{" "}
            <a className="underline" href={a.source_url} target="_blank" rel="noopener noreferrer">
              {text("Official message", "அதிகாரப்பூர்வ அறிவிப்பு")}
            </a>
          </p>
        </article>
      ))}
      {feed.data?.retrieved_at && (
        <p className="text-xs text-muted-foreground">
          {text("Checked", "சரிபார்த்த நேரம்")} {time(feed.data.retrieved_at)} ·{" "}
          <a className="underline" href={feed.data.source_url} target="_blank" rel="noopener noreferrer">
            NDMA SACHET
          </a>
          .{" "}
          {farmId &&
            !feed.data.district &&
            text(
              "Add a district to this field to see which alerts apply to it.",
              "எந்த எச்சரிக்கை பொருந்தும் என அறிய இந்த வயலுக்கு மாவட்டத்தைச் சேர்க்கவும்.",
            )}
        </p>
      )}
    </div>
  );
}
