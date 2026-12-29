"use client";

import { useState } from "react";
import { ArrowUpRight, CloudRain, Layers3, ShoppingBasket } from "lucide-react";
import { motion, useScroll, useTransform, useReducedMotion } from "framer-motion";
import Image, { getImageProps } from "next/image";
import Link from "next/link";
import Brand, { BrandLogo } from "@/components/ui/Brand";
import LanguageControl, { useLanguage } from "@/components/providers/Language";
import Sustainability from "@/components/Sustainability";
import ExploreDemo from "@/components/ExploreDemo";
import LandingEvidence from "@/components/LandingEvidence";
import ThemeToggle from "@/components/layout/ThemeToggle";
import s from "./landing.module.css";

const tools = [
  {
    id: "earth",
    icon: Layers3,
    label: ["Earth intelligence", "செயற்கைக்கோள் ஆய்வு"],
    headline: ["See where the field differs.", "வயலில் எங்கு வேறுபடுகிறது என்று பாருங்கள்."],
    statement: [
      "Draw your boundary and compare Sentinel-2 and Landsat images of the same field through the season. Cloudy pixels are left out, and each image shows how much of the field it could actually see.",
      "எல்லையை வரைந்து, பருவம் முழுவதும் ஒரே வயலின் சென்டினல்-2, லேண்ட்சாட் படங்களை ஒப்பிடுங்கள். மேகம் மூடிய படப்புள்ளிகள் நீக்கப்படும்; ஒவ்வொரு படமும் வயலில் எவ்வளவு பகுதியைக் கண்டது என்பதைக் காட்டும்.",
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
      "Set expected rain against the water a crop loses each day, then read it beside the stage your crop has reached and the published sowing window for your district.",
      "எதிர்பார்க்கும் மழையை ஒவ்வொரு நாளும் பயிர் இழக்கும் நீருடன் ஒப்பிட்டு, பயிர் எட்டிய நிலையுடனும் உங்கள் மாவட்டத்தின் வெளியிடப்பட்ட விதைப்புக் காலத்துடனும் சேர்த்துப் பாருங்கள்.",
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
      "The highest price is not always the best sale. Take transport and selling costs off each market's reported price and see what is left. Orders and auctions in the app are simulations for practice.",
      "அதிக விலை எப்போதும் சிறந்த விற்பனை அல்ல. ஒவ்வொரு சந்தையின் அறிக்கை விலையிலிருந்து போக்குவரத்து, விற்பனைச் செலவைக் கழித்து மிஞ்சுவதைப் பாருங்கள். செயலியின் ஆர்டர்களும் ஏலங்களும் பயிற்சிக்கான மாதிரிகள்.",
    ],
    notes: [
      ["Reported wholesale prices", "அறிக்கையிடப்பட்ட மொத்த விலைகள்"],
      ["Market and grade filters", "சந்தை மற்றும் தர வடிகட்டிகள்"],
      ["Simulated orders", "மாதிரி ஆர்டர்கள்"],
    ],
  },
] as const;

