"use client";

import { useEffect, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useLanguage } from "@/components/providers/Language";
import { useSession } from "@/components/providers/Session";
import ExploreDemo from "@/components/ExploreDemo";
import { Message, Workspace, actionClass, quietActionClass } from "@/components/ui/Workspace";
import { mayOpen, publicPages } from "@/services/access";
import { backendApi } from "@/services/api";

type Pair = [string, string];
const purposes: Record<string, { title: Pair; purpose: Pair; photo: string }> = {
  "/dashboard": {
    title: ["Overview", "கண்ணோட்டம்"],
    purpose: [
      "Today's checks, recent records and new evidence for the fields you manage.",
      "நீங்கள் பராமரிக்கும் வயல்களுக்கான இன்றைய சோதனைகள், அண்மைப் பதிவுகள், புதிய ஆதாரங்கள்.",
    ],
    photo: "plots-above",
  },
  "/farms": {
    title: ["Field management", "வயல் நிர்வாகம்"],
    purpose: [
      "Draw your field boundary once. Weather, satellite images and soil estimates then follow that boundary.",
      "வயல் எல்லையை ஒருமுறை வரையுங்கள். வானிலை, செயற்கைக்கோள் படங்கள், மண் மதிப்பீடுகள் அந்த எல்லைக்கே கிடைக்கும்.",
    ],
    photo: "paddy-path",
  },
  "/monitoring": {
    title: ["Field intelligence", "வயல் நுண்ணறிவு"],
    purpose: [
      "Compare dated satellite images, weather and your own observations to decide where to look first.",
      "தேதியிட்ட செயற்கைக்கோள் படங்கள், வானிலை, உங்கள் பதிவுகளை ஒப்பிட்டு முதலில் எங்கு பார்க்க வேண்டும் என முடிவெடுங்கள்.",
    ],
    photo: "plots-above",
  },
  "/planning": {
    title: ["Crop planning", "பயிர்த் திட்டம்"],
    purpose: [
      "Sowing windows, crop stages and water needs for your field, with the published source of each.",
      "உங்கள் வயலுக்கான விதைப்புக் காலம், பயிர் நிலைகள், நீர்த் தேவை; ஒவ்வொன்றுக்கும் வெளியிடப்பட்ட ஆதாரத்துடன்.",
    ],
    photo: "transplanting",
  },
  "/assistant": {
    title: ["Ask AgriVision", "AgriVision-ஐக் கேளுங்கள்"],
    purpose: [
      "Ask in English, Tamil or Tanglish. Answers come from your field records and named public sources.",
      "ஆங்கிலம், தமிழ் அல்லது தங்கிலிஷில் கேளுங்கள். உங்கள் வயல் பதிவுகள், பெயரிடப்பட்ட பொது ஆதாரங்களிலிருந்து பதில் கிடைக்கும்.",
    ],
    photo: "planting-together",
  },
  "/marketplace": {
    title: ["Market intelligence", "சந்தை நுண்ணறிவு"],
    purpose: [
      "Compare dated wholesale prices between markets and practise selling with simulated orders.",
      "சந்தைகளின் தேதியிட்ட மொத்த விலைகளை ஒப்பிட்டு, மாதிரி ஆர்டர்களுடன் விற்பனையைப் பயிற்சி செய்யுங்கள்.",
    ],
    photo: "paddy-grain",
  },
  "/auctions": {
    title: ["Auctions", "ஏலங்கள்"],
    purpose: [
      "Practise timed bidding on a lot. Every auction here is a simulation with no payment.",
      "ஒரு சரக்கிற்கான நேர வரம்புள்ள ஏலத்தைப் பயிற்சி செய்யுங்கள். இங்குள்ள ஏலங்கள் பணப் பரிமாற்றம் இல்லாத மாதிரிகள்.",
    ],
    photo: "paddy-grain",
  },
  "/action-rooms": {
    title: ["Collaboration", "குழுப் பணிகள்"],
    purpose: [
      "Private rooms where a group shares tasks, meetings and decisions about its fields.",
      "ஒரு குழு தன் வயல்களுக்கான பணிகள், கூட்டங்கள், முடிவுகளைப் பகிரும் தனிப்பட்ட அறைகள்.",
    ],
    photo: "hill-harvest",
  },
  "/settings": {
    title: ["Settings", "அமைப்புகள்"],
    purpose: [
      "Your profile, language, password and signed-in devices.",
      "உங்கள் சுயவிவரம், மொழி, கடவுச்சொல், உள்நுழைந்த சாதனங்கள்.",
    ],
    photo: "palms-paddy",
  },
};

