"use client";

import { useState } from "react";
import { ArrowUpRight, CloudRain, Layers3, ShoppingBasket } from "lucide-react";
import { motion, useScroll, useTransform, useReducedMotion } from "framer-motion";
import Image, { getImageProps } from "next/image";
import Link from "next/link";
import Brand, { BrandLogo } from "@/components/ui/Brand";
import LanguageControl, { useLanguage } from "@/components/providers/Language";
import Sustainability from "@/components/Sustainability";
import LandingEvidence from "@/components/LandingEvidence";
import ThemeToggle from "@/components/layout/ThemeToggle";
import s from "./landing.module.css";

const tools = [
  {
    id: "earth",
    icon: Layers3,
    label: ["Earth intelligence", "செயற்கைக்கோள் ஆய்வு"],
    headline: ["See how a field changes.", "வயலின் மாற்றங்களைப் பாருங்கள்."],
    statement: [
      "Compare saved Sentinel-2 and Landsat images from the same field. Dates, usable coverage and quality flags show which comparisons are meaningful.",
      "ஒரே வயலின் சேமிக்கப்பட்ட சென்டினல்-2 மற்றும் லேண்ட்சாட் படங்களை ஒப்பிடுங்கள். தேதி, பயன்படுத்தக்கூடிய பரப்பு, தரக் குறிப்புகள் ஆகியவை ஒப்பீட்டிற்கு உதவும்.",
    ],
    notes: [
      ["Natural colour", "இயற்கை நிறம்"],
      ["Vegetation and water indices", "தாவர மற்றும் நீர்க் குறியீடுகள்"],
      ["Pixel quality", "படப்புள்ளித் தரம்"],
    ],
  },
  {
    id: "weather",
    icon: CloudRain,
    label: ["Climate & crops", "காலநிலையும் பயிரும்"],
    headline: ["Read the season ahead.", "வரும் பருவத்தை அறியுங்கள்."],
    statement: [
      "Review seven days of modeled weather on the Indian calendar. Compare expected rain with reference water loss and keep local field checks in view.",
      "இந்திய நாட்காட்டியில் ஏழு நாட்களுக்கான வானிலை மதிப்பீட்டைப் பாருங்கள். எதிர்பார்க்கப்படும் மழையையும் குறிப்பு நீர் இழப்பையும் ஒப்பிட்டு, வயலின் உண்மை நிலையைச் சரிபாருங்கள்.",
    ],
    notes: [
      ["Seven-day forecast", "ஏழு நாள் முன்னறிவிப்பு"],
      ["Crop calendar", "பயிர் நாட்காட்டி"],
      ["Soil estimates", "மண் மதிப்பீடுகள்"],
    ],
  },
  {
    id: "market",
    icon: ShoppingBasket,
    label: ["Market reports", "சந்தை அறிக்கைகள்"],
    headline: ["Compare prices before you sell.", "விற்பனைக்கு முன் விலைகளை ஒப்பிடுங்கள்."],
    statement: [
      "Compare dated wholesale reports for the same commodity, variety and grade. Explore buyer matching and practise order workflows in a simulation.",
      "ஒரே விளைபொருள், வகை மற்றும் தரத்திற்கான தேதியிட்ட மொத்த விலைகளை ஒப்பிடுங்கள். வாங்குபவர் பொருத்தத்தையும் மாதிரி ஆர்டர் முறையையும் பயிற்சி செய்யுங்கள்.",
    ],
    notes: [
      ["Reported wholesale prices", "அறிக்கையிடப்பட்ட மொத்த விலைகள்"],
      ["Market and grade filters", "சந்தை மற்றும் தர வடிகட்டிகள்"],
      ["Simulated orders", "மாதிரி ஆர்டர்கள்"],
    ],
  },
] as const;

const heroImage = { alt: "", fill: true, quality: 65 } as const;
const { props: heroWide } = getImageProps({ ...heroImage, src: "/cinema/paddy-ghats.webp", sizes: "140vw" });
const { props: heroPhone } = getImageProps({ ...heroImage, src: "/cinema/paddy-palms.webp", sizes: "100vw" });