const footerLinks = [
  {
    title: ["Open now", "இப்போதே பாருங்கள்"],
    links: [
      ["/#evidence", "Worked examples", "எடுத்துக்காட்டுகள்"],
      ["/support#schemes", "Government schemes", "அரசுத் திட்டங்கள்"],
      ["/support#alerts", "Official alerts", "அதிகாரப்பூர்வ எச்சரிக்கைகள்"],
      ["/loans", "Loan calculator", "கடன் கணக்கீடு"],
    ],
  },
  {
    title: ["Your account", "உங்கள் கணக்கு"],
    links: [
      ["/register", "Create account", "கணக்கை உருவாக்கவும்"],
      ["/login", "Sign in", "உள்நுழைவு"],
      ["/forgot-password", "Recover your account", "கணக்கை மீட்டெடுக்கவும்"],
    ],
  },
  {
    title: ["About the data", "தரவு பற்றி"],
    links: [
      ["/support#sources", "Sources and licences", "மூலங்களும் உரிமங்களும்"],
      ["/#sustainability", "Sustainability goals", "நிலைத்தன்மை இலக்குகள்"],
      ["https://github.com/DivyaShreeS09/AgriVision", "Source code and methods", "மூலக் குறியீடும் முறைகளும்"],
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
            {text("For farmers in Tamil Nadu", "தமிழ்நாட்டு விவசாயிகளுக்கு")}
          </motion.p>
          <motion.h1 variants={{ hidden: { y: 14, opacity: 0.9 }, visible: { y: 0, opacity: 1 } }}>
            {text("From the sky to the soil.", "வானிலிருந்து மண் வரை.")}
            <em>{text("Know where to look first.", "எங்கு முதலில் பார்ப்பது என அறியுங்கள்.")}</em>
          </motion.h1>
          <p className={s.lead}>
            {text(
              "AgriVision reads satellite images of your field, the week's weather and reported market prices, so you can decide what to check, when to water and where to sell.",
              "வயலின் செயற்கைக்கோள் படங்கள், வார வானிலை, சந்தை விலைகளை ஒரே இடத்தில் பார்த்து, எதைச் சரிபார்ப்பது, எப்போது நீர் பாய்ச்சுவது, எங்கு விற்பது என முடிவு செய்யுங்கள்.",
            )}
          </p>
          <div className={s.ctas}>
            <ExploreDemo className={"metal-action metal-gold " + s.cta} />
            <Link className={"metal-action metal-quiet " + s.cta} href="/register">
              {t("createAccount")}
              <ArrowUpRight size={19} aria-hidden="true" />
            </Link>
          </div>
        </motion.div>
        <div className={s.heroFoot}>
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
              <a href="#evidence" key={id} onClick={() => setActive(id)}>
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
              "From the bund you see the nearest rows. A clear satellite image shows the whole field at once. Satellites pass often, but cloud can hide a field for weeks in the monsoon, so every image here says how much it saw. Where one part reads less green than the rest, you know where to walk first. Your eyes, a soil test and a local expert decide what it means.",
              "வரப்பிலிருந்து அருகிலுள்ள வரிசைகளே தெரியும். தெளிவான செயற்கைக்கோள் படம் முழு வயலையும் ஒரே பார்வையில் காட்டும். செயற்கைக்கோள்கள் அடிக்கடி கடந்து சென்றாலும், மழைக்காலத்தில் மேகம் வாரக்கணக்கில் வயலை மறைக்கலாம்; எனவே ஒவ்வொரு படமும் எவ்வளவு பகுதியைக் கண்டது என்பதை இங்கே சொல்கிறோம். ஒரு பகுதியின் பசுமை மற்றதைவிடக் குறைவாகத் தெரிந்தால், முதலில் எங்கு நடப்பது என்று தெரியும். அதன் பொருளை உங்கள் கண்களும் மண் பரிசோதனையும் உள்ளூர் நிபுணரும் முடிவு செய்ய வேண்டும்.",
            )}
          </p>
          <a href="#evidence" className={s.textLink}>
            {text("Explore the evidence", "ஆதாரங்களை ஆராயுங்கள்")}
            <ArrowUpRight size={18} aria-hidden="true" />
          </a>
        </div>
      </section>

      <section id="explore" tabIndex={-1} className={s.explore}>
        <div className={s.sectionHeading}>
          <h2>{text("Three questions, with real records", "மூன்று கேள்விகள், உண்மையான பதிவுகளுடன்")}</h2>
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
        <div id="evidence" tabIndex={-1} className={s.demo}>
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
          <ExploreDemo className="metal-action" />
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
          <a href="#evidence" className={s.textLink} onClick={() => setActive("market")}>
            {text("Try a market comparison", "சந்தை ஒப்பீட்டைப் பாருங்கள்")}
            <ArrowUpRight size={18} aria-hidden="true" />
          </a>
        </div>
      </section>
      <Sustainability />
      <footer className={s.footer}>
        <div className={s.footerInner}>
          <div className={s.footerBrand}>
            <BrandLogo />
            <p>
              {text(
                "Satellite, weather, soil and market records in one place, in Tamil and English.",
                "செயற்கைக்கோள், வானிலை, மண், சந்தைப் பதிவுகள் ஒரே இடத்தில்; தமிழிலும் ஆங்கிலத்திலும்.",
              )}
            </p>
          </div>
          <nav aria-label={text("Footer", "அடிப்பக்கம்")}>
            {footerLinks.map(({ title, links }) => (
              <div key={title[0]}>
                <h2>{title[local]}</h2>
                <ul>
                  {links.map(([href, en, ta]) => (
                    <li key={href}>
                      {href.startsWith("http") ? (
                        <a href={href} target="_blank" rel="noopener noreferrer">
                          {text(en, ta)}
                          <ArrowUpRight size={15} aria-hidden="true" />
                        </a>
                      ) : (
                        <Link href={href}>{text(en, ta)}</Link>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
          <p className={s.footerNote}>
            {text(
              "Orders, auctions and loan calculations are practice simulations; no money changes hands. Contains modified Copernicus Sentinel data 2026.",
              "ஆர்டர், ஏலம், கடன் கணக்கீடுகள் பயிற்சிக்கான மாதிரிகள்; பணப் பரிமாற்றம் இல்லை. மாற்றியமைக்கப்பட்ட Copernicus Sentinel 2026 தரவு உள்ளது.",
            )}
          </p>
        </div>
      </footer>
    </div>
  );
}