function DemoNotice() {
  const { text } = useLanguage();
  const router = useRouter();
  // Lets the stylesheet leave out every control marked data-writes.
  useEffect(() => {
    document.documentElement.dataset.demo = "";
    return () => {
      delete document.documentElement.dataset.demo;
    };
  }, []);
  return (
    <aside className="vision-demo-notice" aria-label={text("Demo", "மாதிரி")}>
      <p>
        <strong>{text("Read-only demo.", "பார்வைக்கு மட்டுமான மாதிரி.")}</strong>{" "}
        {text(
          "The farmer, trader, diary, costs, orders and meetings are invented for this demo. Weather, satellite images and reported market prices are real. Forms that add or change records are left out.",
          "விவசாயி, வணிகர், நாட்குறிப்பு, செலவுகள், ஆர்டர்கள், கூட்டங்கள் இந்த மாதிரிக்காக உருவாக்கப்பட்டவை. வானிலை, செயற்கைக்கோள் படங்கள், அறிக்கையிட்ட சந்தை விலைகள் உண்மையானவை. பதிவுகளைச் சேர்க்கும் அல்லது மாற்றும் படிவங்கள் காட்டப்படவில்லை.",
        )}
      </p>
      <div>
        <Link href="/register">{text("Create an account", "கணக்கை உருவாக்கவும்")}</Link>
        <button
          type="button"
          onClick={() => backendApi.post("/users/logout").finally(() => router.push("/"))}
        >
          {text("Leave demo", "மாதிரியை முடிக்கவும்")}
        </button>
      </div>
    </aside>
  );
}

/** Shows a page only to visitors who can use it, and tells everyone else how to get there. */
export default function WorkspaceGate({ children }: { children: ReactNode }) {
  const { text } = useLanguage();
  const pathname = usePathname();
  const { data: user, state, reload } = useSession();
  const page = purposes[pathname];
  if (!page || publicPages.includes(pathname) || state === "unreachable" || mayOpen(user, pathname))
    return (
      <>
        {user?.demo && <DemoNotice />}
        {children}
      </>
    );
  if (state === "checking") return <Message loading />;
  const next = `?next=${encodeURIComponent(pathname)}`;
  return (
    <Workspace title={text(...page.title)} description={text(...page.purpose)}>
      {user?.demo && <DemoNotice />}
      <section className="vision-gate">
        <Image src={`/cinema/${page.photo}.webp`} alt="" fill sizes="(max-width: 900px) 100vw, 60vw" />
        <div>
          {user ? (
            <>
              <h2>
                {user.demo
                  ? text("The demo has no account settings", "மாதிரியில் கணக்கு அமைப்புகள் இல்லை")
                  : text("This page is for farmer accounts", "இப்பக்கம் விவசாயிக் கணக்குகளுக்கானது")}
              </h2>
              <p>
                {user.demo
                  ? text(
                      "Create an account to set your own profile and password.",
                      "உங்கள் சுயவிவரத்தையும் கடவுச்சொல்லையும் அமைக்க ஒரு கணக்கை உருவாக்குங்கள்.",
                    )
                  : text(
                      "It works from field records, which your account type does not hold.",
                      "இது வயல் பதிவுகளைக் கொண்டு இயங்குகிறது; உங்கள் கணக்கு வகையில் அவை இல்லை.",
                    )}
              </p>
              <p className="vision-gate-actions">
                <Link className={actionClass} href={user.demo ? "/register" : "/dashboard"}>
                  {user.demo
                    ? text("Create an account", "கணக்கை உருவாக்கவும்")
                    : text("Open overview", "கண்ணோட்டத்தைத் திறக்கவும்")}
                </Link>
              </p>
            </>
          ) : (
            <>
              <h2>
                {state === "ended"
                  ? text("Your session has ended", "உங்கள் அமர்வு முடிந்தது")
                  : text("Sign in to continue", "தொடர உள்நுழையவும்")}
              </h2>
              <p>
                {state === "ended"
                  ? text(
                      "Sign in again and you will return to this page. Your saved records are safe.",
                      "மீண்டும் உள்நுழைந்தால் இப்பக்கத்திற்கே திரும்புவீர்கள். சேமித்த பதிவுகள் பாதுகாப்பாக உள்ளன.",
                    )
                  : text(
                      "This page works with your own records. The demo shows it with a sample farm, without an account.",
                      "இப்பக்கம் உங்கள் சொந்தப் பதிவுகளுடன் இயங்கும். கணக்கு இல்லாமல் மாதிரி வயலுடன் இதைப் பார்க்கலாம்.",
                    )}
              </p>
              <div className="vision-gate-actions">
                <Link className={actionClass} href={"/login" + next}>
                  {text("Sign in", "உள்நுழைக")}
                </Link>
                <ExploreDemo to={pathname === "/settings" ? "/dashboard" : pathname} onOpened={reload} />
                <Link className={quietActionClass} href={"/register" + next}>
                  {text("Create an account", "கணக்கை உருவாக்கவும்")}
                </Link>
              </div>
            </>
          )}
        </div>
      </section>
    </Workspace>
  );
}