export default function Home() {
  const { text, t, language } = useLanguage();
  const reduced = useReducedMotion();
  const { scrollY } = useScroll();
  const y = useTransform(scrollY, [0, 900], [0, -60]);
  const [active, setActive] = useState<(typeof tools)[number]["id"]>("earth");
  const [heroFailed, setHeroFailed] = useState(false);
  const [storyFailed, setStoryFailed] = useState(false);
  const tool = tools.find((entry) => entry.id === active) ?? tools[0];
  const local = language === "ta" ? 1 : 0;

  return (
    <div className={s.site} data-language={language}>
      <section className={s.hero}>
        <motion.div className={s.heroPhoto} style={{ y: reduced ? 0 : y }} aria-hidden="true">
          <picture>
            <source
              media="(max-width: 760px), (max-aspect-ratio: 1/1)"
              srcSet={heroPhone.srcSet}
              sizes={heroPhone.sizes}
            />
            <img
              {...heroWide}
              alt=""
              loading="eager"
              fetchPriority="high"
              className={s.photo}
              style={{ ...heroWide.style, visibility: heroFailed ? "hidden" : undefined }}
              onError={() => setHeroFailed(true)}
            />
          </picture>
        </motion.div>
        <div className={s.shade} />
        <header className={s.header}>
          <Brand />
          <nav aria-label={text("Public navigation", "பொது வழிசெலுத்தல்")} className={s.nav}>
            <a href="#explore">{text("Explore", "ஆராயுங்கள்")}</a>
            <a href="#sustainability">{text("Sustainability", "நிலைத்தன்மை")}</a>
            <LanguageControl />
            <ThemeToggle />
            <Link href="/login" className={s.sign}>
              {t("signIn")}
            </Link>
          </nav>
        </header>
        <motion.div
          className={s.heroText}
          initial={false}
          animate="visible"
          variants={{ hidden: {}, visible: { transition: { staggerChildren: 0.11 } } }}
        >
          <motion.p
            className={s.place}
            variants={{ hidden: { y: 8, opacity: 0.9 }, visible: { y: 0, opacity: 1 } }}
          >
            {text("Farm intelligence for Tamil Nadu", "தமிழ்நாட்டு விவசாயத்துக்கான வயல் அறிவு")}
          </motion.p>
          <motion.h1 variants={{ hidden: { y: 14, opacity: 0.9 }, visible: { y: 0, opacity: 1 } }}>
            {text("Beyond the field.", "வயலுக்கு அப்பால்.")}
            <em>{text("Ahead of the future.", "எதிர்காலத்தை நோக்கி.")}</em>
          </motion.h1>
        </motion.div>
        <div className={s.heroFoot}>
          <p className={s.lead}>
            {text(
              "Field observations, climate information and market reports for Tamil Nadu agriculture.",
              "தமிழ்நாட்டு வேளாண்மைக்கான வயல் பதிவுகள், காலநிலைத் தகவல்கள் மற்றும் சந்தை அறிக்கைகள்.",
            )}
          </p>
          <Link className={"metal-action metal-gold " + s.cta} href="/register">
            {t("createAccount")}
            <ArrowUpRight size={19} aria-hidden="true" />
          </Link>
          {heroFailed && (
            <p role="status" className={s.imageNotice}>
              {text(
                "Landscape photograph unavailable. All tools remain accessible.",
                "நிலப்பரப்புப் புகைப்படம் கிடைக்கவில்லை. எல்லாக் கருவிகளையும் தொடர்ந்து பயன்படுத்தலாம்.",
              )}
            </p>
          )}
          <nav aria-label={text("Preview real evidence", "உண்மைத் தரவு முன்னோட்டம்")} className={s.heroEvidence}>
            {tools.map(({ id, label, icon: Icon }) => (
              <a href="#explore" key={id} onClick={() => setActive(id)}>
                <Icon size={17} aria-hidden="true" />
                {text(label[0], label[1])}
                <ArrowUpRight size={15} aria-hidden="true" />
              </a>
            ))}
          </nav>
        </div>
      </section>

      <section className={s.manifesto} aria-labelledby="field-perspective">
        <Image
          src="/cinema/plots-above.webp"
          alt=""
          fill
          quality={65}
          sizes="100vw"
          className={s.manifestoPhoto}
        />
        <h2 id="field-perspective">
          {text("Every field has a story.", "ஒவ்வொரு வயலுக்கும் ஒரு கதை உண்டு.")}{" "}
          <em>{text("Read it with evidence.", "ஆதாரங்களுடன் அறியுங்கள்.")}</em>
        </h2>
        <div>
          <p>
            {text(
              "A changing canopy. A coming season. A dated market report. Bring each perspective together, with its source and its limits in view.",
              "மாறும் பயிர்ப்பரப்பு. வரவிருக்கும் பருவம். தேதியிட்ட சந்தை அறிக்கை. ஒவ்வொரு தகவலையும் அதன் ஆதாரம் மற்றும் வரம்புகளுடன் இணைத்துப் பாருங்கள்.",
            )}
          </p>
          <a href="#explore" className={s.textLink}>
            {text("Explore the evidence", "ஆதாரங்களை ஆராயுங்கள்")}
            <ArrowUpRight size={18} aria-hidden="true" />
          </a>
        </div>
      </section>

      <section id="explore" tabIndex={-1} className={s.explore}>
        <div className={s.sectionHeading}>
          <h2>{text("Field observations and market prices", "வயல் பதிவுகளும் சந்தை விலைகளும்")}</h2>
          <figure>
            <Image
              src="/cinema/paddy-path.webp"
              alt={text(
                "A raised path winding through dense green paddy",
                "அடர்ந்த பசுமையான நெல் வயலின் நடுவே வளைந்து செல்லும் வரப்பு",
              )}
              fill
              sizes="(max-width: 900px) 100vw, 60vw"
            />
          </figure>
        </div>
        <div className={s.demo}>
          <div
            className={s.demoNav}
            role="group"
            aria-label={text("Explore capabilities", "வசதிகளை அறியுங்கள்")}
          >
            {tools.map(({ id, label, icon: Icon }) => (
              <button key={id} type="button" aria-pressed={id === active} onClick={() => setActive(id)}>
                <Icon size={20} aria-hidden="true" />
                {label[local]}
                {id === active && (
                  <motion.span
                    className={s.selection}
                    layoutId={reduced ? undefined : "vision-capability"}
                    aria-hidden="true"
                  />
                )}
              </button>
            ))}
          </div>
          <div className={s.demoBody}>
            <motion.div key={tool.id} initial={false} animate={{ y: 0, opacity: 1 }}>
              <h3>{tool.headline[local]}</h3>
              <p>{tool.statement[local]}</p>
              <ul>
                {tool.notes.map((note) => (
                  <li key={note[0]}>{note[local]}</li>
                ))}
              </ul>
            </motion.div>
            <LandingEvidence kind={tool.id} />
          </div>
        </div>
      </section>
      <section className={s.fieldStory} aria-labelledby="field-story">
        <div className={s.storyPhoto}>
          <Image
            src="/cinema/transplanting.webp"
            alt={text(
              "A farmer bending to transplant rice seedlings by hand in a flooded green field",
              "நீர் நிறைந்த பசுமையான வயலில் குனிந்து கையால் நெல் நாற்று நடும் விவசாயி",
            )}
            fill
            sizes="(max-width:900px) 100vw, 55vw"
            style={{ visibility: storyFailed ? "hidden" : undefined }}
            onError={() => setStoryFailed(true)}
          />
          <div className={s.storyCaption}>
            <span>{text("Transplanting the season's paddy", "பருவத்தின் நெல் நாற்று நடவு")}</span>
            {storyFailed && (
              <p role="status">
                {text(
                  "Photograph unavailable. The field workflow remains below.",
                  "புகைப்படம் கிடைக்கவில்லை. வயல் பணிமுறையைத் தொடர்ந்து படிக்கலாம்.",
                )}
              </p>
            )}
          </div>
        </div>
        <div className={s.storyText}>
          <h2 id="field-story">
            {text("From field records to selling decisions", "வயல் பதிவிலிருந்து விற்பனை முடிவு வரை")}
          </h2>
          <ol>
            <li>
              <strong>{text("Locate the field", "வயலைக் குறியுங்கள்")}</strong>
              <p>
                {text(
                  "Draw a boundary to estimate area and open local weather and satellite records.",
                  "எல்லையை வரைந்து பரப்பளவை மதிப்பிடுங்கள். உள்ளூர் வானிலை மற்றும் செயற்கைக்கோள் பதிவுகளைத் திறக்கவும்.",
                )}
              </p>
            </li>
            <li>
              <strong>{text("Decide what to check", "எதைச் சரிபார்க்க வேண்டும் என்று முடிவெடுங்கள்")}</strong>
              <p>
                {text(
                  "Review rainfall, crop stage and usable satellite pixels before making a field decision.",
                  "வயல் முடிவிற்கு முன் மழை, பயிர் நிலை, பயன்படக்கூடிய செயற்கைக்கோள் படப்புள்ளிகளைப் பாருங்கள்.",
                )}
              </p>
            </li>
            <li>
              <strong>{text("Compare selling options", "விற்பனை வாய்ப்புகளை ஒப்பிடுங்கள்")}</strong>
              <p>
                {text(
                  "Compare dated market reports for the same grade and test transport costs in a seasonal budget.",
                  "ஒரே தரத்துக்கான தேதியிட்ட சந்தை அறிக்கைகளை ஒப்பிட்டு, பருவ வரவு செலவில் போக்குவரத்துச் செலவைச் சேர்த்துப் பாருங்கள்.",
                )}
              </p>
            </li>
            <li>
              <strong>{text("Make decisions together", "இணைந்து முடிவெடுங்கள்")}</strong>
              <p>
                {text(
                  "Keep field evidence, shared tasks and recorded outcomes together in a private action room.",
                  "தனிப்பட்ட குழு அறையில் வயல் ஆதாரங்கள், பகிரப்பட்ட பணிகள், பதிவு செய்த விளைவுகளை இணைத்து வைத்திருங்கள்.",
                )}
              </p>
              <Link href="/action-rooms" className={s.storyLink}>
                {text("Explore collaboration", "குழுப் பணிகளை அறியுங்கள்")}
                <ArrowUpRight size={16} aria-hidden="true" />
              </Link>
            </li>
          </ol>
          <Link href="/login" className={s.storyLink}>
            {t("signIn")} <ArrowUpRight size={18} aria-hidden="true" />
          </Link>
        </div>
      </section>
      <section className={s.livelihood} aria-labelledby="harvest-market">
        <figure>
          <Image
            src="/cinema/hill-harvest.webp"
            alt={text(
              "Women harvesting a green hillside field together in Ooty",
              "ஊட்டியின் பசுமையான மலைச்சரிவு வயலில் இணைந்து அறுவடை செய்யும் பெண்கள்",
            )}
            fill
            sizes="(max-width:900px) 100vw, 40vw"
          />
        </figure>
        <figure>
          <Image
            src="/cinema/paddy-grain.webp"
            alt={text(
              "Farmers in Cumbum beside harvested paddy and filled sacks",
              "கம்பத்தில் அறுவடை செய்த நெல் மற்றும் நிரப்பிய மூட்டைகளின் அருகே விவசாயிகள்",
            )}
            fill
            sizes="(max-width:900px) 100vw, 30vw"
          />
        </figure>
        <div>
          <h2 id="harvest-market">{text("From harvest to market", "அறுவடையிலிருந்து சந்தை வரை")}</h2>
          <p>
            {text(
              "Record what you harvested and spent, then compare reported prices with your own transport cost before choosing a market.",
              "அறுவடை அளவையும் செலவையும் பதிவு செய்யுங்கள். சந்தையைத் தேர்ந்தெடுக்கும் முன், அறிக்கையிடப்பட்ட விலைகளை உங்கள் போக்குவரத்துச் செலவுடன் ஒப்பிடுங்கள்.",
            )}
          </p>
          <a href="#explore" className={s.textLink} onClick={() => setActive("market")}>
            {text("Try a market comparison", "சந்தை ஒப்பீட்டைப் பாருங்கள்")}
            <ArrowUpRight size={18} aria-hidden="true" />
          </a>
        </div>
      </section>
      <Sustainability />
      <footer className={s.footer}>
        <BrandLogo />
        {language === "ta" && <p>வயலுக்கு அப்பால். எதிர்காலத்தை நோக்கி.</p>}
      </footer>
    </div>
  );
}
