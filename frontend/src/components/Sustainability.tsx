"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { useLanguage } from "@/components/providers/Language";

const goals = [
  [
    4,
    "Quality Education",
    "தரமான கல்வி",
    "Bilingual crop explanations and clearly hypothetical financial exercises support practical learning; learning outcomes have not been evaluated.",
    "இருமொழிப் பயிர் விளக்கங்களும் தெளிவாகக் குறிப்பிடப்பட்ட கற்பனை நிதிப் பயிற்சிகளும் கற்றலுக்கு உதவுகின்றன. கற்றல் விளைவுகள் மதிப்பிடப்படவில்லை.",
    "/loans",
  ],
  [
    17,
    "Partnerships for the Goals",
    "இலக்குகளுக்கான கூட்டாண்மை",
    "Private action rooms connect participants, decisions and shared tasks. This is collaboration infrastructure, not a claim of an institutional partnership.",
    "தனிப்பட்ட குழு அறைகள் பங்கேற்பாளர்கள், முடிவுகள், பகிரப்பட்ட பணிகளை இணைக்கின்றன. இது ஒத்துழைப்பிற்கான வசதி மட்டுமே; நிறுவனக் கூட்டாண்மை என்ற கோரிக்கை அல்ல.",
    "/action-rooms",
  ],
  [
    2,
    "Zero Hunger",
    "பசியின்மை",
    "Crop calendars, field monitoring and past district yields support seasonal planning.",
    "பயிர் நாட்காட்டி, வயல் கண்காணிப்பு மற்றும் மாவட்டத்தின் கடந்தகால மகசூல் பருவத் திட்டமிடலுக்கு உதவுகின்றன.",
    "/monitoring",
  ],
  [
    6,
    "Clean Water and Sanitation",
    "தூய நீரும் சுகாதாரமும்",
    "Rainfall, evapotranspiration and water balance help farmers decide what to check in the field.",
    "மழை, ஆவியீர்ப்பு மற்றும் நீர் சமநிலை வயலில் எதைச் சரிபார்க்க வேண்டும் என்பதை அறிய உதவுகின்றன.",
    "/monitoring",
  ],
  [
    8,
    "Decent Work and Economic Growth",
    "கண்ணியமான வேலையும் பொருளாதார வளர்ச்சியும்",
    "Dated wholesale reports and buyer matching help farmers compare market options.",
    "தேதியிட்ட மொத்த விலைகளும் வாங்குபவர் பொருத்தமும் சந்தை வாய்ப்புகளை ஒப்பிட உதவுகின்றன.",
    "/marketplace",
  ],
  [
    12,
    "Responsible Consumption and Production",
    "பொறுப்பான நுகர்வும் உற்பத்தியும்",
    "Crop planning and simulated order records help users practise coordinating production and distribution.",
    "பயிர்த் திட்டமிடலும் மாதிரி ஆர்டர் பதிவுகளும் உற்பத்தி மற்றும் விநியோக ஒருங்கிணைப்பைப் பயிற்சி செய்ய உதவுகின்றன.",
    "/marketplace",
  ],
  [
    13,
    "Climate Action",
    "காலநிலை நடவடிக்கை",
    "Weather and climate comparisons put recent conditions in context for adaptation planning.",
    "சமீபத்திய நிலைகளை ஒப்பிட்டு காலநிலைக்கு ஏற்ப திட்டமிட வானிலை மற்றும் காலநிலைத் தகவல்கள் உதவுகின்றன.",
    "/monitoring",
  ],
  [
    15,
    "Life on Land",
    "நிலத்தில் உயிர்கள்",
    "Soil estimates and vegetation observations help users identify where to look more closely.",
    "மண் மதிப்பீடுகளும் தாவரப் பதிவுகளும் எந்தப் பகுதிகளை மேலும் கவனிக்க வேண்டும் என்பதை அறிய உதவுகின்றன.",
    "/farms",
  ],
] as const;

export default function Sustainability() {
  const { text } = useLanguage();
  return (
    <section id="sustainability" className="vision-sustainability">
      <header>
        <div>
          <h2>{text("Sustainable Development Goals", "நிலையான வளர்ச்சி இலக்குகள்")}</h2>
          <p>
            {text(
              "These tools support the goals below. Their impact on farms has yet to be measured.",
              "இந்தக் கருவிகள் கீழுள்ள இலக்குகளுக்கு உதவுகின்றன. வயல்களில் அவற்றின் தாக்கம் இன்னும் அளவிடப்படவில்லை.",
            )}
          </p>
        </div>
        <Image
          src="/cinema/palms-paddy.webp"
          alt={text(
            "Coconut palms between flooded paddy fields and low hills",
            "நீர் நிறைந்த நெல் வயல்களுக்கும் சிறு குன்றுகளுக்கும் இடையே தென்னை மரங்கள்",
          )}
          width={1800}
          height={891}
          sizes="(max-width: 900px) 100vw, 55vw"
        />
      </header>
      <div className="vision-goals">
        {[...goals]
          .sort((a, b) => a[0] - b[0])
          .map(([number, en, ta, detail, translation, href]) => (
            <article key={number} id={`goal-${number}`}>
              <span>{String(number).padStart(2, "0")}</span>
              <div>
                <h3>{text(en, ta)}</h3>
                <p>{text(detail, translation)}</p>
                <Link href={href}>
                  {text("Open related tools", "தொடர்புடைய கருவிகளைத் திறக்கவும்")}
                  <ArrowUpRight size={15} aria-hidden="true" />
                </Link>
              </div>
            </article>
          ))}
      </div>
      <a className="vision-goals-source" href="https://sdgs.un.org/goals">
        {text("United Nations goal definitions", "ஐ.நா. இலக்கு விளக்கங்கள்")}
        <ArrowUpRight size={15} aria-hidden="true" />
      </a>
    </section>
  );
}
