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
    "Crop guidance in two languages and practice loan exercises.",
    "இரு மொழிகளில் பயிர் வழிகாட்டுதலும் கடன் கணக்கீட்டுப் பயிற்சியும்.",
    "/loans",
  ],
  [
    17,
    "Partnerships for the Goals",
    "இலக்குகளுக்கான கூட்டாண்மை",
    "Private rooms where a group shares decisions and tasks.",
    "குழுவாக முடிவுகளையும் பணிகளையும் பகிர்ந்துகொள்ளும் தனிப்பட்ட அறைகள்.",
    "/action-rooms",
  ],
  [
    2,
    "Zero Hunger",
    "பசியின்மை",
    "Crop calendars, field monitoring and past district yields.",
    "பயிர் நாட்காட்டி, வயல் கண்காணிப்பு, மாவட்டத்தின் கடந்தகால மகசூல்.",
    "/monitoring",
  ],
  [
    6,
    "Clean Water and Sanitation",
    "தூய நீரும் சுகாதாரமும்",
    "Expected rain set against the water a crop loses.",
    "எதிர்பார்க்கும் மழையும் பயிர் இழக்கும் நீரும் ஒப்பிடப்படுகின்றன.",
    "/monitoring",
  ],
  [
    8,
    "Decent Work and Economic Growth",
    "கண்ணியமான வேலையும் பொருளாதார வளர்ச்சியும்",
    "Dated wholesale prices, transport costs and buyer matching.",
    "தேதியிட்ட மொத்த விலை, போக்குவரத்துச் செலவு, வாங்குபவர் பொருத்தம்.",
    "/marketplace",
  ],
  [
    12,
    "Responsible Consumption and Production",
    "பொறுப்பான நுகர்வும் உற்பத்தியும்",
    "Crop planning and practice order records from field to buyer.",
    "பயிர்த் திட்டமிடலும், வயலிலிருந்து வாங்குபவர் வரை மாதிரி ஆர்டர் பதிவுகளும்.",
    "/marketplace",
  ],
  [
    13,
    "Climate Action",
    "காலநிலை நடவடிக்கை",
    "Recent rain and heat compared with earlier years.",
    "அண்மை மழையும் வெப்பமும் முந்தைய ஆண்டுகளுடன் ஒப்பிடப்படுகின்றன.",
    "/monitoring",
  ],
  [
    15,
    "Life on Land",
    "நிலத்தில் உயிர்கள்",
    "Soil records and field greenness over time.",
    "மண் பதிவுகளும் காலப்போக்கில் வயலின் பசுமையும்.",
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
